import { db, sql } from "@chatbotx.io/database/client"
// Narrow subpath, NOT the `queries` barrel: that barrel re-exports the
// contact-filter modules, which dereference schema tables at module scope
// and therefore crash any suite that mocks `@chatbotx.io/database/schema`
// narrowly. Analytics only needs the one timezone helper.
import { resolvedTimezone } from "@chatbotx.io/database/queries/date-bucket"
import { analyticsContactEventModel } from "@chatbotx.io/database/schema"
import type { EventBusMessageMetadata } from "@chatbotx.io/flow-config"
import { createId } from "@chatbotx.io/utils"
import {
  fillContactStatsMonthlySeries,
  fillDailyContactStats,
  fillDailyNewContactsSeries,
  fillDailyTotalContactsSeries,
  fillMonthlyNewContactsSeries,
  fillTotalContactsMonthlySeries,
  shouldUseCagg,
  shouldUseMonthlyGranularity,
} from "../../lib/time-series"
import type {
  ContactCountsSchema,
  ContactEventType,
  ContactStats,
  ContactsByDimension,
  TimeRangeQuery,
} from "../../schemas"
import { BaseRepository } from "./base.repository"
import { getEventBusEventId } from "./event-bus-idempotency"
import {
  buildAnalyticsContactEventFilterClause,
  buildContactIdFilterClause,
  buildEffectiveChannelSql,
  hasAnalyticsScopeFilter,
} from "./scope-filter"

export type InsertContactEventRow = EventBusMessageMetadata & {
  workspaceId: string
  contactId: string
  occurredAt: Date | string | number
  source?: string | null
  sourceId?: string | null
  channel?: string | null
  country?: string | null
  metadata?: Record<string, unknown> | null
}

export class ContactStatsRepository extends BaseRepository {
  async insertEvents(
    payloads: InsertContactEventRow[],
    eventType: ContactEventType,
  ): Promise<void> {
    if (payloads.length === 0) {
      return
    }
    const rows = payloads.map((p) => ({
      eventId: getEventBusEventId(p) ?? createId(),
      workspaceId: p.workspaceId,
      contactId: p.contactId,
      eventType,
      occurredAt:
        p.occurredAt instanceof Date
          ? p.occurredAt
          : new Date(p.occurredAt as string),
      source: p.source ?? null,
      sourceId: p.sourceId ?? null,
      channel: p.channel ?? null,
      country: p.country ?? null,
      metadata: p.metadata ?? null,
    }))
    await db
      .insert(analyticsContactEventModel)
      .values(rows)
      .onConflictDoNothing()
  }

  async getStatsByMinute(
    props: TimeRangeQuery & {
      eventTypes?: ContactEventType[]
    },
  ): Promise<ContactStats[]> {
    const { workspaceId, from, to, eventTypes } = props
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const eventTypeFilter =
      eventTypes && eventTypes.length > 0
        ? sql` AND "eventType" IN (${sql.join(
            eventTypes.map((t) => sql`${t}`),
            sql`, `,
          )})`
        : sql``

    const result = await db.execute(sql`
      SELECT
        time_bucket('1 minute', "occurredAt") AS bucket,
        "eventType",
        COUNT(*)::int AS count,
        COUNT(DISTINCT "contactId")::int AS "uniqueContacts"
      FROM "AnalyticsContactEvent"
      WHERE "workspaceId" = ${workspaceId}
        AND "occurredAt" >= ${from}
        AND "occurredAt" <= ${to}
        ${eventTypeFilter}
        ${contactFilter}
      GROUP BY 1, 2
      ORDER BY 1 ASC, 2 ASC
    `)

    return (
      result.rows as {
        bucket: Date
        eventType: ContactEventType
        count: number
        uniqueContacts: number
      }[]
    ).map((row) => ({
      workspaceId,
      timestamp: row.bucket,
      eventType: row.eventType,
      count: Number(row.count),
      uniqueContacts: Number(row.uniqueContacts),
    }))
  }

