import {
  and,
  count,
  db,
  eq,
  gt,
  isNotNull,
  notInArray,
  sql,
} from "@chatbotx.io/database/client"
import {
  contactInboxModel,
  sequenceDispatchModel,
} from "@chatbotx.io/database/schema"
import type { ContactEventData } from "../../schemas/common"
import type { DispatchStatsRow } from "../../schemas/dispatch-measurement"
import type {
  SequenceFailedBulkUpdateItem,
  SequenceStepEventType,
} from "../../schemas/sequence-stats"
import { BaseRepository } from "./base.repository"

export class SequenceStatsRepository extends BaseRepository {
  async findDispatchesForUpdate(input: {
    workspaceIds: string[]
    sequenceIds: string[]
    stepIds: string[]
    contactInboxIds: string[]
    knownStatus?: "completed"
    dispatchIds?: string[]
  }): Promise<
    {
      id: string
      workspaceId: string
      sequenceId: string
      stepId: string
      contactInboxId: string
    }[]
  > {
    return await db.query.sequenceDispatchModel.findMany({
      where: {
        workspaceId: { in: input.workspaceIds },
        ...(input.dispatchIds ? { id: { in: input.dispatchIds } } : {}),
        sequenceId: { in: input.sequenceIds },
        stepId: { in: input.stepIds },
        contactInboxId: { in: input.contactInboxIds },
        ...(input.knownStatus ? { status: input.knownStatus } : {}),
      },
      columns: {
        id: true,
        workspaceId: true,
        sequenceId: true,
        stepId: true,
        contactInboxId: true,
      },
    })
  }

  async updateOccurredAtBulk(
    items: { id: string; workspaceId: string; timestamp: Date }[],
    updateField: "deliveredAt" | "seenAt" | "clickedAt",
    knownStatus?: "completed",
  ): Promise<void> {
    if (items.length === 0) {
      return
    }

    const cases = items.map(
      (item) =>
        sql`WHEN "id" = ${item.id} AND "workspaceId" = ${item.workspaceId} THEN ${item.timestamp.toISOString()}`,
    )
    const predicates = items.map((item) =>
      knownStatus
        ? sql`("id" = ${item.id} AND "workspaceId" = ${item.workspaceId} AND "status" = ${knownStatus})`
        : sql`("id" = ${item.id} AND "workspaceId" = ${item.workspaceId})`,
    )

    await db.execute(sql`
      UPDATE "SequenceDispatch"
      SET ${sql.identifier(updateField)} = CASE ${sql.join(cases, sql` `)} ELSE ${sql.identifier(updateField)} END
      WHERE ${sql.join(predicates, sql` OR `)}
    `)
  }

  async findCompletedUnseenDispatches(input: {
    workspaceId: string
    contactInboxIds: string[]
  }): Promise<
    { sequenceId: string; stepId: string; contactInboxId: string }[]
  > {
    return await db.query.sequenceDispatchModel.findMany({
      where: {
        workspaceId: input.workspaceId,
        contactInboxId: { in: input.contactInboxIds },
        status: { in: ["completed"] },
        seenAt: { isNull: true },
      },
      columns: {
        sequenceId: true,
        stepId: true,
        contactInboxId: true,
      },
    })
  }

  async findSequenceStepsByIds(
    stepIds: string[],
  ): Promise<{ id: string; sequenceId: string }[]> {
    return await db.query.sequenceStepModel.findMany({
      where: { id: { in: stepIds } },
      columns: { id: true, sequenceId: true },
    })
  }

  async getStepStats(input: {
    workspaceId: string
    sequenceId: string
    stepId: string
  }): Promise<DispatchStatsRow[]> {
    const { workspaceId, sequenceId, stepId } = input
    const t = sequenceDispatchModel

    return await db
      .select({
        channel: contactInboxModel.channel,
        recipients: count(t.contactInboxId),
        accepted: count(t.deliveredAt),
        seen: count(t.seenAt),
        clicked: count(t.clickedAt),
        failed: count(t.failedAt),
        earliestEventAt: sql<Date | null>`MIN(LEAST(${t.deliveredAt}, ${t.failedAt}, ${t.seenAt}, ${t.clickedAt}))`,
      })
      .from(t)
      .innerJoin(contactInboxModel, eq(contactInboxModel.id, t.contactInboxId))
      .where(
        and(
          eq(t.workspaceId, workspaceId),
          eq(t.sequenceId, sequenceId),
          eq(t.stepId, stepId),
        ),
      )
      .groupBy(contactInboxModel.channel)
  }

  async getContacts(input: {
    workspaceId: string
    sequenceId: string
    stepId: string
    eventType: SequenceStepEventType
    page: number
    perPage: number
  }): Promise<{
    contactInboxIds: string[]
    contactEventMap: Map<string, ContactEventData>
    total: number
  }> {
    const { workspaceId, sequenceId, stepId, eventType, page, perPage } = input
    const offset = (page - 1) * perPage
    const t = sequenceDispatchModel

    const { eventCondition, orderColumn } = this.buildEventFilter(eventType)
    const whereCondition = sql`${t.workspaceId} = ${workspaceId} AND ${t.sequenceId} = ${sequenceId} AND ${t.stepId} = ${stepId} AND ${eventCondition}`

    const [rows, [totalRow]] = await Promise.all([
      db
        .select({
          contactInboxId: t.contactInboxId,
          contactId: t.contactId,
          deliveredAt: t.deliveredAt,
          seenAt: t.seenAt,
          failedAt: t.failedAt,
          clickedAt: t.clickedAt,
          errorContent: t.errorContent,
        })
        .from(t)
        .leftJoin(contactInboxModel, eq(contactInboxModel.id, t.contactInboxId))
        .where(whereCondition)
        .orderBy(sql`${orderColumn} DESC NULLS LAST`)
        .limit(perPage)
        .offset(offset),
      db
        .select({ total: count() })
        .from(t)
        .leftJoin(contactInboxModel, eq(contactInboxModel.id, t.contactInboxId))
        .where(whereCondition),
    ])

    const contactInboxIds = rows.map((r) => r.contactInboxId)
    const contactEventMap = new Map<string, ContactEventData>()

    for (const row of rows) {
      contactEventMap.set(row.contactInboxId, {
        contactId: row.contactId,
        contactInboxId: row.contactInboxId,
        occurredAt: this.getSequenceOccurredAt(row, eventType),
        errorContent: row.errorContent ?? undefined,
      })
    }

    return { contactInboxIds, contactEventMap, total: totalRow?.total ?? 0 }
  }

