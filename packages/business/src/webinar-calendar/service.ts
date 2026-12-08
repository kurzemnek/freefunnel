import {
  and,
  db,
  desc,
  describeDatabaseError,
  eq,
  findOrFail,
  inArray,
  isUniqueViolationError,
  lte,
  ne,
  sql,
} from "@chatbotx.io/database/client"
import {
  contactInboxModel,
  contactModel,
  inboxModel,
  type WebinarScheduledSlot,
  webinarEnrollmentModel,
  webinarEventModel,
} from "@chatbotx.io/database/schema"
import type {
  WebinarEnrollmentModel,
  WebinarEventModel,
} from "@chatbotx.io/database/types"
import { createId } from "@chatbotx.io/utils"
import { BaseService } from "../base.service"
import { ChatbotXException } from "../errors"
import {
  computeNextDueAt,
  computeWebinarSchedule,
  recomputeScheduleOnReschedule,
} from "./scheduler"
import type {
  CreateWebinarEventRequest,
  RescheduleWebinarEventRequest,
  UpdateWebinarEventRequest,
} from "./schema"

export type WebinarEventStats = {
  totalEnrollments: number
  pendingEnrollments: number
  sentMessages: number
  heldBlockedMessages: number
}

export type WebinarEnrollmentSummary = {
  id: string
  eventId: string
  contactId: string
  contactName: string | null
  contactPhone: string | null
  channel: string
  status: string
  effectiveStartsAt: Date
  nextDueAt: Date | null
  sentCount: number
  totalSlots: number
  createdAt: Date
}

const DISPATCH_CLAIM_LEASE_MS = 5 * 60_000

function rethrowWebinarSlugConflict(error: unknown): never {
  if (
    isUniqueViolationError(error) ||
    describeDatabaseError(error).code === "23505"
  ) {
    throw new ChatbotXException(
      "Этот короткий адрес (slug) уже занят",
      "conflict",
      409,
    )
  }
  throw error
}

export class WebinarCalendarService extends BaseService {
  private async assertWorkspaceInboxes(
    workspaceId: string,
    refs: {
      telegramInboxId?: string | null
      maxInboxId?: string | null
    },
  ): Promise<void> {
    if (refs.telegramInboxId) {
      const [row] = await db
        .select({ id: inboxModel.id })
        .from(inboxModel)
        .where(
          and(
            eq(inboxModel.id, refs.telegramInboxId),
            eq(inboxModel.workspaceId, workspaceId),
          ),
        )
        .limit(1)
      if (!row) {
        throw new ChatbotXException(
          "Selected Telegram inbox does not belong to this workspace",
          "badRequest",
          400,
        )
      }
    }

    if (refs.maxInboxId) {
      const [row] = await db
        .select({ id: inboxModel.id })
        .from(inboxModel)
        .where(
          and(
            eq(inboxModel.id, refs.maxInboxId),
            eq(inboxModel.workspaceId, workspaceId),
          ),
        )
        .limit(1)
      if (!row) {
        throw new ChatbotXException(
          "Selected MAX inbox does not belong to this workspace",
          "badRequest",
          400,
        )
      }
    }
  }

  async listEvents(workspaceId: string): Promise<
    Array<
      WebinarEventModel & {
        stats: WebinarEventStats
      }
    >
  > {
    const events = await db
      .select()
      .from(webinarEventModel)
      .where(eq(webinarEventModel.workspaceId, workspaceId))
      .orderBy(desc(webinarEventModel.startsAt))

    if (events.length === 0) {
      return []
    }

    const aggregated = await db
      .select({
        eventId: webinarEnrollmentModel.eventId,
        totalEnrollments: sql<number>`count(*)::int`,
        pendingEnrollments: sql<number>`count(*) filter (where ${webinarEnrollmentModel.nextDueAt} is not null and ${webinarEnrollmentModel.status} = 'active')::int`,
        sentMessages: sql<number>`coalesce(sum((select count(*) from jsonb_array_elements(${webinarEnrollmentModel.scheduledJobs}) as elem where elem->>'status' = 'sent')), 0)::int`,
        heldBlockedMessages: sql<number>`coalesce(sum((select count(*) from jsonb_array_elements(${webinarEnrollmentModel.scheduledJobs}) as elem where elem->>'status' = 'held_blocked')), 0)::int`,
      })
      .from(webinarEnrollmentModel)
      .where(eq(webinarEnrollmentModel.workspaceId, workspaceId))
      .groupBy(webinarEnrollmentModel.eventId)

    const statsByEventId = new Map(aggregated.map((row) => [row.eventId, row]))

    return events.map((event) => {
      const counts = statsByEventId.get(event.id)
      return {
        ...event,
        stats: {
          totalEnrollments: Number(counts?.totalEnrollments ?? 0),
          pendingEnrollments: Number(counts?.pendingEnrollments ?? 0),
          sentMessages: Number(counts?.sentMessages ?? 0),
          heldBlockedMessages: Number(counts?.heldBlockedMessages ?? 0),
        },
      }
    })
  }