  async getStatsByHour(
    props: TimeRangeQuery & {
      eventTypes?: ContactEventType[]
    },
  ): Promise<ContactStats[]> {
    const { workspaceId, from, to, eventTypes } = props
    const scoped = hasAnalyticsScopeFilter(props)
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const eventTypeFilter =
      eventTypes && eventTypes.length > 0
        ? sql` AND "eventType" IN (${sql.join(
            eventTypes.map((t) => sql`${t}`),
            sql`, `,
          )})`
        : sql``

    const result = await db.execute(
      scoped
        ? sql`
            SELECT
              time_bucket('1 hour', "occurredAt") AS bucket,
              "eventType",
              COUNT(*)::int AS count
            FROM "AnalyticsContactEvent"
            WHERE "workspaceId" = ${workspaceId}
              AND "occurredAt" >= ${from}
              AND "occurredAt" <= ${to}
              ${eventTypeFilter}
              ${contactFilter}
            GROUP BY 1, 2
            ORDER BY 1 ASC, 2 ASC
          `
        : sql`
            SELECT
              time_bucket('1 hour', bucket) AS bucket,
              "eventType",
              SUM(count)::int AS count
            FROM analytics_contact_events_hourly
            WHERE "workspaceId" = ${workspaceId}
              AND bucket >= ${from}
              AND bucket <= ${to}
              ${eventTypeFilter}
            GROUP BY 1, 2
            ORDER BY 1 ASC, 2 ASC
          `,
    )

    return (
      result.rows as {
        bucket: Date
        eventType: ContactEventType
        count: number
      }[]
    ).map((row) => ({
      workspaceId,
      timestamp: row.bucket,
      eventType: row.eventType,
      count: Number(row.count),
      uniqueContacts: 0,
    }))
  }

  async getStatsByDay(
    props: TimeRangeQuery & {
      eventTypes?: ContactEventType[]
    },
  ): Promise<ContactStats[]> {
    const { workspaceId, from, to, timezone, eventTypes } = props

    if (shouldUseMonthlyGranularity(props)) {
      return this.getStatsByMonth({ ...props, eventTypes })
    }

    const scoped = hasAnalyticsScopeFilter(props)
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const eventTypeFilter =
      eventTypes && eventTypes.length > 0
        ? sql` AND "eventType" IN (${sql.join(
            eventTypes.map((t) => sql`${t}`),
            sql`, `,
          )})`
        : sql``

    const query =
      !scoped && shouldUseCagg(props)
        ? sql`
            SELECT
              time_bucket('1 day', bucket AT TIME ZONE ${resolvedTimezone(timezone)} AT TIME ZONE 'UTC') AS bucket,
              "eventType",
              SUM(count)::int AS count
            FROM analytics_contact_events_hourly
            WHERE "workspaceId" = ${workspaceId}
              AND bucket >= ${from}
              AND bucket <= ${to}
              ${eventTypeFilter}
            GROUP BY 1, 2
            ORDER BY 1 ASC, 2 ASC
          `
        : sql`
            SELECT
              time_bucket('1 day', "occurredAt" AT TIME ZONE ${resolvedTimezone(timezone)} AT TIME ZONE 'UTC') AS bucket,
              "eventType",
              COUNT(*)::int AS count
            FROM "AnalyticsContactEvent"
            WHERE "workspaceId" = ${workspaceId}
              AND "occurredAt" >= ${from}
              AND "occurredAt" <= ${to}
              ${eventTypeFilter}
              ${contactFilter}
            GROUP BY 1, 2
            ORDER BY 1 ASC, 2 ASC
          `

    const result = await db.execute(query)

    const rows = (
      result.rows as {
        bucket: Date
        eventType: ContactEventType
        count: number
      }[]
    ).map((row) => ({
      workspaceId,
      timestamp: row.bucket,
      eventType: row.eventType,
      count: Number(row.count),
      uniqueContacts: 0,
    }))

    if (!eventTypes || eventTypes.length === 0) {
      return rows
    }
    return fillDailyContactStats({ ...props, rows, eventTypes })
  }

  private async getStatsByMonth(
    props: TimeRangeQuery & {
      eventTypes?: ContactEventType[]
    },
  ): Promise<ContactStats[]> {
    const { workspaceId, from, to, timezone, eventTypes } = props
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const eventTypeFilter =
      eventTypes && eventTypes.length > 0
        ? sql` AND "eventType" IN (${sql.join(
            eventTypes.map((t) => sql`${t}`),
            sql`, `,
          )})`
        : sql``

    const result = await db.execute(sql`
      SELECT
        time_bucket('1 month', "occurredAt" AT TIME ZONE ${resolvedTimezone(timezone)} AT TIME ZONE 'UTC') AS bucket,
        "eventType",
        COUNT(*)::int AS count
      FROM "AnalyticsContactEvent"
      WHERE "workspaceId" = ${workspaceId}
        AND "occurredAt" >= ${from}
        AND "occurredAt" <= ${to}
        ${eventTypeFilter}
        ${contactFilter}
      GROUP BY 1, 2
      ORDER BY 1 ASC, 2 ASC
    `)

    const rows = (
      result.rows as {
        bucket: Date
        eventType: ContactEventType
        count: number
      }[]
    ).map((row) => ({
      workspaceId,
      timestamp: row.bucket,
      eventType: row.eventType,
      count: Number(row.count),
      uniqueContacts: 0,
    }))

    if (!eventTypes || eventTypes.length === 0) {
      return rows
    }
    return fillContactStatsMonthlySeries({ ...props, rows, eventTypes })
  }

