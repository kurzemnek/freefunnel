import "server-only"

import { db, sql } from "@chatbotx.io/database/client"
import { resolvedTimezone } from "@chatbotx.io/database/queries/date-bucket"
import { withCache } from "@chatbotx.io/redis"
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  startOfDay,
  startOfMonth,
} from "date-fns"
import { formatEffectiveChannelLabel } from "../lib/channel-display"
import type {
  AnalyticsBreakdownResponse,
  EntrySourceKind,
  StackedSeriesPoint,
} from "../schema/breakdown"

const FROM_FLOOR = new Date("2020-01-01T00:00:00.000Z")

export type GetSourcesBreakdownInput = {
  workspaceId: string
  from: Date | string
  to: Date | string
  timezone?: string
  inboxId?: string
  channelGroup?: string
  entrySource?: string
}

type CubeCellRow = {
  inbox_id: string
  inbox_name: string
  raw_channel: string
  effective_channel: string
  source_key: string | null
  source_kind: EntrySourceKind | null
  source_label: string | null
  raw_trigger: string | null
  flow_name: string | null
  total_contacts: number
  new_contacts: number
  active_contacts: number
  blocked_total: number
  blocked_in_range: number
  delivered_flow_contacts: number
}

type MessageRollupRow = {
  inbox_id: string
  incoming_in_range: number
  bot_in_range: number
  incoming_total: number
  bot_total: number
}

type NewContactSeriesRow = {
  bucket: Date | string
  inbox_id: string
  effective_channel: string
  source_key: string
  count: number
}

type MessageSeriesRow = {
  bucket: Date | string
  inbox_id: string
  count: number
}

function clampDate(d: Date | string, fallback: Date): Date {
  const parsed = d instanceof Date ? d : new Date(d)
  if (Number.isNaN(parsed.getTime())) {
    return fallback
  }
  return parsed < FROM_FLOOR ? FROM_FLOOR : parsed
}

function round1(val: number): number {
  return Math.round(val * 10) / 10
}

function buildBucketKeys(
  from: Date,
  to: Date,
  granularity: "day" | "month",
  earliestActivity?: Date | null,
): string[] {
  let effectiveFrom = from
  if (
    granularity === "month" &&
    earliestActivity &&
    earliestActivity > from &&
    differenceInCalendarDays(to, from) > 120
  ) {
    effectiveFrom = earliestActivity
  }

  const keys: string[] = []
  if (granularity === "month") {
    let cursor = startOfMonth(effectiveFrom)
    const end = startOfMonth(to)
    let guard = 0
    while (cursor <= end && guard < 120) {
      keys.push(
        `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}-01T00:00:00.000Z`,
      )
      cursor = addMonths(cursor, 1)
      guard += 1
    }
    return keys
  }

  let cursor = startOfDay(effectiveFrom)
  const end = startOfDay(to)
  let guard = 0
  while (cursor <= end && guard < 120) {
    keys.push(
      `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}-${String(cursor.getUTCDate()).padStart(2, "0")}T00:00:00.000Z`,
    )
    cursor = addDays(cursor, 1)
    guard += 1
  }
  return keys
}