  async findEventOrFail(input: {
    workspaceId: string
    id: string
  }): Promise<WebinarEventModel> {
    return await findOrFail({
      table: webinarEventModel,
      where: { workspaceId: input.workspaceId, id: input.id },
      message: "Webinar event not found",
    })
  }

  async getEvent(input: {
    workspaceId: string
    id: string
  }): Promise<WebinarEventModel> {
    return await this.findEventOrFail(input)
  }

  async findActiveBySlug(input: {
    workspaceId: string
    slug: string
  }): Promise<WebinarEventModel | null> {
    const [row] = await db
      .select()
      .from(webinarEventModel)
      .where(
        and(
          eq(webinarEventModel.workspaceId, input.workspaceId),
          eq(webinarEventModel.slug, input.slug),
          inArray(webinarEventModel.status, ["active", "scheduled", "live"]),
        ),
      )
      .limit(1)
    return row ?? null
  }

  async createEvent(input: {
    workspaceId: string
    data: CreateWebinarEventRequest
  }): Promise<WebinarEventModel> {
    await this.assertWorkspaceInboxes(input.workspaceId, {
      telegramInboxId: input.data.telegramInboxId,
      maxInboxId: input.data.maxInboxId,
    })

    let created: WebinarEventModel | undefined
    try {
      const rows = await db
        .insert(webinarEventModel)
        .values({
          id: createId(),
          workspaceId: input.workspaceId,
          name: input.data.name,
          slug: input.data.slug,
          mode: input.data.mode,
          status: "active",
          startsAt: input.data.startsAt,
          timezone: input.data.timezone,
          roomUrl: input.data.roomUrl,
          replayStartsAt: input.data.replayStartsAt ?? null,
          replayRoomUrl: input.data.replayRoomUrl?.trim() || null,
          replayInviteText: input.data.replayInviteText?.trim() || null,
          telegramInboxId: input.data.telegramInboxId ?? null,
          maxInboxId: input.data.maxInboxId ?? null,
          warmupSteps: input.data.warmupSteps,
          serviceReminders: input.data.serviceReminders,
          latePolicy: input.data.latePolicy,
        })
        .returning()
      created = rows[0]
    } catch (error) {
      rethrowWebinarSlugConflict(error)
    }

    if (!created) {
      throw new ChatbotXException("Failed to create webinar event")
    }
    return created
  }