  async getContactCountsPerDay(
    props: TimeRangeQuery,
  ): Promise<ContactCountsSchema[]> {
    if (shouldUseMonthlyGranularity(props)) {
      return this.getContactCountsPerMonth(props)
    }

    const { workspaceId, from, to, timezone } = props
    const scoped = hasAnalyticsScopeFilter(props)
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const dayStart = sql`date_trunc('day', ${from}::timestamptz AT TIME ZONE ${resolvedTimezone(timezone)}) AT TIME ZONE ${resolvedTimezone(timezone)}`

    const baselineQuery = sql`
      SELECT COALESCE(
        COUNT(*) FILTER (WHERE "eventType" = 'contact_created') -
        COUNT(*) FILTER (WHERE "eventType" = 'contact_deleted'),
        0
      )::int AS baseline
      FROM "AnalyticsContactEvent"
      WHERE "workspaceId" = ${workspaceId}
        AND "occurredAt" < ${dayStart}
        AND "eventType" IN ('contact_created', 'contact_deleted')
        ${contactFilter}
    `

    const seriesQuery =
      !scoped && shouldUseCagg(props)
        ? sql`
            SELECT
              time_bucket('1 day', bucket AT TIME ZONE ${resolvedTimezone(timezone)} AT TIME ZONE 'UTC') AS day,
              SUM(CASE WHEN "eventType" = 'contact_created' THEN count ELSE 0 END)::int -
              SUM(CASE WHEN "eventType" = 'contact_deleted' THEN count ELSE 0 END)::int AS net
            FROM analytics_contact_events_hourly
            WHERE "workspaceId" = ${workspaceId}
              AND bucket >= ${dayStart}
              AND bucket <= ${to}
              AND "eventType" IN ('contact_created', 'contact_deleted')
            GROUP BY 1
            ORDER BY 1 ASC
          `
        : sql`
            SELECT
              time_bucket('1 day', "occurredAt" AT TIME ZONE ${resolvedTimezone(timezone)} AT TIME ZONE 'UTC') AS day,
              SUM(CASE WHEN "eventType" = 'contact_created' THEN 1 ELSE 0 END)::int -
              SUM(CASE WHEN "eventType" = 'contact_deleted' THEN 1 ELSE 0 END)::int AS net
            FROM "AnalyticsContactEvent"
            WHERE "workspaceId" = ${workspaceId}
              AND "occurredAt" >= ${dayStart}
              AND "occurredAt" <= ${to}
              AND "eventType" IN ('contact_created', 'contact_deleted')
              ${contactFilter}
            GROUP BY 1
            ORDER BY 1 ASC
          `

    const [baselineResult, seriesResult] = await Promise.all([
      db.execute(baselineQuery),
      db.execute(seriesQuery),
    ])

    const baseline = Number(
      (baselineResult.rows[0] as { baseline: number } | undefined)?.baseline ??
        0,
    )

    const raw: ContactCountsSchema[] = (
      seriesResult.rows as { day: Date; net: number }[]
    ).map((row) => ({ date: row.day, count: Number(row.net) }))

    let running = baseline
    const withBaseline = raw.map((r) => {
      running += r.count
      return { date: r.date, count: running }
    })

    return fillDailyTotalContactsSeries({
      ...props,
      raw: withBaseline,
      initialTotal: baseline,
    })
  }