function normalizeBucketKey(
  raw: Date | string,
  granularity: "day" | "month",
): string {
  const d = raw instanceof Date ? raw : new Date(raw)
  if (granularity === "month") {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01T00:00:00.000Z`
  }
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}T00:00:00.000Z`
}

export async function getSourcesBreakdown(
  input: GetSourcesBreakdownInput,
): Promise<AnalyticsBreakdownResponse> {
  const from = clampDate(input.from, FROM_FLOOR)
  const to = clampDate(input.to, new Date())
  const tz = resolvedTimezone(input.timezone ?? "UTC")
  const inboxId = input.inboxId?.trim() || undefined
  const channelGroup = input.channelGroup?.trim().toLowerCase() || undefined
  const entrySource = input.entrySource?.trim() || undefined

  const cacheKey = [
    "analytics:sources-breakdown:v1",
    input.workspaceId,
    from.toISOString(),
    to.toISOString(),
    tz,
    inboxId ?? "",
    channelGroup ?? "",
    entrySource ?? "",
  ].join(":")

  return await withCache(
    cacheKey,
    async () => {
      const diffDays = Math.max(0, differenceInCalendarDays(to, from))
      const granularity: "day" | "month" = diffDays > 90 ? "month" : "day"
      const bucketInterval = granularity === "month" ? "1 month" : "1 day"

      const effectiveChannelSql = sql`CASE
        WHEN i.channel = 'telegram' THEN 'telegram'
        WHEN i.channel = 'max' THEN 'max'
        WHEN i.channel = 'api' AND (
          i.name ~* '(^|[^a-zа-яё0-9])telegram([^a-zа-яё0-9]|$)'
          OR COALESCE(ia."callbackUrl", '') ~* '/telegram(/|$)'
        ) THEN 'telegram'
        WHEN i.channel = 'api' AND (
          i.name ~* '(^|[^a-zа-яё0-9])max([^a-zа-яё0-9]|$)'
          OR COALESCE(ia."callbackUrl", '') ~* '/max(/|$)'
        ) THEN 'max'
        ELSE LOWER(i.channel)
      END`

      // 1. Cube Rollup: (inboxId x sourceKey) across all workspace inboxes (excluding smtp)
      const cubePromise = db.execute(sql`
        WITH workspace_inboxes AS (
          SELECT
            i.id AS inbox_id,
            i.name AS inbox_name,
            i.channel AS raw_channel,
            (${effectiveChannelSql}) AS effective_channel
          FROM "Inbox" i
          LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
          WHERE i."workspaceId" = ${input.workspaceId}
            AND i.channel != 'smtp'
        ),
        cmd_flows AS (
          SELECT DISTINCT ON (LOWER(kw))
            LOWER(kw) AS cmd,
            f.name AS flow_name
          FROM "AutomatedResponse" ar
          CROSS JOIN LATERAL UNNEST(ar.keywords) AS kw
          INNER JOIN "Flow" f ON f.id = ar."flowId"
          WHERE ar."workspaceId" = ${input.workspaceId}
            AND ar.status = TRUE
          ORDER BY LOWER(kw), ar."createdAt" DESC
        ),
        first_msg AS (
          SELECT DISTINCT ON (m."contactInboxId")
            m."contactInboxId",
            m.text
          FROM "Message" m
          WHERE m."workspaceId" = ${input.workspaceId}
            AND m."senderType" = 'contact'
          ORDER BY m."contactInboxId", m."createdAt" ASC
        ),
        first_flow AS (
          SELECT DISTINCT ON (fns."contactInboxId")
            fns."contactInboxId",
            f.name AS flow_name
          FROM "FlowNodeStat" fns
          INNER JOIN "Flow" f ON f.id = fns."flowId"
          WHERE fns."workspaceId" = ${input.workspaceId}
          ORDER BY fns."contactInboxId", COALESCE(fns."occurredAt", fns."createdAt") ASC
        ),
        delivered_ci AS (
          SELECT DISTINCT fns."contactInboxId"
          FROM "FlowNodeStat" fns
          WHERE fns."workspaceId" = ${input.workspaceId}
            AND fns."eventType" IN ('message:sent', 'message:delivered', 'seen')
        ),
        active_ci AS (
          SELECT DISTINCT cah."inboxId", cah."contactId"
          FROM "ContactActiveHourly" cah
          WHERE cah."workspaceId" = ${input.workspaceId}
            AND cah."hourBucket" >= ${from}
            AND cah."hourBucket" <= ${to}
        ),
        first_form AS (
          SELECT DISTINCT ON (COALESCE(fls."contactInboxId", ci_fb.id))
            COALESCE(fls."contactInboxId", ci_fb.id) AS "contactInboxId",
            fls."formId"::text AS form_id,
            flf.name AS form_name,
            flf.kind AS form_kind
          FROM "FunnelLeadSubmission" fls
          INNER JOIN "FunnelLeadForm" flf ON flf.id = fls."formId"
          LEFT JOIN "ContactInbox" ci_fb
            ON fls."contactInboxId" IS NULL
            AND fls."contactId" IS NOT NULL
            AND ci_fb."contactId" = fls."contactId"
          WHERE fls."workspaceId" = ${input.workspaceId}
            AND COALESCE(fls."contactInboxId", ci_fb.id) IS NOT NULL
          ORDER BY COALESCE(fls."contactInboxId", ci_fb.id), fls."createdAt" ASC
        ),
        first_reflink AS (
          SELECT DISTINCT ON (rls."contactInboxId")
            rls."contactInboxId",
            rls."linkId"::text AS link_id,
            rl.name AS reflink_name
          FROM "RefLinkStat" rls
          INNER JOIN "Reflink" rl ON rl.id = rls."linkId"
          WHERE rls."workspaceId" = ${input.workspaceId}
          ORDER BY rls."contactInboxId", rls."occurredAt" ASC
        ),
        first_magic AS (
          SELECT DISTINCT ON (mls."contactInboxId")
            mls."contactInboxId",
            mls."linkId"::text AS link_id,
            ml.name AS magic_name
          FROM "MagicLinkStat" mls
          INNER JOIN "MagicLink" ml ON ml.id = mls."linkId"
          WHERE mls."workspaceId" = ${input.workspaceId}
          ORDER BY mls."contactInboxId", mls."occurredAt" ASC
        ),
        attributed AS (
          SELECT
            wi.inbox_id,
            wi.inbox_name,
            wi.raw_channel,
            wi.effective_channel,
            ci.id AS contact_inbox_id,
            ci."contactId" AS contact_id,
            ci."createdAt" AS created_at,
            c."blockedAt" AS blocked_at,
            (ac."contactId" IS NOT NULL) AS is_active,
            (dci."contactInboxId" IS NOT NULL) AS has_delivered_flow,
            CASE
              WHEN ci.id IS NULL THEN NULL
              WHEN ff.form_id IS NOT NULL THEN 'form:' || ff.form_id
              WHEN fr.link_id IS NOT NULL THEN 'reflink:' || fr.link_id
              WHEN fmg.link_id IS NOT NULL THEN 'magic:' || fmg.link_id
              WHEN ci.referral->>'source' = 'ADS' THEN 'ads:' || COALESCE(NULLIF(BTRIM(ci.referral->>'adId'), ''), 'meta')
              WHEN COALESCE(NULLIF(BTRIM(ci.referral->>'ref'), ''), NULLIF(BTRIM(c.ref), '')) IS NOT NULL
                THEN 'ref:' || COALESCE(NULLIF(BTRIM(ci.referral->>'ref'), ''), NULLIF(BTRIM(c.ref), ''))
              WHEN fm.text IS NOT NULL AND BTRIM(fm.text) LIKE '/%' THEN
                CASE
                  WHEN BTRIM(fm.text) ~* '^/start[[:space:]]+[^[:space:]]+'
                    THEN 'start:' || LOWER(SPLIT_PART(REGEXP_REPLACE(BTRIM(fm.text), '[[:space:]]+', ' ', 'g'), ' ', 2))
                  ELSE 'cmd:' || LOWER(SPLIT_PART(REGEXP_REPLACE(BTRIM(fm.text), '[[:space:]]+', ' ', 'g'), ' ', 1))
                END
              WHEN ci.source = 'import' THEN 'other:import'
              WHEN ci."webchatParentUrl" IS NOT NULL AND BTRIM(ci."webchatParentUrl") != '' THEN 'other:webchat'
              ELSE 'other:direct'
            END AS source_key,
            CASE
              WHEN ci.id IS NULL THEN NULL
              WHEN ff.form_id IS NOT NULL THEN
                CASE WHEN ff.form_kind = 'mini_landing' THEN 'mini_landing' ELSE 'lead_form' END
              WHEN fr.link_id IS NOT NULL THEN 'reflink'
              WHEN fmg.link_id IS NOT NULL THEN 'magic_link'
              WHEN ci.referral->>'source' = 'ADS' THEN 'ads'
              WHEN COALESCE(NULLIF(BTRIM(ci.referral->>'ref'), ''), NULLIF(BTRIM(c.ref), '')) IS NOT NULL THEN 'referral'
              WHEN fm.text IS NOT NULL AND BTRIM(fm.text) LIKE '/%' THEN
                CASE
                  WHEN BTRIM(fm.text) ~* '^/start[[:space:]]+[^[:space:]]+' THEN 'deeplink'
                  ELSE 'command'
                END
              WHEN ci.source = 'import' THEN 'import'
              WHEN ci."webchatParentUrl" IS NOT NULL AND BTRIM(ci."webchatParentUrl") != '' THEN 'webchat'
              ELSE 'direct'
            END AS source_kind,
            CASE
              WHEN ci.id IS NULL THEN NULL
              WHEN ff.form_id IS NOT NULL THEN
                (CASE WHEN ff.form_kind = 'mini_landing' THEN 'Лендинг: ' ELSE 'Форма: ' END) || ff.form_name
              WHEN fr.link_id IS NOT NULL THEN 'Реф-ссылка: ' || fr.reflink_name
              WHEN fmg.link_id IS NOT NULL THEN 'Редирект: ' || fmg.magic_name
              WHEN ci.referral->>'source' = 'ADS' THEN 'Реклама: ' || COALESCE(NULLIF(BTRIM(ci.referral->>'adTitle'), ''), 'Click-to-Message')
              WHEN COALESCE(NULLIF(BTRIM(ci.referral->>'ref'), ''), NULLIF(BTRIM(c.ref), '')) IS NOT NULL
                THEN 'Метка: ' || COALESCE(NULLIF(BTRIM(ci.referral->>'ref'), ''), NULLIF(BTRIM(c.ref), ''))
              WHEN fm.text IS NOT NULL AND BTRIM(fm.text) LIKE '/%' THEN
                CASE
                  WHEN BTRIM(fm.text) ~* '^/start[[:space:]]+[^[:space:]]+'
                    THEN 'Диплинк /start ' || LOWER(SPLIT_PART(REGEXP_REPLACE(BTRIM(fm.text), '[[:space:]]+', ' ', 'g'), ' ', 2))
                  WHEN LOWER(SPLIT_PART(BTRIM(fm.text), ' ', 1)) = '/start'
                    THEN 'Прямой запуск (/start)'
                  WHEN COALESCE(cf.flow_name, ffl.flow_name) IS NOT NULL
                    THEN COALESCE(cf.flow_name, ffl.flow_name) || ' (' || LOWER(SPLIT_PART(BTRIM(fm.text), ' ', 1)) || ')'
                  ELSE 'Команда ' || LOWER(SPLIT_PART(BTRIM(fm.text), ' ', 1))
                END
              WHEN ci.source = 'import' THEN 'Импорт базы'
              WHEN ci."webchatParentUrl" IS NOT NULL AND BTRIM(ci."webchatParentUrl") != '' THEN 'Виджет на сайте'
              ELSE 'Прямое сообщение'
            END AS source_label,
            CASE
              WHEN fm.text IS NOT NULL AND BTRIM(fm.text) LIKE '/%'
                THEN LOWER(SPLIT_PART(BTRIM(fm.text), ' ', 1))
              ELSE NULL
            END AS raw_trigger,
            COALESCE(cf.flow_name, ffl.flow_name) AS flow_name
          FROM workspace_inboxes wi
          LEFT JOIN "ContactInbox" ci ON ci."inboxId" = wi.inbox_id
          LEFT JOIN "Contact" c ON c.id = ci."contactId"
          LEFT JOIN first_form ff ON ff."contactInboxId" = ci.id
          LEFT JOIN first_reflink fr ON fr."contactInboxId" = ci.id
          LEFT JOIN first_magic fmg ON fmg."contactInboxId" = ci.id
          LEFT JOIN first_msg fm ON fm."contactInboxId" = ci.id
          LEFT JOIN cmd_flows cf ON cf.cmd = LOWER(SPLIT_PART(BTRIM(COALESCE(fm.text, '')), ' ', 1))
          LEFT JOIN first_flow ffl ON ffl."contactInboxId" = ci.id
          LEFT JOIN active_ci ac ON ac."inboxId" = wi.inbox_id AND ac."contactId" = ci."contactId"
          LEFT JOIN delivered_ci dci ON dci."contactInboxId" = ci.id
        )
        SELECT
          inbox_id::text AS inbox_id,
          inbox_name,
          raw_channel,
          effective_channel,
          source_key,
          source_kind,
          MAX(source_label) AS source_label,
          MAX(raw_trigger) AS raw_trigger,
          MAX(flow_name) AS flow_name,
          COUNT(contact_inbox_id)::int AS total_contacts,
          COUNT(contact_inbox_id) FILTER (WHERE created_at >= ${from} AND created_at <= ${to})::int AS new_contacts,
          COUNT(contact_inbox_id) FILTER (WHERE is_active)::int AS active_contacts,
          COUNT(contact_inbox_id) FILTER (WHERE blocked_at IS NOT NULL)::int AS blocked_total,
          COUNT(contact_inbox_id) FILTER (WHERE blocked_at >= ${from} AND blocked_at <= ${to})::int AS blocked_in_range,
          COUNT(contact_inbox_id) FILTER (WHERE has_delivered_flow)::int AS delivered_flow_contacts
        FROM attributed
        GROUP BY 1, 2, 3, 4, 5, 6
        ORDER BY total_contacts DESC
      `)

      // 2. Message Rollup per Inbox (honoring entrySource if set)
      const msgSourceFilter = entrySource
        ? sql`
          AND ci.id IN (
            WITH first_msg AS (
              SELECT DISTINCT ON (m2."contactInboxId")
                m2."contactInboxId",
                m2.text
              FROM "Message" m2
              WHERE m2."workspaceId" = ${input.workspaceId}
                AND m2."senderType" = 'contact'
              ORDER BY m2."contactInboxId", m2."createdAt" ASC
            ),
            first_form AS (
              SELECT DISTINCT ON (COALESCE(fls."contactInboxId", ci_fb.id))
                COALESCE(fls."contactInboxId", ci_fb.id) AS "contactInboxId",
                fls."formId"::text AS form_id
              FROM "FunnelLeadSubmission" fls
              LEFT JOIN "ContactInbox" ci_fb
                ON fls."contactInboxId" IS NULL
                AND fls."contactId" IS NOT NULL
                AND ci_fb."contactId" = fls."contactId"
              WHERE fls."workspaceId" = ${input.workspaceId}
                AND COALESCE(fls."contactInboxId", ci_fb.id) IS NOT NULL
              ORDER BY COALESCE(fls."contactInboxId", ci_fb.id), fls."createdAt" ASC
            ),
            first_reflink AS (
              SELECT DISTINCT ON (rls."contactInboxId")
                rls."contactInboxId",
                rls."linkId"::text AS link_id
              FROM "RefLinkStat" rls
              WHERE rls."workspaceId" = ${input.workspaceId}
              ORDER BY rls."contactInboxId", rls."occurredAt" ASC
            ),
            first_magic AS (
              SELECT DISTINCT ON (mls."contactInboxId")
                mls."contactInboxId",
                mls."linkId"::text AS link_id
              FROM "MagicLinkStat" mls
              WHERE mls."workspaceId" = ${input.workspaceId}
              ORDER BY mls."contactInboxId", mls."occurredAt" ASC
            )
            SELECT ci2.id
            FROM "ContactInbox" ci2
            INNER JOIN "Inbox" i2 ON i2.id = ci2."inboxId"
            INNER JOIN "Contact" c2 ON c2.id = ci2."contactId"
            LEFT JOIN first_form ff ON ff."contactInboxId" = ci2.id
            LEFT JOIN first_reflink fr ON fr."contactInboxId" = ci2.id
            LEFT JOIN first_magic fmg ON fmg."contactInboxId" = ci2.id
            LEFT JOIN first_msg fm ON fm."contactInboxId" = ci2.id
            WHERE i2."workspaceId" = ${input.workspaceId}
              AND (
                CASE
                  WHEN ff.form_id IS NOT NULL THEN 'form:' || ff.form_id
                  WHEN fr.link_id IS NOT NULL THEN 'reflink:' || fr.link_id
                  WHEN fmg.link_id IS NOT NULL THEN 'magic:' || fmg.link_id
                  WHEN ci2.referral->>'source' = 'ADS' THEN 'ads:' || COALESCE(NULLIF(BTRIM(ci2.referral->>'adId'), ''), 'meta')
                  WHEN COALESCE(NULLIF(BTRIM(ci2.referral->>'ref'), ''), NULLIF(BTRIM(c2.ref), '')) IS NOT NULL
                    THEN 'ref:' || COALESCE(NULLIF(BTRIM(ci2.referral->>'ref'), ''), NULLIF(BTRIM(c2.ref), ''))
                  WHEN fm.text IS NOT NULL AND BTRIM(fm.text) LIKE '/%' THEN
                    CASE
                      WHEN BTRIM(fm.text) ~* '^/start[[:space:]]+[^[:space:]]+'
                        THEN 'start:' || LOWER(SPLIT_PART(REGEXP_REPLACE(BTRIM(fm.text), '[[:space:]]+', ' ', 'g'), ' ', 2))
                      ELSE 'cmd:' || LOWER(SPLIT_PART(REGEXP_REPLACE(BTRIM(fm.text), '[[:space:]]+', ' ', 'g'), ' ', 1))
                    END
                  WHEN ci2.source = 'import' THEN 'other:import'
                  WHEN ci2."webchatParentUrl" IS NOT NULL AND BTRIM(ci2."webchatParentUrl") != '' THEN 'other:webchat'
                  ELSE 'other:direct'
                END
              ) = ${entrySource}
          )
        `
        : sql``

      const messagesRollupPromise = db.execute(sql`
        SELECT
          ci."inboxId"::text AS inbox_id,
          COUNT(*) FILTER (WHERE m."senderType" = 'contact' AND m."createdAt" >= ${from} AND m."createdAt" <= ${to})::int AS incoming_in_range,
          COUNT(*) FILTER (WHERE m."senderType" IN ('bot', 'user') AND m."createdAt" >= ${from} AND m."createdAt" <= ${to})::int AS bot_in_range,
          COUNT(*) FILTER (WHERE m."senderType" = 'contact')::int AS incoming_total,
          COUNT(*) FILTER (WHERE m."senderType" IN ('bot', 'user'))::int AS bot_total
        FROM "Message" m
        INNER JOIN "ContactInbox" ci ON ci.id = m."contactInboxId"
        WHERE m."workspaceId" = ${input.workspaceId}
          ${msgSourceFilter}
        GROUP BY 1
      `)

      // 3. Time-series of new contacts by (bucket, inboxId, effectiveChannel, sourceKey)
      const newContactSeriesPromise = db.execute(sql`
        WITH first_msg AS (
          SELECT DISTINCT ON (m."contactInboxId")
            m."contactInboxId",
            m.text
          FROM "Message" m
          WHERE m."workspaceId" = ${input.workspaceId}
            AND m."senderType" = 'contact'
          ORDER BY m."contactInboxId", m."createdAt" ASC
        ),
        first_form AS (
          SELECT DISTINCT ON (COALESCE(fls."contactInboxId", ci_fb.id))
            COALESCE(fls."contactInboxId", ci_fb.id) AS "contactInboxId",
            fls."formId"::text AS form_id
          FROM "FunnelLeadSubmission" fls
          LEFT JOIN "ContactInbox" ci_fb
            ON fls."contactInboxId" IS NULL
            AND fls."contactId" IS NOT NULL
            AND ci_fb."contactId" = fls."contactId"
          WHERE fls."workspaceId" = ${input.workspaceId}
            AND COALESCE(fls."contactInboxId", ci_fb.id) IS NOT NULL
          ORDER BY COALESCE(fls."contactInboxId", ci_fb.id), fls."createdAt" ASC
        ),
        first_reflink AS (
          SELECT DISTINCT ON (rls."contactInboxId")
            rls."contactInboxId",
            rls."linkId"::text AS link_id
          FROM "RefLinkStat" rls
          WHERE rls."workspaceId" = ${input.workspaceId}
          ORDER BY rls."contactInboxId", rls."occurredAt" ASC
        ),
        first_magic AS (
          SELECT DISTINCT ON (mls."contactInboxId")
            mls."contactInboxId",
            mls."linkId"::text AS link_id
          FROM "MagicLinkStat" mls
          WHERE mls."workspaceId" = ${input.workspaceId}
          ORDER BY mls."contactInboxId", mls."occurredAt" ASC
        )
        SELECT
          time_bucket(${bucketInterval}::interval, ci."createdAt" AT TIME ZONE ${tz} AT TIME ZONE 'UTC') AS bucket,
          i.id::text AS inbox_id,
          (${effectiveChannelSql}) AS effective_channel,
          CASE
            WHEN ff.form_id IS NOT NULL THEN 'form:' || ff.form_id
            WHEN fr.link_id IS NOT NULL THEN 'reflink:' || fr.link_id
            WHEN fmg.link_id IS NOT NULL THEN 'magic:' || fmg.link_id
            WHEN ci.referral->>'source' = 'ADS' THEN 'ads:' || COALESCE(NULLIF(BTRIM(ci.referral->>'adId'), ''), 'meta')
            WHEN COALESCE(NULLIF(BTRIM(ci.referral->>'ref'), ''), NULLIF(BTRIM(c.ref), '')) IS NOT NULL
              THEN 'ref:' || COALESCE(NULLIF(BTRIM(ci.referral->>'ref'), ''), NULLIF(BTRIM(c.ref), ''))
            WHEN fm.text IS NOT NULL AND BTRIM(fm.text) LIKE '/%' THEN
              CASE
                WHEN BTRIM(fm.text) ~* '^/start[[:space:]]+[^[:space:]]+'
                  THEN 'start:' || LOWER(SPLIT_PART(REGEXP_REPLACE(BTRIM(fm.text), '[[:space:]]+', ' ', 'g'), ' ', 2))
                ELSE 'cmd:' || LOWER(SPLIT_PART(REGEXP_REPLACE(BTRIM(fm.text), '[[:space:]]+', ' ', 'g'), ' ', 1))
              END
            WHEN ci.source = 'import' THEN 'other:import'
            WHEN ci."webchatParentUrl" IS NOT NULL AND BTRIM(ci."webchatParentUrl") != '' THEN 'other:webchat'
            ELSE 'other:direct'
          END AS source_key,
          COUNT(*)::int AS count
        FROM "ContactInbox" ci
        INNER JOIN "Inbox" i ON i.id = ci."inboxId"
        INNER JOIN "Contact" c ON c.id = ci."contactId"
        LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
        LEFT JOIN first_form ff ON ff."contactInboxId" = ci.id
        LEFT JOIN first_reflink fr ON fr."contactInboxId" = ci.id
        LEFT JOIN first_magic fmg ON fmg."contactInboxId" = ci.id
        LEFT JOIN first_msg fm ON fm."contactInboxId" = ci.id
        WHERE i."workspaceId" = ${input.workspaceId}
          AND i.channel != 'smtp'
          AND ci."createdAt" >= ${from}
          AND ci."createdAt" <= ${to}
        GROUP BY 1, 2, 3, 4
        ORDER BY 1 ASC
      `)

      // 4. Time-series of messages by (bucket, inboxId)
      const messageSeriesPromise = db.execute(sql`
        SELECT
          time_bucket(${bucketInterval}::interval, m."createdAt" AT TIME ZONE ${tz} AT TIME ZONE 'UTC') AS bucket,
          ci."inboxId"::text AS inbox_id,
          COUNT(*)::int AS count
        FROM "Message" m
        INNER JOIN "ContactInbox" ci ON ci.id = m."contactInboxId"
        WHERE m."workspaceId" = ${input.workspaceId}
          AND m."createdAt" >= ${from}
          AND m."createdAt" <= ${to}
          ${msgSourceFilter}
        GROUP BY 1, 2
        ORDER BY 1 ASC
      `)

      // 5. Mini-Landings & Lead Forms funnel
      const miniLandingsPromise = db.execute(sql`
        SELECT
          flf.id::text AS form_id,
          flf.name,
          flf.slug,
          flf.kind,
          flf."viewsCount"::int AS views_a,
          flf."viewsVariantB"::int AS views_b,
          flf."telegramInboxId"::text AS tg_inbox_id,
          flf."maxInboxId"::text AS max_inbox_id,
          COUNT(fls.id)::int AS submissions_total,
          COUNT(fls.id) FILTER (WHERE fls."createdAt" >= ${from} AND fls."createdAt" <= ${to})::int AS submissions_in_range,
          COUNT(fls.id) FILTER (WHERE fls."claimedAt" IS NOT NULL AND fls."claimedChannel" = 'telegram')::int AS claimed_tg,
          COUNT(fls.id) FILTER (WHERE fls."claimedAt" IS NOT NULL AND fls."claimedChannel" = 'max')::int AS claimed_max,
          COUNT(fls.id) FILTER (WHERE fls."claimedAt" IS NOT NULL)::int AS claimed_total
        FROM "FunnelLeadForm" flf
        LEFT JOIN "FunnelLeadSubmission" fls ON fls."formId" = flf.id
        WHERE flf."workspaceId" = ${input.workspaceId}
        GROUP BY flf.id, flf.name, flf.slug, flf.kind, flf."viewsCount", flf."viewsVariantB", flf."telegramInboxId", flf."maxInboxId"
        ORDER BY submissions_total DESC, (flf."viewsCount" + flf."viewsVariantB") DESC
      `)

      // 6. UTM Breakdown from FunnelLeadSubmission
      const utmInboxCond = inboxId
        ? sql` AND (fls."contactInboxId" IN (SELECT id FROM "ContactInbox" WHERE "inboxId" = ${inboxId}) OR flf."telegramInboxId" = ${inboxId} OR flf."maxInboxId" = ${inboxId})`
        : sql``
      const utmChannelCond = channelGroup
        ? sql` AND LOWER(COALESCE(fls."claimedChannel", fls."chosenChannel", '')) = ${channelGroup}`
        : sql``

      const utmPromise = db.execute(sql`
        SELECT
          COALESCE(NULLIF(BTRIM(fls."utmSource"), ''), '(прямой / без utm_source)') AS utm_source,
          COALESCE(NULLIF(BTRIM(fls."utmMedium"), ''), '—') AS utm_medium,
          COALESCE(NULLIF(BTRIM(fls."utmCampaign"), ''), '—') AS utm_campaign,
          COUNT(*)::int AS leads,
          COUNT(*) FILTER (WHERE fls."claimedAt" IS NOT NULL)::int AS claimed_in_bot
        FROM "FunnelLeadSubmission" fls
        INNER JOIN "FunnelLeadForm" flf ON flf.id = fls."formId"
        WHERE fls."workspaceId" = ${input.workspaceId}
          AND fls."createdAt" >= ${from}
          AND fls."createdAt" <= ${to}
          ${utmInboxCond}
          ${utmChannelCond}
        GROUP BY 1, 2, 3
        ORDER BY leads DESC
        LIMIT 30
      `)

      // 7. Top Flows (scoped by inboxId / channelGroup / entrySource)
      const flowInboxCond = inboxId
        ? sql` AND ci."inboxId" = ${inboxId}`
        : sql``
      const flowChannelCond = channelGroup
        ? sql` AND (${effectiveChannelSql}) = ${channelGroup}`
        : sql``

      const topFlowsPromise = db.execute(sql`
        SELECT
          f.id::text AS flow_id,
          f.name AS flow_name,
          COUNT(DISTINCT fns."contactId") FILTER (WHERE fns."eventType" IN ('message:sent', 'message:delivered', 'seen'))::int AS delivered_contacts,
          COUNT(DISTINCT fns."contactId") FILTER (WHERE fns."eventType" = 'button:clicked')::int AS clicked_contacts,
          COUNT(DISTINCT fns."contactId") FILTER (WHERE fns."eventType" = 'message:failed')::int AS failed_contacts
        FROM "FlowNodeStat" fns
        INNER JOIN "Flow" f ON f.id = fns."flowId"
        INNER JOIN "ContactInbox" ci ON ci.id = fns."contactInboxId"
        INNER JOIN "Inbox" i ON i.id = ci."inboxId"
        LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
        WHERE fns."workspaceId" = ${input.workspaceId}
          AND COALESCE(fns."occurredAt", fns."createdAt") >= ${from}
          AND COALESCE(fns."occurredAt", fns."createdAt") <= ${to}
          ${flowInboxCond}
          ${flowChannelCond}
          ${msgSourceFilter}
        GROUP BY f.id, f.name
        HAVING COUNT(fns.id) > 0
        ORDER BY delivered_contacts DESC, failed_contacts DESC
        LIMIT 15
      `)

      // 8. RU Payments & CRM Breakdown
      const ruPaymentsFilter =
        inboxId || channelGroup || entrySource
          ? sql` AND rie."contactId" IN (
              SELECT ci."contactId"
              FROM "ContactInbox" ci
              INNER JOIN "Inbox" i ON i.id = ci."inboxId"
              LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
              WHERE i."workspaceId" = ${input.workspaceId}
                ${flowInboxCond}
                ${flowChannelCond}
                ${msgSourceFilter}
            )`
          : sql``

      const ruPaymentsPromise = db.execute(sql`
        SELECT
          rir.id::text AS rule_id,
          rir.name,
          rir.provider,
          rir.kind,
          COUNT(rie.id) FILTER (
            WHERE rie.status = 'processed'
              AND rie."createdAt" >= ${from}
              AND rie."createdAt" <= ${to}
              ${ruPaymentsFilter}
          )::int AS processed_count,
          COUNT(DISTINCT rie."contactId") FILTER (
            WHERE rie.status = 'processed'
              AND rie."contactId" IS NOT NULL
              AND rie."createdAt" >= ${from}
              AND rie."createdAt" <= ${to}
              ${ruPaymentsFilter}
          )::int AS matched_contacts_count,
          COALESCE(
            SUM(
              CASE
                WHEN rie.status = 'processed'
                  AND rie."createdAt" >= ${from}
                  AND rie."createdAt" <= ${to}
                  AND rie.amount ~ '^-?[0-9]+([.][0-9]+)?$'
                  ${ruPaymentsFilter}
                THEN rie.amount::numeric
                ELSE 0
              END
            ),
            0
          )::float8 AS revenue_rub
        FROM "RuIntegrationRule" rir
        LEFT JOIN "RuIntegrationEvent" rie ON rie."ruleId" = rir.id
        WHERE rir."workspaceId" = ${input.workspaceId}
        GROUP BY rir.id, rir.name, rir.provider, rir.kind
        ORDER BY revenue_rub DESC, processed_count DESC
      `)

      const [
        cubeRes,
        messagesRollupRes,
        newContactSeriesRes,
        messageSeriesRes,
        miniLandingsRes,
        utmRes,
        topFlowsRes,
        ruPaymentsRes,
      ] = await Promise.all([
        cubePromise,
        messagesRollupPromise,
        newContactSeriesPromise,
        messageSeriesPromise,
        miniLandingsPromise,
        utmPromise,
        topFlowsPromise,
        ruPaymentsPromise,
      ])

      const cubeRows = cubeRes.rows as CubeCellRow[]
      const msgRollupRows = messagesRollupRes.rows as MessageRollupRow[]
      const msgByInbox = new Map<string, MessageRollupRow>()
      for (const r of msgRollupRows) {
        msgByInbox.set(r.inbox_id, r)
      }

      // Build unfiltered options first
      const botMetaMap = new Map<
        string,
        {
          inboxId: string
          name: string
          rawChannel: string
          effectiveChannel: string
          totalContacts: number
        }
      >()
      const channelOptionMap = new Map<
        string,
        { bots: Set<string>; totalContacts: number }
      >()
      const sourceOptionMap = new Map<
        string,
        {
          sourceKey: string
          label: string
          kind: EntrySourceKind
          rawTrigger: string | null
          totalContacts: number
        }
      >()

      let workspaceTotalContacts = 0
      for (const row of cubeRows) {
        const count = Number(row.total_contacts ?? 0)
        workspaceTotalContacts += count

        const existingBot = botMetaMap.get(row.inbox_id)
        if (existingBot) {
          existingBot.totalContacts += count
        } else {
          botMetaMap.set(row.inbox_id, {
            inboxId: row.inbox_id,
            name: row.inbox_name,
            rawChannel: row.raw_channel,
            effectiveChannel: row.effective_channel,
            totalContacts: count,
          })
        }

        const chEntry = channelOptionMap.get(row.effective_channel) ?? {
          bots: new Set<string>(),
          totalContacts: 0,
        }
        chEntry.bots.add(row.inbox_id)
        chEntry.totalContacts += count
        channelOptionMap.set(row.effective_channel, chEntry)

        if (row.source_key && row.source_kind && row.source_label) {
          const srcEntry = sourceOptionMap.get(row.source_key)
          if (srcEntry) {
            srcEntry.totalContacts += count
          } else {
            sourceOptionMap.set(row.source_key, {
              sourceKey: row.source_key,
              label: row.source_label,
              kind: row.source_kind,
              rawTrigger: row.raw_trigger,
              totalContacts: count,
            })
          }
        }
      }

      const botOptions = Array.from(botMetaMap.values()).sort(
        (a, b) =>
          b.totalContacts - a.totalContacts ||
          a.name.localeCompare(b.name, "ru"),
      )
      const channelOptions = Array.from(channelOptionMap.entries())
        .map(([ch, val]) => ({
          channel: ch,
          label: formatEffectiveChannelLabel(ch),
          botsCount: val.bots.size,
          totalContacts: val.totalContacts,
        }))
        .sort((a, b) => b.totalContacts - a.totalContacts)
      const sourceOptions = Array.from(sourceOptionMap.values()).sort(
        (a, b) => b.totalContacts - a.totalContacts,
      )

      // Helper: check if a cube cell matches active filters
      const matchesCell = (
        row: CubeCellRow,
        opts?: {
          ignoreInbox?: boolean
          ignoreChannel?: boolean
          ignoreSource?: boolean
        },
      ) => {
        if (!opts?.ignoreInbox && inboxId && row.inbox_id !== inboxId) {
          return false
        }
        if (
          !opts?.ignoreChannel &&
          channelGroup &&
          row.effective_channel !== channelGroup
        ) {
          return false
        }
        if (
          !opts?.ignoreSource &&
          entrySource &&
          row.source_key !== entrySource
        ) {
          return false
        }
        return true
      }

      // Compute byBot (honoring channelGroup + entrySource so user can compare bots in a channel or source, while still keeping all bots if only inboxId is selected? Even better: show bots matching channelGroup, and highlight selected inboxId in UI, OR filter summary strictly!)
      const botAggMap = new Map<
        string,
        {
          inboxId: string
          name: string
          rawChannel: string
          effectiveChannel: string
          totalContacts: number
          newContacts: number
          activeContacts: number
          blockedContacts: number
          sourceCounts: Map<string, { label: string; count: number }>
        }
      >()

      for (const bot of botOptions) {
        if (channelGroup && bot.effectiveChannel !== channelGroup) {
          continue
        }
        botAggMap.set(bot.inboxId, {
          inboxId: bot.inboxId,
          name: bot.name,
          rawChannel: bot.rawChannel,
          effectiveChannel: bot.effectiveChannel,
          totalContacts: 0,
          newContacts: 0,
          activeContacts: 0,
          blockedContacts: 0,
          sourceCounts: new Map(),
        })
      }

      for (const row of cubeRows) {
        if (!matchesCell(row, { ignoreInbox: true })) {
          continue
        }
        const agg = botAggMap.get(row.inbox_id)
        if (!agg) {
          continue
        }
        const total = Number(row.total_contacts ?? 0)
        agg.totalContacts += total
        agg.newContacts += Number(row.new_contacts ?? 0)
        agg.activeContacts += Number(row.active_contacts ?? 0)
        agg.blockedContacts += Number(row.blocked_total ?? 0)
        if (row.source_key && row.source_label && total > 0) {
          const prev = agg.sourceCounts.get(row.source_key)
          agg.sourceCounts.set(row.source_key, {
            label: row.source_label,
            count: (prev?.count ?? 0) + total,
          })
        }
      }

      const totalAcrossVisibleBots = Array.from(botAggMap.values()).reduce(
        (acc, b) => acc + b.totalContacts,
        0,
      )

      const byBot = Array.from(botAggMap.values())
        .map((b) => {
          const msg = msgByInbox.get(b.inboxId)
          let topSourceLabel: string | null = null
          let topSourceCount = 0
          for (const s of b.sourceCounts.values()) {
            if (s.count > topSourceCount) {
              topSourceCount = s.count
              topSourceLabel = s.label
            }
          }
          return {
            inboxId: b.inboxId,
            name: b.name,
            rawChannel: b.rawChannel,
            effectiveChannel: b.effectiveChannel,
            totalContacts: b.totalContacts,
            sharePercent:
              totalAcrossVisibleBots > 0
                ? round1((b.totalContacts / totalAcrossVisibleBots) * 100)
                : 0,
            newContacts: b.newContacts,
            activeContacts: b.activeContacts,
            blockedContacts: b.blockedContacts,
            incomingMessagesInRange: Number(msg?.incoming_in_range ?? 0),
            botMessagesInRange: Number(msg?.bot_in_range ?? 0),
            incomingMessagesTotal: Number(msg?.incoming_total ?? 0),
            botMessagesTotal: Number(msg?.bot_total ?? 0),
            topSourceLabel,
          }
        })
        .sort(
          (a, b) =>
            b.totalContacts - a.totalContacts ||
            a.name.localeCompare(b.name, "ru"),
        )

      // Compute byChannel (honoring entrySource, showing all channels so user can compare Telegram vs MAX!)
      const channelAggMap = new Map<
        string,
        {
          channel: string
          bots: Set<string>
          totalContacts: number
          newContacts: number
          activeContacts: number
          blockedContacts: number
          incomingMessagesInRange: number
          botMessagesInRange: number
          incomingMessagesTotal: number
          botMessagesTotal: number
        }
      >()

      for (const row of cubeRows) {
        if (!matchesCell(row, { ignoreInbox: !inboxId, ignoreChannel: true })) {
          continue
        }
        const entry = channelAggMap.get(row.effective_channel) ?? {
          channel: row.effective_channel,
          bots: new Set<string>(),
          totalContacts: 0,
          newContacts: 0,
          activeContacts: 0,
          blockedContacts: 0,
          incomingMessagesInRange: 0,
          botMessagesInRange: 0,
          incomingMessagesTotal: 0,
          botMessagesTotal: 0,
        }
        entry.bots.add(row.inbox_id)
        entry.totalContacts += Number(row.total_contacts ?? 0)
        entry.newContacts += Number(row.new_contacts ?? 0)
        entry.activeContacts += Number(row.active_contacts ?? 0)
        entry.blockedContacts += Number(row.blocked_total ?? 0)
        channelAggMap.set(row.effective_channel, entry)
      }

      for (const bot of botOptions) {
        if (inboxId && bot.inboxId !== inboxId) {
          continue
        }
        const ch = channelAggMap.get(bot.effectiveChannel)
        const msg = msgByInbox.get(bot.inboxId)
        if (ch && msg) {
          ch.incomingMessagesInRange += Number(msg.incoming_in_range ?? 0)
          ch.botMessagesInRange += Number(msg.bot_in_range ?? 0)
          ch.incomingMessagesTotal += Number(msg.incoming_total ?? 0)
          ch.botMessagesTotal += Number(msg.bot_total ?? 0)
        }
      }

      const totalAcrossChannels = Array.from(channelAggMap.values()).reduce(
        (acc, c) => acc + c.totalContacts,
        0,
      )

      const byChannel = Array.from(channelAggMap.values())
        .map((c) => ({
          channel: c.channel,
          label: formatEffectiveChannelLabel(c.channel),
          botsCount: c.bots.size,
          totalContacts: c.totalContacts,
          sharePercent:
            totalAcrossChannels > 0
              ? round1((c.totalContacts / totalAcrossChannels) * 100)
              : 0,
          newContacts: c.newContacts,
          activeContacts: c.activeContacts,
          blockedContacts: c.blockedContacts,
          incomingMessagesInRange: c.incomingMessagesInRange,
          botMessagesInRange: c.botMessagesInRange,
          incomingMessagesTotal: c.incomingMessagesTotal,
          botMessagesTotal: c.botMessagesTotal,
        }))
        .sort((a, b) => b.totalContacts - a.totalContacts)

      // Compute bySource (honoring inboxId and channelGroup so clicking a bot shows its exact sources!)
      const sourceAggMap = new Map<
        string,
        {
          sourceKey: string
          label: string
          kind: EntrySourceKind
          rawTrigger: string | null
          flowName: string | null
          channels: Set<string>
          botNames: Set<string>
          totalContacts: number
          newContacts: number
          activeContacts: number
          deliveredFlowContacts: number
        }
      >()

      for (const row of cubeRows) {
        if (!(row.source_key && row.source_kind && row.source_label)) {
          continue
        }
        if (!matchesCell(row, { ignoreSource: true })) {
          continue
        }
        const total = Number(row.total_contacts ?? 0)
        if (total === 0) {
          continue
        }

        const existing = sourceAggMap.get(row.source_key) ?? {
          sourceKey: row.source_key,
          label: row.source_label,
          kind: row.source_kind,
          rawTrigger: row.raw_trigger,
          flowName: row.flow_name,
          channels: new Set<string>(),
          botNames: new Set<string>(),
          totalContacts: 0,
          newContacts: 0,
          activeContacts: 0,
          deliveredFlowContacts: 0,
        }
        existing.channels.add(row.effective_channel)
        existing.botNames.add(row.inbox_name)
        if (!existing.flowName && row.flow_name) {
          existing.flowName = row.flow_name
        }
        existing.totalContacts += total
        existing.newContacts += Number(row.new_contacts ?? 0)
        existing.activeContacts += Number(row.active_contacts ?? 0)
        existing.deliveredFlowContacts += Number(
          row.delivered_flow_contacts ?? 0,
        )
        sourceAggMap.set(row.source_key, existing)
      }

      const totalAcrossSources = Array.from(sourceAggMap.values()).reduce(
        (acc, s) => acc + s.totalContacts,
        0,
      )

      const bySource = Array.from(sourceAggMap.values())
        .map((s) => ({
          sourceKey: s.sourceKey,
          label: s.label,
          kind: s.kind,
          rawTrigger: s.rawTrigger,
          flowName: s.flowName,
          channels: Array.from(s.channels),
          botNames: Array.from(s.botNames),
          totalContacts: s.totalContacts,
          sharePercent:
            totalAcrossSources > 0
              ? round1((s.totalContacts / totalAcrossSources) * 100)
              : 0,
          newContacts: s.newContacts,
          activeContacts: s.activeContacts,
          deliveredFlowContacts: s.deliveredFlowContacts,
        }))
        .sort((a, b) => b.totalContacts - a.totalContacts)

      // Strict summary for active slice (inboxId + channelGroup + entrySource)
      let sliceTotalContacts = 0
      let sliceNewContacts = 0
      let sliceActiveContacts = 0
      let sliceBlockedTotal = 0
      let sliceBlockedInRange = 0

      for (const row of cubeRows) {
        if (!matchesCell(row)) {
          continue
        }
        sliceTotalContacts += Number(row.total_contacts ?? 0)
        sliceNewContacts += Number(row.new_contacts ?? 0)
        sliceActiveContacts += Number(row.active_contacts ?? 0)
        sliceBlockedTotal += Number(row.blocked_total ?? 0)
        sliceBlockedInRange += Number(row.blocked_in_range ?? 0)
      }

      let sliceIncomingInRange = 0
      let sliceBotInRange = 0
      let sliceIncomingTotal = 0
      let sliceBotTotal = 0
      for (const bot of botOptions) {
        if (inboxId && bot.inboxId !== inboxId) {
          continue
        }
        if (channelGroup && bot.effectiveChannel !== channelGroup) {
          continue
        }
        const msg = msgByInbox.get(bot.inboxId)
        if (!msg) {
          continue
        }
        sliceIncomingInRange += Number(msg.incoming_in_range ?? 0)
        sliceBotInRange += Number(msg.bot_in_range ?? 0)
        sliceIncomingTotal += Number(msg.incoming_total ?? 0)
        sliceBotTotal += Number(msg.bot_total ?? 0)
      }

      // Mini-landings & RU payments mapping
      const miniLandings = (
        miniLandingsRes.rows as {
          form_id: string
          name: string
          slug: string
          kind: string
          views_a: number
          views_b: number
          tg_inbox_id: string | null
          max_inbox_id: string | null
          submissions_total: number
          submissions_in_range: number
          claimed_tg: number
          claimed_max: number
          claimed_total: number
        }[]
      )
        .filter((f) => {
          if (
            inboxId &&
            f.tg_inbox_id !== inboxId &&
            f.max_inbox_id !== inboxId
          ) {
            return false
          }
          if (entrySource && `form:${f.form_id}` !== entrySource) {
            return false
          }
          return true
        })
        .map((f) => {
          const viewsA = Number(f.views_a ?? 0)
          const viewsB = Number(f.views_b ?? 0)
          const totalViews = viewsA + viewsB
          const subsTotal = Number(f.submissions_total ?? 0)
          const claimedTotal = Number(f.claimed_total ?? 0)
          return {
            formId: f.form_id,
            name: f.name,
            slug: f.slug,
            kind: f.kind,
            viewsVariantA: viewsA,
            viewsVariantB: viewsB,
            totalViews,
            submissionsTotal: subsTotal,
            submissionsInRange: Number(f.submissions_in_range ?? 0),
            claimedTelegram: Number(f.claimed_tg ?? 0),
            claimedMax: Number(f.claimed_max ?? 0),
            claimedTotal,
            leadCrPercent:
              totalViews > 0 ? round1((subsTotal / totalViews) * 100) : 0,
            botClaimCrPercent:
              subsTotal > 0 ? round1((claimedTotal / subsTotal) * 100) : 0,
          }
        })

      const leadSubmissionsInRange = miniLandings.reduce(
        (acc, f) => acc + f.submissionsInRange,
        0,
      )
      const claimedLeadsInRange = miniLandings.reduce(
        (acc, f) => acc + f.claimedTotal,
        0,
      )

      const utmBreakdown = (
        utmRes.rows as {
          utm_source: string
          utm_medium: string
          utm_campaign: string
          leads: number
          claimed_in_bot: number
        }[]
      ).map((u) => {
        const leads = Number(u.leads ?? 0)
        const claimed = Number(u.claimed_in_bot ?? 0)
        return {
          utmSource: u.utm_source,
          utmMedium: u.utm_medium,
          utmCampaign: u.utm_campaign,
          leads,
          claimedInBot: claimed,
          conversionPercent: leads > 0 ? round1((claimed / leads) * 100) : 0,
        }
      })

      const topFlows = (
        topFlowsRes.rows as {
          flow_id: string
          flow_name: string
          delivered_contacts: number
          clicked_contacts: number
          failed_contacts: number
        }[]
      ).map((f) => ({
        flowId: f.flow_id,
        flowName: f.flow_name,
        deliveredContacts: Number(f.delivered_contacts ?? 0),
        clickedContacts: Number(f.clicked_contacts ?? 0),
        failedContacts: Number(f.failed_contacts ?? 0),
      }))

      const ruPayments = (
        ruPaymentsRes.rows as {
          rule_id: string
          name: string
          provider: string
          kind: string
          processed_count: number
          matched_contacts_count: number
          revenue_rub: number
        }[]
      ).map((r) => ({
        ruleId: r.rule_id,
        name: r.name,
        provider: r.provider,
        kind: r.kind,
        processedCount: Number(r.processed_count ?? 0),
        matchedContactsCount: Number(r.matched_contacts_count ?? 0),
        revenueRub: Math.round(Number(r.revenue_rub ?? 0) * 100) / 100,
      }))

      const paidOrdersInRange = ruPayments.reduce(
        (acc, r) => acc + r.processedCount,
        0,
      )
      const paidRevenueRubInRange =
        Math.round(ruPayments.reduce((acc, r) => acc + r.revenueRub, 0) * 100) /
        100

      // Build Stacked Timeseries
      const rawContactSeries = (
        newContactSeriesRes.rows as NewContactSeriesRow[]
      ).filter((r) => {
        if (inboxId && r.inbox_id !== inboxId) {
          return false
        }
        if (channelGroup && r.effective_channel !== channelGroup) {
          return false
        }
        if (entrySource && r.source_key !== entrySource) {
          return false
        }
        return true
      })

      const allowedInboxIds = new Set(
        botOptions
          .filter((b) => {
            if (inboxId && b.inboxId !== inboxId) {
              return false
            }
            if (channelGroup && b.effectiveChannel !== channelGroup) {
              return false
            }
            return true
          })
          .map((b) => b.inboxId),
      )

      const rawMsgSeries = (messageSeriesRes.rows as MessageSeriesRow[]).filter(
        (r) => allowedInboxIds.has(r.inbox_id),
      )

      let earliestActivity: Date | null = null
      for (const r of rawContactSeries) {
        const d = r.bucket instanceof Date ? r.bucket : new Date(r.bucket)
        if (!earliestActivity || d < earliestActivity) {
          earliestActivity = d
        }
      }
      for (const r of rawMsgSeries) {
        const d = r.bucket instanceof Date ? r.bucket : new Date(r.bucket)
        if (!earliestActivity || d < earliestActivity) {
          earliestActivity = d
        }
      }

      const bucketKeys = buildBucketKeys(
        from,
        to,
        granularity,
        earliestActivity,
      )

      const visibleBots = botOptions.filter((b) =>
        allowedInboxIds.has(b.inboxId),
      )
      const visibleChannels = channelOptions.filter(
        (c) => !channelGroup || c.channel === channelGroup,
      )
      const topSources = bySource.slice(0, 5)
      const topSourceKeys = new Set(topSources.map((s) => s.sourceKey))
      const sourceLabelByKey = new Map(
        sourceOptions.map((s) => [s.sourceKey, s.label]),
      )

      const contactByBucketAndBot = new Map<string, Map<string, number>>()
      const contactByBucketAndChannel = new Map<string, Map<string, number>>()
      const contactByBucketAndSource = new Map<string, Map<string, number>>()

      for (const r of rawContactSeries) {
        const bKey = normalizeBucketKey(r.bucket, granularity)
        const count = Number(r.count ?? 0)

        const botMap = contactByBucketAndBot.get(bKey) ?? new Map()
        botMap.set(r.inbox_id, (botMap.get(r.inbox_id) ?? 0) + count)
        contactByBucketAndBot.set(bKey, botMap)

        const chMap = contactByBucketAndChannel.get(bKey) ?? new Map()
        chMap.set(
          r.effective_channel,
          (chMap.get(r.effective_channel) ?? 0) + count,
        )
        contactByBucketAndChannel.set(bKey, chMap)

        const sKey = topSourceKeys.has(r.source_key)
          ? r.source_key
          : "__other__"
        const srcMap = contactByBucketAndSource.get(bKey) ?? new Map()
        srcMap.set(sKey, (srcMap.get(sKey) ?? 0) + count)
        contactByBucketAndSource.set(bKey, srcMap)
      }

      const msgByBucketAndBot = new Map<string, Map<string, number>>()
      for (const r of rawMsgSeries) {
        const bKey = normalizeBucketKey(r.bucket, granularity)
        const botMap = msgByBucketAndBot.get(bKey) ?? new Map()
        botMap.set(
          r.inbox_id,
          (botMap.get(r.inbox_id) ?? 0) + Number(r.count ?? 0),
        )
        msgByBucketAndBot.set(bKey, botMap)
      }

      const hasOtherSources = bySource.length > 5

      const newContactsByBot: StackedSeriesPoint[] = bucketKeys.map((bKey) => {
        const map = contactByBucketAndBot.get(bKey)
        return {
          bucket: bKey,
          values: visibleBots.map((b) => ({
            key: b.inboxId,
            label: b.name,
            value: map?.get(b.inboxId) ?? 0,
          })),
        }
      })

      const newContactsByChannel: StackedSeriesPoint[] = bucketKeys.map(
        (bKey) => {
          const map = contactByBucketAndChannel.get(bKey)
          return {
            bucket: bKey,
            values: visibleChannels.map((c) => ({
              key: c.channel,
              label: c.label,
              value: map?.get(c.channel) ?? 0,
            })),
          }
        },
      )

      const newContactsBySource: StackedSeriesPoint[] = bucketKeys.map(
        (bKey) => {
          const map = contactByBucketAndSource.get(bKey)
          const vals = topSources.map((s) => ({
            key: s.sourceKey,
            label: sourceLabelByKey.get(s.sourceKey) ?? s.label,
            value: map?.get(s.sourceKey) ?? 0,
          }))
          if (hasOtherSources) {
            vals.push({
              key: "__other__",
              label: "Прочие источники",
              value: map?.get("__other__") ?? 0,
            })
          }
          return {
            bucket: bKey,
            values: vals,
          }
        },
      )

      const messagesByBot: StackedSeriesPoint[] = bucketKeys.map((bKey) => {
        const map = msgByBucketAndBot.get(bKey)
        return {
          bucket: bKey,
          values: visibleBots.map((b) => ({
            key: b.inboxId,
            label: b.name,
            value: map?.get(b.inboxId) ?? 0,
          })),
        }
      })

      return {
        granularity,
        options: {
          channels: channelOptions,
          bots: botOptions,
          sources: sourceOptions,
        },
        summary: {
          workspaceTotalContacts,
          totalContacts: sliceTotalContacts,
          newContacts: sliceNewContacts,
          activeContacts: sliceActiveContacts,
          blockedContactsTotal: sliceBlockedTotal,
          blockedContactsInRange: sliceBlockedInRange,
          incomingMessagesInRange: sliceIncomingInRange,
          botMessagesInRange: sliceBotInRange,
          incomingMessagesTotal: sliceIncomingTotal,
          botMessagesTotal: sliceBotTotal,
          leadSubmissionsInRange,
          claimedLeadsInRange,
          paidOrdersInRange,
          paidRevenueRubInRange,
        },
        byChannel,
        byBot,
        bySource,
        timeseries: {
          newContactsByBot,
          newContactsByChannel,
          newContactsBySource,
          messagesByBot,
        },
        miniLandings,
        utmBreakdown,
        topFlows,
        ruPayments,
      }
    },
    { ttl: 45 },
  )
}