  async updateEvent(input: {
    workspaceId: string
    data: UpdateWebinarEventRequest
    now?: Date
  }): Promise<WebinarEventModel> {
    await this.assertWorkspaceInboxes(input.workspaceId, {
      telegramInboxId: input.data.telegramInboxId,
      maxInboxId: input.data.maxInboxId,
    })

    const updatedAt = input.now ?? new Date()

    try {
      return await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(webinarEventModel)
          .where(
            and(
              eq(webinarEventModel.workspaceId, input.workspaceId),
              eq(webinarEventModel.id, input.data.id),
            ),
          )
          .limit(1)

        if (!existing) {
          throw new ChatbotXException(
            "Webinar event not found",
            "notFound",
            404,
          )
        }

        const nextMode =
          input.data.mode ??
          (existing.mode === "autowebinar" ? "autowebinar" : "live")
        const nextStartsAt = input.data.startsAt ?? existing.startsAt
        const nextTimezone = input.data.timezone ?? existing.timezone
        const nextRoomUrl = input.data.roomUrl ?? existing.roomUrl
        const nextReplayStartsAt =
          input.data.replayStartsAt === undefined
            ? existing.replayStartsAt
            : input.data.replayStartsAt
        const nextReplayRoomUrl =
          input.data.replayRoomUrl === undefined
            ? existing.replayRoomUrl
            : input.data.replayRoomUrl?.trim() || null
        const nextReplayInviteText =
          input.data.replayInviteText === undefined
            ? existing.replayInviteText
            : input.data.replayInviteText?.trim() || null
        const nextWarmupSteps = input.data.warmupSteps ?? existing.warmupSteps
        const nextServiceReminders =
          input.data.serviceReminders ?? existing.serviceReminders
        const nextLatePolicy = input.data.latePolicy ?? existing.latePolicy
        const nextStatus = input.data.status ?? existing.status

        const [updatedEvent] = await tx
          .update(webinarEventModel)
          .set({
            name: input.data.name ?? existing.name,
            slug: input.data.slug ?? existing.slug,
            mode: nextMode,
            status: nextStatus,
            startsAt: nextStartsAt,
            timezone: nextTimezone,
            roomUrl: nextRoomUrl,
            replayStartsAt: nextReplayStartsAt,
            replayRoomUrl: nextReplayRoomUrl,
            replayInviteText: nextReplayInviteText,
            telegramInboxId:
              input.data.telegramInboxId === undefined
                ? existing.telegramInboxId
                : input.data.telegramInboxId,
            maxInboxId:
              input.data.maxInboxId === undefined
                ? existing.maxInboxId
                : input.data.maxInboxId,
            warmupSteps: nextWarmupSteps,
            serviceReminders: nextServiceReminders,
            latePolicy: nextLatePolicy,
            updatedAt,
          })
          .where(eq(webinarEventModel.id, existing.id))
          .returning()

        const enrollments = await tx
          .select()
          .from(webinarEnrollmentModel)
          .where(eq(webinarEnrollmentModel.eventId, existing.id))

        for (const enrollment of enrollments) {
          if (enrollment.status === "cancelled") {
            continue
          }
          const recomputed = recomputeScheduleOnReschedule({
            existingSlots: enrollment.scheduledJobs,
            rescheduledAt: updatedAt,
            scheduleInput: {
              mode: nextMode,
              startsAt: nextStartsAt,
              timezone: nextTimezone,
              roomUrl: nextRoomUrl,
              replayStartsAt: nextReplayStartsAt,
              replayRoomUrl: nextReplayRoomUrl,
              replayInviteText: nextReplayInviteText,
              warmupSteps: nextWarmupSteps,
              serviceReminders: nextServiceReminders,
              latePolicy: nextLatePolicy,
            },
          })

          await tx
            .update(webinarEnrollmentModel)
            .set({
              effectiveStartsAt: recomputed.effectiveStartsAt,
              scheduledJobs: recomputed.slots,
              nextDueAt: recomputed.nextDueAt,
              status: recomputed.nextDueAt ? "active" : "completed",
              updatedAt,
            })
            .where(eq(webinarEnrollmentModel.id, enrollment.id))
        }

        if (!updatedEvent) {
          throw new ChatbotXException("Failed to update webinar event")
        }
        return updatedEvent
      })
    } catch (error) {
      rethrowWebinarSlugConflict(error)
    }
  }

  async listEnrollments(input: {
    workspaceId: string
    eventId: string
    limit?: number
  }): Promise<WebinarEnrollmentSummary[]> {
    await this.findEventOrFail({
      workspaceId: input.workspaceId,
      id: input.eventId,
    })

    const cappedLimit = Math.min(Math.max(input.limit ?? 100, 1), 500)

    const rows = await db
      .select({
        enrollment: webinarEnrollmentModel,
        contact: {
          firstName: contactModel.firstName,
          lastName: contactModel.lastName,
          email: contactModel.email,
          phoneNumber: contactModel.phoneNumber,
        },
      })
      .from(webinarEnrollmentModel)
      .innerJoin(
        contactModel,
        eq(contactModel.id, webinarEnrollmentModel.contactId),
      )
      .where(
        and(
          eq(webinarEnrollmentModel.workspaceId, input.workspaceId),
          eq(webinarEnrollmentModel.eventId, input.eventId),
        ),
      )
      .orderBy(desc(webinarEnrollmentModel.createdAt))
      .limit(cappedLimit)

    return rows.map(({ enrollment, contact }) => {
      const joinedName = [contact.firstName, contact.lastName]
        .filter(Boolean)
        .join(" ")
        .trim()
      return {
        id: enrollment.id,
        eventId: enrollment.eventId,
        contactId: enrollment.contactId,
        contactName: joinedName || contact.email || null,
        contactPhone: contact.phoneNumber ?? null,
        channel: enrollment.channel,
        status: enrollment.status,
        effectiveStartsAt: enrollment.effectiveStartsAt,
        nextDueAt: enrollment.nextDueAt,
        sentCount: enrollment.scheduledJobs.filter((s) => s.status === "sent")
          .length,
        totalSlots: enrollment.scheduledJobs.length,
        createdAt: enrollment.createdAt,
      }
    })
  }

  async deleteEvent(input: { workspaceId: string; id: string }): Promise<void> {
    await this.findEventOrFail(input)
    await db
      .delete(webinarEventModel)
      .where(
        and(
          eq(webinarEventModel.workspaceId, input.workspaceId),
          eq(webinarEventModel.id, input.id),
        ),
      )
  }

  /**
   * Idempotent contact enrollment:
   * - If the contactInbox is already enrolled in this webinar, returns the existing
   *   enrollment without duplicating scheduled jobs (safe on repeated `/start`).
   */
  async enrollContact(input: {
    workspaceId: string
    eventId: string
    contactId: string
    contactInboxId: string
    channel: string
    enrolledAt?: Date
  }): Promise<{ enrollment: WebinarEnrollmentModel; created: boolean }> {
    const event = await this.findEventOrFail({
      workspaceId: input.workspaceId,
      id: input.eventId,
    })

    const [existing] = await db
      .select()
      .from(webinarEnrollmentModel)
      .where(
        and(
          eq(webinarEnrollmentModel.eventId, event.id),
          eq(webinarEnrollmentModel.contactInboxId, input.contactInboxId),
        ),
      )
      .limit(1)

    if (existing) {
      return { enrollment: existing, created: false }
    }

    const now = input.enrolledAt ?? new Date()
    const computed = computeWebinarSchedule({
      mode: event.mode === "autowebinar" ? "autowebinar" : "live",
      startsAt: event.startsAt,
      enrolledAt: now,
      timezone: event.timezone,
      roomUrl: event.roomUrl,
      replayStartsAt: event.replayStartsAt,
      replayRoomUrl: event.replayRoomUrl,
      replayInviteText: event.replayInviteText,
      warmupSteps: event.warmupSteps,
      serviceReminders: event.serviceReminders,
      latePolicy: event.latePolicy,
    })

    const [inserted] = await db
      .insert(webinarEnrollmentModel)
      .values({
        id: createId(),
        workspaceId: input.workspaceId,
        eventId: event.id,
        contactId: input.contactId,
        contactInboxId: input.contactInboxId,
        channel: input.channel,
        effectiveStartsAt: computed.effectiveStartsAt,
        status: computed.nextDueAt ? "active" : "completed",
        scheduledJobs: computed.slots,
        nextDueAt: computed.nextDueAt,
      })
      .returning()

    if (!inserted) {
      throw new ChatbotXException("Failed to enroll contact in webinar")
    }
    return { enrollment: inserted, created: true }
  }

  /**
   * 1-click webinar date/time/room reschedule:
   * Updates `WebinarEvent` and atomically recomputes every active enrollment's
   * pending jobs while preserving already-`sent` receipts!
   */
  async rescheduleEvent(input: {
    workspaceId: string
    data: RescheduleWebinarEventRequest
    now?: Date
  }): Promise<{ event: WebinarEventModel; updatedEnrollments: number }> {
    const rescheduledAt = input.now ?? new Date()

    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(webinarEventModel)
        .where(
          and(
            eq(webinarEventModel.workspaceId, input.workspaceId),
            eq(webinarEventModel.id, input.data.id),
          ),
        )
        .limit(1)

      if (!existing) {
        throw new ChatbotXException("Webinar event not found", "notFound", 404)
      }

      const nextRoomUrl = input.data.roomUrl ?? existing.roomUrl
      const nextReplayStartsAt =
        input.data.replayStartsAt === undefined
          ? existing.replayStartsAt
          : input.data.replayStartsAt
      const nextReplayRoomUrl =
        input.data.replayRoomUrl === undefined
          ? existing.replayRoomUrl
          : input.data.replayRoomUrl?.trim() || null

      const [updatedEvent] = await tx
        .update(webinarEventModel)
        .set({
          startsAt: input.data.startsAt,
          roomUrl: nextRoomUrl,
          replayStartsAt: nextReplayStartsAt,
          replayRoomUrl: nextReplayRoomUrl,
          updatedAt: rescheduledAt,
        })
        .where(eq(webinarEventModel.id, existing.id))
        .returning()

      const enrollments = await tx
        .select()
        .from(webinarEnrollmentModel)
        .where(eq(webinarEnrollmentModel.eventId, existing.id))

      let updatedEnrollments = 0
      for (const enrollment of enrollments) {
        if (enrollment.status === "cancelled") {
          continue
        }
        const recomputed = recomputeScheduleOnReschedule({
          existingSlots: enrollment.scheduledJobs,
          rescheduledAt,
          scheduleInput: {
            mode: existing.mode === "autowebinar" ? "autowebinar" : "live",
            startsAt: input.data.startsAt,
            timezone: existing.timezone,
            roomUrl: nextRoomUrl,
            replayStartsAt: nextReplayStartsAt,
            replayRoomUrl: nextReplayRoomUrl,
            replayInviteText: existing.replayInviteText,
            warmupSteps: existing.warmupSteps,
            serviceReminders: existing.serviceReminders,
            latePolicy: existing.latePolicy,
          },
        })

        await tx
          .update(webinarEnrollmentModel)
          .set({
            effectiveStartsAt: recomputed.effectiveStartsAt,
            scheduledJobs: recomputed.slots,
            nextDueAt: recomputed.nextDueAt,
            status: recomputed.nextDueAt ? "active" : "completed",
            updatedAt: rescheduledAt,
          })
          .where(eq(webinarEnrollmentModel.id, enrollment.id))

        updatedEnrollments += 1
      }

      return {
        event: updatedEvent ?? existing,
        updatedEnrollments,
      }
    })
  }

  /**
   * Fetches enrollments that have at least one slot due at or before `now`,
   * excluding paused webinars and optionally scoping to a single `enrollmentId`.
   */
  async listDueEnrollments(input: {
    now?: Date
    limit?: number
    enrollmentId?: string
  }) {
    const now = input.now ?? new Date()
    const limit = input.limit ?? 100

    const conditions = [
      eq(webinarEnrollmentModel.status, "active"),
      lte(webinarEnrollmentModel.nextDueAt, now),
      ne(webinarEventModel.status, "paused"),
    ]

    if (input.enrollmentId) {
      conditions.push(eq(webinarEnrollmentModel.id, input.enrollmentId))
    }

    return await db
      .select({
        enrollment: webinarEnrollmentModel,
        contact: contactModel,
        contactInbox: contactInboxModel,
      })
      .from(webinarEnrollmentModel)
      .innerJoin(
        webinarEventModel,
        eq(webinarEventModel.id, webinarEnrollmentModel.eventId),
      )
      .innerJoin(
        contactModel,
        eq(contactModel.id, webinarEnrollmentModel.contactId),
      )
      .innerJoin(
        contactInboxModel,
        eq(contactInboxModel.id, webinarEnrollmentModel.contactInboxId),
      )
      .where(and(...conditions))
      .limit(limit)
  }

  /**
   * Atomically claims an enrollment row for dispatch by advancing `nextDueAt`
   * by a short lease window only if `nextDueAt <= now` still holds. Prevents
   * duplicate sends when an immediate `/start` trigger races with the cron job.
   */
  async claimEnrollmentForDispatch(input: {
    enrollmentId: string
    now?: Date
  }): Promise<WebinarEnrollmentModel | null> {
    const now = input.now ?? new Date()
    const leaseUntil = new Date(now.getTime() + DISPATCH_CLAIM_LEASE_MS)
    const [claimed] = await db
      .update(webinarEnrollmentModel)
      .set({
        nextDueAt: leaseUntil,
        updatedAt: now,
      })
      .where(
        and(
          eq(webinarEnrollmentModel.id, input.enrollmentId),
          eq(webinarEnrollmentModel.status, "active"),
          lte(webinarEnrollmentModel.nextDueAt, now),
        ),
      )
      .returning()

    return claimed ?? null
  }

  async saveEnrollmentSlots(input: {
    enrollmentId: string
    slots: WebinarScheduledSlot[]
  }): Promise<void> {
    const nextDueAt = computeNextDueAt(input.slots)
    await db
      .update(webinarEnrollmentModel)
      .set({
        scheduledJobs: input.slots,
        nextDueAt,
        status: nextDueAt ? "active" : "completed",
        updatedAt: new Date(),
      })
      .where(eq(webinarEnrollmentModel.id, input.enrollmentId))
  }
}

export const webinarCalendarService = new WebinarCalendarService()