  private async getContactCountsPerMonth(
    props: TimeRangeQuery,
  ): Promise<ContactCountsSchema[]> {
    const { workspaceId, from, to, timezone } = props
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const monthStart = sql`date_trunc('month', ${from}::timestamptz AT TIME ZONE ${resolvedTimezone(timezone)}) AT TIME ZONE ${resolvedTimezone(timezone)}`

    const [baselineResult, seriesResult] = await Promise.all([
      db.execute(sql`
        SELECT COALESCE(
          COUNT(*) FILTER (WHERE "eventType" = 'contact_created') -
          COUNT(*) FILTER (WHERE "eventType" = 'contact_deleted'),
          0
        )::int AS baseline
        FROM "AnalyticsContactEvent"
        WHERE "workspaceId" = ${workspaceId}
          AND "occurredAt" < ${monthStart}
          AND "eventType" IN ('contact_created', 'contact_deleted')
          ${contactFilter}
      `),
      db.execute(sql`
        SELECT
          time_bucket('1 month', "occurredAt" AT TIME ZONE ${resolvedTimezone(timezone)} AT TIME ZONE 'UTC') AS month,
          SUM(CASE WHEN "eventType" = 'contact_created' THEN 1 ELSE 0 END)::int -
          SUM(CASE WHEN "eventType" = 'contact_deleted' THEN 1 ELSE 0 END)::int AS net
        FROM "AnalyticsContactEvent"
        WHERE "workspaceId" = ${workspaceId}
          AND "occurredAt" >= ${monthStart}
          AND "occurredAt" <= ${to}
          AND "eventType" IN ('contact_created', 'contact_deleted')
          ${contactFilter}
        GROUP BY 1
        ORDER BY 1 ASC
      `),
    ])

    const baseline = Number(
      (baselineResult.rows[0] as { baseline: number } | undefined)?.baseline ??
        0,
    )

    const raw: ContactCountsSchema[] = (
      seriesResult.rows as { month: Date; net: number }[]
    ).map((row) => ({ date: row.month, count: Number(row.net) }))

    let running = baseline
    const withBaseline = raw.map((r) => {
      running += r.count
      return { date: r.date, count: running }
    })

    return fillTotalContactsMonthlySeries({
      ...props,
      raw: withBaseline,
      initialTotal: baseline,
    })
  }

  async getNewContactsPerDay(
    props: TimeRangeQuery,
  ): Promise<ContactCountsSchema[]> {
    if (shouldUseMonthlyGranularity(props)) {
      return this.getNewContactsPerMonth(props)
    }

    const { workspaceId, from, to, timezone } = props
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const result = await db.execute(sql`
      SELECT
        time_bucket('1 day', "occurredAt" AT TIME ZONE ${resolvedTimezone(timezone)} AT TIME ZONE 'UTC') AS day,
        COUNT(DISTINCT "contactId")::int AS new_contacts
      FROM "AnalyticsContactEvent"
      WHERE "workspaceId" = ${workspaceId}
        AND "occurredAt" >= ${from}
        AND "occurredAt" <= ${to}
        AND "eventType" = 'contact_created'
        ${contactFilter}
      GROUP BY 1
      ORDER BY 1 ASC
    `)

    const raw = (result.rows as { day: Date; new_contacts: number }[]).map(
      (row) => ({
        date: row.day,
        count: Number(row.new_contacts),
      }),
    )

    return fillDailyNewContactsSeries({ ...props, raw })
  }

  private async getNewContactsPerMonth(
    props: TimeRangeQuery,
  ): Promise<ContactCountsSchema[]> {
    const { workspaceId, from, to, timezone } = props
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const result = await db.execute(sql`
      SELECT
        time_bucket('1 month', "occurredAt" AT TIME ZONE ${resolvedTimezone(timezone)} AT TIME ZONE 'UTC') AS month,
        COUNT(DISTINCT "contactId")::int AS new_contacts
      FROM "AnalyticsContactEvent"
      WHERE "workspaceId" = ${workspaceId}
        AND "occurredAt" >= ${from}
        AND "occurredAt" <= ${to}
        AND "eventType" = 'contact_created'
        ${contactFilter}
      GROUP BY 1
      ORDER BY 1 ASC
    `)

    const raw = (result.rows as { month: Date; new_contacts: number }[]).map(
      (row) => ({
        date: row.month,
        count: Number(row.new_contacts),
      }),
    )

    return fillMonthlyNewContactsSeries({ ...props, raw })
  }

  async getNewContactsCount(props: TimeRangeQuery): Promise<number> {
    const { workspaceId, from, to } = props
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const result = await db.execute(sql`
      SELECT COUNT(DISTINCT "contactId")::int AS count
      FROM "AnalyticsContactEvent"
      WHERE "workspaceId" = ${workspaceId}
        AND "occurredAt" >= ${from}
        AND "occurredAt" <= ${to}
        AND "eventType" = 'contact_created'
        ${contactFilter}
    `)

    return Number((result.rows[0] as { count: number } | undefined)?.count ?? 0)
  }