  async getContactIdsPage(input: {
    workspaceId: string
    sequenceId: string
    stepId: string
    eventType: SequenceStepEventType
    cursor: string | null
    limit: number
    excludeContactIds?: string[]
  }): Promise<{ id: string; contactId: string }[]> {
    const t = sequenceDispatchModel
    const { eventCondition } = this.buildEventFilter(input.eventType)

    return await db
      .select({
        id: t.id,
        contactId: t.contactId,
      })
      .from(t)
      .leftJoin(contactInboxModel, eq(contactInboxModel.id, t.contactInboxId))
      .where(
        and(
          eq(t.workspaceId, input.workspaceId),
          eq(t.sequenceId, input.sequenceId),
          eq(t.stepId, input.stepId),
          eventCondition,
          input.cursor ? gt(t.id, input.cursor) : undefined,
          input.excludeContactIds?.length
            ? notInArray(t.contactId, input.excludeContactIds)
            : undefined,
        ),
      )
      .orderBy(t.id)
      .limit(input.limit)
  }

  private buildEventFilter(eventType: SequenceStepEventType) {
    const t = sequenceDispatchModel
    switch (eventType) {
      case "message:sent":
        return {
          eventCondition: sql`(${t.deliveredAt} IS NOT NULL OR (${t.failedAt} IS NOT NULL AND ${contactInboxModel.channel} IS DISTINCT FROM 'telegram'))`,
          orderColumn: t.deliveredAt,
        }
      case "message:delivered":
        return {
          eventCondition: sql`${t.deliveredAt} IS NOT NULL AND ${contactInboxModel.channel} IS DISTINCT FROM 'telegram'`,
          orderColumn: t.deliveredAt,
        }
      case "message:seen":
        return {
          eventCondition: sql`${t.seenAt} IS NOT NULL AND ${contactInboxModel.channel} IS DISTINCT FROM 'telegram'`,
          orderColumn: t.seenAt,
        }
      case "message:failed":
        return {
          eventCondition: isNotNull(t.failedAt),
          orderColumn: t.failedAt,
        }
      case "flow:clicked":
        return {
          eventCondition: isNotNull(t.clickedAt),
          orderColumn: t.clickedAt,
        }
      default:
        return {
          eventCondition: sql`${t.deliveredAt} IS NOT NULL AND ${contactInboxModel.channel} IS DISTINCT FROM 'telegram'`,
          orderColumn: t.deliveredAt,
        }
    }
  }

  private getSequenceOccurredAt(
    row: {
      deliveredAt: Date | null
      seenAt: Date | null
      failedAt: Date | null
      clickedAt: Date | null
    },
    eventType: SequenceStepEventType,
  ): string {
    switch (eventType) {
      case "message:sent":
        return (row.deliveredAt ?? row.failedAt ?? new Date()).toISOString()
      case "message:delivered":
        return (row.deliveredAt ?? new Date()).toISOString()
      case "message:seen":
        return (row.seenAt ?? new Date()).toISOString()
      case "message:failed":
        return (row.failedAt ?? new Date()).toISOString()
      case "flow:clicked":
        return (row.clickedAt ?? new Date()).toISOString()
      default:
        return new Date().toISOString()
    }
  }

  async updateFailedBulk(items: SequenceFailedBulkUpdateItem[]): Promise<void> {
    if (items.length === 0) {
      return
    }

    const condition = (i: SequenceFailedBulkUpdateItem) => {
      const scope = sql`"sequenceId" = ${i.sequenceId} AND "stepId" = ${i.stepId} AND "contactInboxId" = ${i.contactInboxId}`
      return i.dispatchId && i.workspaceId
        ? sql`(${scope} AND "id" = ${i.dispatchId} AND "workspaceId" = ${i.workspaceId})`
        : sql`(${scope})`
    }
    const predicates = items.map(condition)
    const failedCases = items.map(
      (i) =>
        sql`WHEN ${condition(i)} THEN ${i.occurredAt.toISOString()}::timestamptz`,
    )
    const errorCases = items.map(
      (i) => sql`WHEN ${condition(i)} THEN ${i.errorContent}::text`,
    )

    await db.execute(sql`
      UPDATE "SequenceDispatch"
      SET "failedAt" = COALESCE("failedAt", CASE ${sql.join(failedCases, sql` `)} ELSE NULL::timestamptz END),
          "errorContent" = COALESCE("errorContent", CASE ${sql.join(errorCases, sql` `)} ELSE NULL::text END)
      WHERE ${sql.join(predicates, sql` OR `)}
    `)
  }
}

export const sequenceStatsRepository = new SequenceStatsRepository()