  async getBlockedContactsPerDay(
    props: TimeRangeQuery,
  ): Promise<ContactCountsSchema[]> {
    if (shouldUseMonthlyGranularity(props)) {
      return this.getBlockedContactsPerMonth(props)
    }

    const { workspaceId, from, to, timezone } = props
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const result = await db.execute(sql`
      SELECT
        time_bucket('1 day', "occurredAt" AT TIME ZONE ${resolvedTimezone(timezone)} AT TIME ZONE 'UTC') AS day,
        COUNT(DISTINCT "contactId")::int AS blocked_contacts
      FROM "AnalyticsContactEvent"
      WHERE "workspaceId" = ${workspaceId}
        AND "occurredAt" >= ${from}
        AND "occurredAt" <= ${to}
        AND "eventType" = 'contact_blocked'
        ${contactFilter}
      GROUP BY 1
      ORDER BY 1 ASC
    `)

    const raw = (result.rows as { day: Date; blocked_contacts: number }[]).map(
      (row) => ({
        date: row.day,
        count: Number(row.blocked_contacts),
      }),
    )

    return fillDailyNewContactsSeries({ ...props, raw })
  }

  private async getBlockedContactsPerMonth(
    props: TimeRangeQuery,
  ): Promise<ContactCountsSchema[]> {
    const { workspaceId, from, to, timezone } = props
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const result = await db.execute(sql`
      SELECT
        time_bucket('1 month', "occurredAt" AT TIME ZONE ${resolvedTimezone(timezone)} AT TIME ZONE 'UTC') AS month,
        COUNT(DISTINCT "contactId")::int AS blocked_contacts
      FROM "AnalyticsContactEvent"
      WHERE "workspaceId" = ${workspaceId}
        AND "occurredAt" >= ${from}
        AND "occurredAt" <= ${to}
        AND "eventType" = 'contact_blocked'
        ${contactFilter}
      GROUP BY 1
      ORDER BY 1 ASC
    `)

    const raw = (
      result.rows as { month: Date; blocked_contacts: number }[]
    ).map((row) => ({
      date: row.month,
      count: Number(row.blocked_contacts),
    }))

    return fillMonthlyNewContactsSeries({ ...props, raw })
  }

  async getBlockedContactsCount(props: TimeRangeQuery): Promise<number> {
    const { workspaceId, from, to } = props
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const result = await db.execute(sql`
      SELECT COUNT(DISTINCT "contactId")::int AS count
      FROM "AnalyticsContactEvent"
      WHERE "workspaceId" = ${workspaceId}
        AND "occurredAt" >= ${from}
        AND "occurredAt" <= ${to}
        AND "eventType" = 'contact_blocked'
        ${contactFilter}
    `)

    return Number((result.rows[0] as { count: number } | undefined)?.count ?? 0)
  }

  async getContactsCount(props: TimeRangeQuery): Promise<number> {
    const { workspaceId } = props

    if (!hasAnalyticsScopeFilter(props)) {
      const result = await db.execute(sql`
        SELECT COALESCE(SUM(ics."totalContacts"), 0)::int AS total
        FROM "InboxContactStat" ics
        INNER JOIN "Inbox" i ON i.id = ics."inboxId"
        WHERE i."workspaceId" = ${workspaceId}
      `)

      return Number(
        (result.rows[0] as { total: number } | undefined)?.total ?? 0,
      )
    }

    const contactFilter = buildContactIdFilterClause(props, sql`c.id`)
    const result = await db.execute(sql`
      SELECT COUNT(*)::int AS total
      FROM "Contact" c
      WHERE c."workspaceId" = ${workspaceId}
        ${contactFilter}
    `)

    return Number((result.rows[0] as { total: number } | undefined)?.total ?? 0)
  }

  async getContactsByCountry(
    props: TimeRangeQuery,
  ): Promise<ContactsByDimension[]> {
    const { workspaceId, from, to } = props
    const contactFilter = buildAnalyticsContactEventFilterClause(props)

    const result = await db.execute(sql`
      SELECT
        "country" AS dimension,
        COUNT(*)::int AS count,
        COUNT(DISTINCT "contactId")::int AS "uniqueContacts"
      FROM "AnalyticsContactEvent"
      WHERE "workspaceId" = ${workspaceId}
        AND "occurredAt" >= ${from}
        AND "occurredAt" <= ${to}
        AND "eventType" = 'contact_created'
        AND "country" IS NOT NULL
        AND "country" != ''
        ${contactFilter}
      GROUP BY 1
      ORDER BY count DESC
    `)

    return (
      result.rows as {
        dimension: string
        count: number
        uniqueContacts: number
      }[]
    ).map((row) => ({
      dimension: row.dimension,
      count: Number(row.count),
      uniqueContacts: Number(row.uniqueContacts),
    }))
  }

  /**
   * Current subscribers grouped by effective messenger/channel (`telegram`,
   * `max`, `webchat`, `whatsapp`, etc.) across `ContactInbox`.
   */
  async getAllContactsByChannel(
    props: TimeRangeQuery,
  ): Promise<ContactsByDimension[]> {
    const { workspaceId, inboxId, channelGroup } = props
    const effectiveChannel = buildEffectiveChannelSql()
    const inboxCond = inboxId ? sql` AND ci."inboxId" = ${inboxId}` : sql``
    const channelCond = channelGroup
      ? sql` AND (${effectiveChannel}) = ${channelGroup.toLowerCase()}`
      : sql``
    const entrySourceFilter = props.entrySource
      ? buildContactIdFilterClause(
          { workspaceId, entrySource: props.entrySource },
          sql`ci."contactId"`,
        )
      : sql``

    const result = await db.execute(sql`
      SELECT
        (${effectiveChannel}) AS dimension,
        COUNT(*)::int AS count,
        COUNT(DISTINCT ci."contactId")::int AS "uniqueContacts"
      FROM "ContactInbox" ci
      INNER JOIN "Inbox" i ON i.id = ci."inboxId"
      LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
      WHERE i."workspaceId" = ${workspaceId}
        ${inboxCond}
        ${channelCond}
        ${entrySourceFilter}
      GROUP BY 1
      ORDER BY "uniqueContacts" DESC
    `)

    return (
      result.rows as {
        dimension: string
        count: number
        uniqueContacts: number
      }[]
    ).map((row) => ({
      dimension: row.dimension,
      count: Number(row.count),
      uniqueContacts: Number(row.uniqueContacts),
    }))
  }

  /**
   * New subscribers in `[from, to]` grouped by effective messenger/channel
   * (`telegram`, `max`, `webchat`, etc.), resolving API-bridged Telegram & MAX
   * bots via `ContactInbox` -> `Inbox` -> `IntegrationApi`.
   */
  async getContactsByChannel(
    props: TimeRangeQuery,
  ): Promise<ContactsByDimension[]> {
    const { workspaceId, from, to, inboxId, channelGroup } = props
    const effectiveChannel = buildEffectiveChannelSql()
    const contactFilter = buildAnalyticsContactEventFilterClause(
      props,
      sql`ace."contactId"`,
    )
    const ciInboxCond = inboxId ? sql` AND ci."inboxId" = ${inboxId}` : sql``
    const ciChannelCond = channelGroup
      ? sql` AND (${effectiveChannel}) = ${channelGroup.toLowerCase()}`
      : sql``

    const result = await db.execute(sql`
      SELECT
        COALESCE(ci_chan.eff_channel, NULLIF(LOWER(ace."channel"), '')) AS dimension,
        COUNT(*)::int AS count,
        COUNT(DISTINCT ace."contactId")::int AS "uniqueContacts"
      FROM "AnalyticsContactEvent" ace
      LEFT JOIN LATERAL (
        SELECT (${effectiveChannel}) AS eff_channel
        FROM "ContactInbox" ci
        INNER JOIN "Inbox" i ON i.id = ci."inboxId"
        LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
        WHERE (ci.id = ace."contactId" OR ci."contactId" = ace."contactId")
          AND i."workspaceId" = ${workspaceId}
          ${ciInboxCond}
          ${ciChannelCond}
        ORDER BY ci."createdAt" ASC
        LIMIT 1
      ) ci_chan ON TRUE
      WHERE ace."workspaceId" = ${workspaceId}
        AND ace."occurredAt" >= ${from}
        AND ace."occurredAt" <= ${to}
        AND ace."eventType" = 'contact_created'
        ${contactFilter}
      GROUP BY 1
      HAVING COALESCE(ci_chan.eff_channel, NULLIF(LOWER(ace."channel"), '')) IS NOT NULL
      ORDER BY "uniqueContacts" DESC
    `)

    return (
      result.rows as {
        dimension: string
        count: number
        uniqueContacts: number
      }[]
    ).map((row) => ({
      dimension: row.dimension,
      count: Number(row.count),
      uniqueContacts: Number(row.uniqueContacts),
    }))
  }

  /**
   * New subscribers in `[from, to]` grouped by real human-readable entry
   * source (mini-landings/forms, reflinks, magic-links, deep links, matched
   * AutomatedResponse -> Flow start commands, imports, webchat, direct).
   */
  async getContactsBySource(
    props: TimeRangeQuery,
  ): Promise<ContactsByDimension[]> {
    const { workspaceId, from, to, inboxId, channelGroup } = props
    const effectiveChannel = buildEffectiveChannelSql()
    const contactFilter = buildAnalyticsContactEventFilterClause(
      props,
      sql`ace."contactId"`,
    )
    const inboxCond = inboxId ? sql` AND ci."inboxId" = ${inboxId}` : sql``
    const channelCond = channelGroup
      ? sql` AND (${effectiveChannel}) = ${channelGroup.toLowerCase()}`
      : sql``

    const result = await db.execute(sql`
      WITH target_events AS (
        SELECT DISTINCT ace."contactId" AS event_contact_id
        FROM "AnalyticsContactEvent" ace
        WHERE ace."workspaceId" = ${workspaceId}
          AND ace."occurredAt" >= ${from}
          AND ace."occurredAt" <= ${to}
          AND ace."eventType" = 'contact_created'
          ${contactFilter}
      ),
      target_ci AS (
        SELECT DISTINCT
          te.event_contact_id,
          ci.id AS ci_id,
          ci."contactId" AS real_contact_id,
          ci.source AS ci_source,
          ci.referral AS ci_referral,
          ci."webchatParentUrl" AS ci_webchat_url
        FROM target_events te
        LEFT JOIN LATERAL (
          SELECT ci2.*
          FROM "ContactInbox" ci2
          INNER JOIN "Inbox" i ON i.id = ci2."inboxId"
          LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
          WHERE (ci2.id = te.event_contact_id OR ci2."contactId" = te.event_contact_id)
            AND i."workspaceId" = ${workspaceId}
            ${inboxCond}
            ${channelCond}
          ORDER BY ci2."createdAt" ASC
          LIMIT 1
        ) ci ON TRUE
      ),
      cmd_flows AS (
        SELECT DISTINCT ON (LOWER(kw))
          LOWER(kw) AS cmd,
          f.name AS flow_name
        FROM "AutomatedResponse" ar
        CROSS JOIN LATERAL UNNEST(ar.keywords) AS kw
        INNER JOIN "Flow" f ON f.id = ar."flowId"
        WHERE ar."workspaceId" = ${workspaceId}
          AND ar.status = TRUE
        ORDER BY LOWER(kw), ar."createdAt" DESC
      ),
      first_flow AS (
        SELECT DISTINCT ON (fns."contactInboxId")
          fns."contactInboxId",
          f.name AS flow_name
        FROM "FlowNodeStat" fns
        INNER JOIN "Flow" f ON f.id = fns."flowId"
        INNER JOIN target_ci tci ON tci.ci_id = fns."contactInboxId"
        WHERE fns."workspaceId" = ${workspaceId}
        ORDER BY fns."contactInboxId", COALESCE(fns."occurredAt", fns."createdAt") ASC
      ),
      first_msg AS (
        SELECT DISTINCT ON (m."contactInboxId")
          m."contactInboxId",
          m.text
        FROM "Message" m
        INNER JOIN target_ci tci ON tci.ci_id = m."contactInboxId"
        WHERE m."workspaceId" = ${workspaceId}
          AND m."senderType" = 'contact'
        ORDER BY m."contactInboxId", m."createdAt" ASC
      ),
      first_form AS (
        SELECT DISTINCT ON (COALESCE(fls."contactInboxId", ci_fb.id))
          COALESCE(fls."contactInboxId", ci_fb.id) AS "contactInboxId",
          flf.name AS form_name,
          flf.kind AS form_kind
        FROM "FunnelLeadSubmission" fls
        INNER JOIN "FunnelLeadForm" flf ON flf.id = fls."formId"
        LEFT JOIN "ContactInbox" ci_fb
          ON fls."contactInboxId" IS NULL
          AND fls."contactId" IS NOT NULL
          AND ci_fb."contactId" = fls."contactId"
        WHERE fls."workspaceId" = ${workspaceId}
          AND COALESCE(fls."contactInboxId", ci_fb.id) IS NOT NULL
        ORDER BY COALESCE(fls."contactInboxId", ci_fb.id), fls."createdAt" ASC
      ),
      first_reflink AS (
        SELECT DISTINCT ON (rls."contactInboxId")
          rls."contactInboxId",
          rl.name AS reflink_name
        FROM "RefLinkStat" rls
        INNER JOIN "Reflink" rl ON rl.id = rls."linkId"
        WHERE rls."workspaceId" = ${workspaceId}
        ORDER BY rls."contactInboxId", rls."occurredAt" ASC
      ),
      first_magic AS (
        SELECT DISTINCT ON (mls."contactInboxId")
          mls."contactInboxId",
          ml.name AS magic_name
        FROM "MagicLinkStat" mls
        INNER JOIN "MagicLink" ml ON ml.id = mls."linkId"
        WHERE mls."workspaceId" = ${workspaceId}
        ORDER BY mls."contactInboxId", mls."occurredAt" ASC
      ),
      attributed AS (
        SELECT
          tci.event_contact_id AS "contactId",
          COALESCE(
            CASE
              WHEN ff.form_name IS NOT NULL THEN
                CASE WHEN ff.form_kind = 'mini_landing' THEN 'Лендинг: ' ELSE 'Форма: ' END || ff.form_name
              WHEN fr.reflink_name IS NOT NULL THEN 'Реф-ссылка: ' || fr.reflink_name
              WHEN fmg.magic_name IS NOT NULL THEN 'Редирект: ' || fmg.magic_name
              WHEN tci.ci_referral->>'source' = 'ADS' THEN 'Реклама: ' || COALESCE(NULLIF(BTRIM(tci.ci_referral->>'adTitle'), ''), 'Click-to-Message')
              WHEN COALESCE(NULLIF(BTRIM(tci.ci_referral->>'ref'), ''), NULLIF(BTRIM(c.ref), '')) IS NOT NULL
                THEN 'Метка: ' || COALESCE(NULLIF(BTRIM(tci.ci_referral->>'ref'), ''), NULLIF(BTRIM(c.ref), ''))
              WHEN fm.text IS NOT NULL AND BTRIM(fm.text) LIKE '/%' THEN
                CASE
                  WHEN BTRIM(fm.text) ~* '^/start[[:space:]]+[^[:space:]]+'
                    THEN 'Диплинк: /start ' || LOWER(SPLIT_PART(REGEXP_REPLACE(BTRIM(fm.text), '[[:space:]]+', ' ', 'g'), ' ', 2))
                  WHEN LOWER(SPLIT_PART(BTRIM(fm.text), ' ', 1)) = '/start'
                    THEN 'Прямой запуск (/start)'
                  WHEN COALESCE(cf.flow_name, ffl.flow_name) IS NOT NULL
                    THEN COALESCE(cf.flow_name, ffl.flow_name) || ' (' || LOWER(SPLIT_PART(BTRIM(fm.text), ' ', 1)) || ')'
                  ELSE 'Команда ' || LOWER(SPLIT_PART(BTRIM(fm.text), ' ', 1))
                END
              WHEN tci.ci_source = 'import' THEN 'Импорт базы'
              WHEN tci.ci_webchat_url IS NOT NULL AND BTRIM(tci.ci_webchat_url) != '' THEN 'Виджет на сайте'
              WHEN tci.ci_id IS NOT NULL THEN 'Прямое сообщение'
              ELSE NULL
            END,
            'Прямое обращение'
          ) AS source_label
        FROM target_ci tci
        LEFT JOIN "Contact" c ON c.id = tci.real_contact_id
        LEFT JOIN first_form ff ON ff."contactInboxId" = tci.ci_id
        LEFT JOIN first_reflink fr ON fr."contactInboxId" = tci.ci_id
        LEFT JOIN first_magic fmg ON fmg."contactInboxId" = tci.ci_id
        LEFT JOIN first_msg fm ON fm."contactInboxId" = tci.ci_id
        LEFT JOIN cmd_flows cf ON cf.cmd = LOWER(SPLIT_PART(BTRIM(COALESCE(fm.text, '')), ' ', 1))
        LEFT JOIN first_flow ffl ON ffl."contactInboxId" = tci.ci_id
      )
      SELECT
        source_label AS dimension,
        COUNT(*)::int AS count,
        COUNT(DISTINCT "contactId")::int AS "uniqueContacts"
      FROM attributed
      GROUP BY 1
      ORDER BY "uniqueContacts" DESC
    `)

    return (
      result.rows as {
        dimension: string
        count: number
        uniqueContacts: number
      }[]
    ).map((row) => ({
      dimension: row.dimension,
      count: Number(row.count),
      uniqueContacts: Number(row.uniqueContacts),
    }))
  }
}

export const contactStatsRepository = new ContactStatsRepository()
