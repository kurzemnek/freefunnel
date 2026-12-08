import { type SQL, sql } from "@chatbotx.io/database/client"

export type AnalyticsScopeFilterInput = {
  workspaceId: string
  inboxId?: string
  channelGroup?: string
  entrySource?: string
}

export function hasAnalyticsScopeFilter(
  input: Pick<
    AnalyticsScopeFilterInput,
    "inboxId" | "channelGroup" | "entrySource"
  >,
): boolean {
  return Boolean(input.inboxId || input.channelGroup || input.entrySource)
}

/**
 * Resolves the real user-facing messenger/channel for an Inbox row `i`
 * joined with optional IntegrationApi row `ia` (`LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id`).
 */
export function buildEffectiveChannelSql(): SQL {
  return sql`CASE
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
}

/**
 * Builds a subquery returning all `Contact.id` rows in `workspaceId` that
 * match the requested `inboxId`, `channelGroup`, and/or `entrySource` slice.
 * Returns `null` when no scope filter is active.
 */
export function buildScopedContactIdsSubquery(
  input: AnalyticsScopeFilterInput,
): SQL | null {
  if (!hasAnalyticsScopeFilter(input)) {
    return null
  }

  const { workspaceId, inboxId, channelGroup, entrySource } = input
  const effectiveChannel = buildEffectiveChannelSql()

  const inboxCond = inboxId ? sql` AND ci."inboxId" = ${inboxId}` : sql``
  const channelCond = channelGroup
    ? sql` AND (${effectiveChannel}) = ${channelGroup.toLowerCase()}`
    : sql``

  if (!entrySource) {
    return sql`
      SELECT DISTINCT ci."contactId"
      FROM "ContactInbox" ci
      INNER JOIN "Inbox" i ON i.id = ci."inboxId"
      LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
      WHERE i."workspaceId" = ${workspaceId}
        ${inboxCond}
        ${channelCond}
    `
  }

  return sql`
    SELECT DISTINCT scoped_ci."contactId"
    FROM (
      WITH first_msg AS (
        SELECT DISTINCT ON (m."contactInboxId")
          m."contactInboxId",
          m.text
        FROM "Message" m
        WHERE m."workspaceId" = ${workspaceId}
          AND m."senderType" = 'contact'
        ORDER BY m."contactInboxId", m."createdAt" ASC
      ),
      first_form AS (
        SELECT DISTINCT ON (COALESCE(fls."contactInboxId", ci_fb.id))
          COALESCE(fls."contactInboxId", ci_fb.id) AS "contactInboxId",
          fls."formId"
        FROM "FunnelLeadSubmission" fls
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
          rls."linkId"
        FROM "RefLinkStat" rls
        WHERE rls."workspaceId" = ${workspaceId}
        ORDER BY rls."contactInboxId", rls."occurredAt" ASC
      ),
      first_magic AS (
        SELECT DISTINCT ON (mls."contactInboxId")
          mls."contactInboxId",
          mls."linkId"
        FROM "MagicLinkStat" mls
        WHERE mls."workspaceId" = ${workspaceId}
        ORDER BY mls."contactInboxId", mls."occurredAt" ASC
      )
      SELECT
        ci."contactId",
        CASE
          WHEN ff."formId" IS NOT NULL THEN 'form:' || ff."formId"::text
          WHEN fr."linkId" IS NOT NULL THEN 'reflink:' || fr."linkId"::text
          WHEN fmg."linkId" IS NOT NULL THEN 'magic:' || fmg."linkId"::text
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
        END AS source_key
      FROM "ContactInbox" ci
      INNER JOIN "Inbox" i ON i.id = ci."inboxId"
      INNER JOIN "Contact" c ON c.id = ci."contactId"
      LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
      LEFT JOIN first_form ff ON ff."contactInboxId" = ci.id
      LEFT JOIN first_reflink fr ON fr."contactInboxId" = ci.id
      LEFT JOIN first_magic fmg ON fmg."contactInboxId" = ci.id
      LEFT JOIN first_msg fm ON fm."contactInboxId" = ci.id
      WHERE i."workspaceId" = ${workspaceId}
        ${inboxCond}
        ${channelCond}
    ) scoped_ci
    WHERE scoped_ci.source_key = ${entrySource}
  `
}

export function buildScopedAnalyticsContactEventIdsSubquery(
  input: AnalyticsScopeFilterInput,
): SQL | null {
  if (!hasAnalyticsScopeFilter(input)) {
    return null
  }

  const { workspaceId, inboxId, channelGroup, entrySource } = input
  const effectiveChannel = buildEffectiveChannelSql()

  const inboxCond = inboxId ? sql` AND ci."inboxId" = ${inboxId}` : sql``
  const channelCond = channelGroup
    ? sql` AND (${effectiveChannel}) = ${channelGroup.toLowerCase()}`
    : sql``

  if (!entrySource) {
    return sql`
      SELECT ci."contactId" AS id
      FROM "ContactInbox" ci
      INNER JOIN "Inbox" i ON i.id = ci."inboxId"
      LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
      WHERE i."workspaceId" = ${workspaceId}
        ${inboxCond}
        ${channelCond}
      UNION
      SELECT ci.id AS id
      FROM "ContactInbox" ci
      INNER JOIN "Inbox" i ON i.id = ci."inboxId"
      LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
      WHERE i."workspaceId" = ${workspaceId}
        ${inboxCond}
        ${channelCond}
    `
  }

  return sql`
    WITH first_msg AS (
      SELECT DISTINCT ON (m."contactInboxId")
        m."contactInboxId",
        m.text
      FROM "Message" m
      WHERE m."workspaceId" = ${workspaceId}
        AND m."senderType" = 'contact'
      ORDER BY m."contactInboxId", m."createdAt" ASC
    ),
    first_form AS (
      SELECT DISTINCT ON (COALESCE(fls."contactInboxId", ci_fb.id))
        COALESCE(fls."contactInboxId", ci_fb.id) AS "contactInboxId",
        fls."formId"
      FROM "FunnelLeadSubmission" fls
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
        rls."linkId"
      FROM "RefLinkStat" rls
      WHERE rls."workspaceId" = ${workspaceId}
      ORDER BY rls."contactInboxId", rls."occurredAt" ASC
    ),
    first_magic AS (
      SELECT DISTINCT ON (mls."contactInboxId")
        mls."contactInboxId",
        mls."linkId"
      FROM "MagicLinkStat" mls
      WHERE mls."workspaceId" = ${workspaceId}
      ORDER BY mls."contactInboxId", mls."occurredAt" ASC
    ),
    matched_ci AS (
      SELECT
        ci.id AS ci_id,
        ci."contactId" AS contact_id
      FROM "ContactInbox" ci
      INNER JOIN "Inbox" i ON i.id = ci."inboxId"
      INNER JOIN "Contact" c ON c.id = ci."contactId"
      LEFT JOIN "IntegrationApi" ia ON ia."inboxId" = i.id
      LEFT JOIN first_form ff ON ff."contactInboxId" = ci.id
      LEFT JOIN first_reflink fr ON fr."contactInboxId" = ci.id
      LEFT JOIN first_magic fmg ON fmg."contactInboxId" = ci.id
      LEFT JOIN first_msg fm ON fm."contactInboxId" = ci.id
      WHERE i."workspaceId" = ${workspaceId}
        ${inboxCond}
        ${channelCond}
        AND (
          CASE
            WHEN ff."formId" IS NOT NULL THEN 'form:' || ff."formId"::text
            WHEN fr."linkId" IS NOT NULL THEN 'reflink:' || fr."linkId"::text
            WHEN fmg."linkId" IS NOT NULL THEN 'magic:' || fmg."linkId"::text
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
          END
        ) = ${entrySource}
    )
    SELECT contact_id AS id FROM matched_ci
    UNION
    SELECT ci_id AS id FROM matched_ci
  `
}

export function buildAnalyticsContactEventFilterClause(
  input: AnalyticsScopeFilterInput,
  columnExpr: SQL = sql`"contactId"`,
): SQL {
  const subquery = buildScopedAnalyticsContactEventIdsSubquery(input)
  if (!subquery) {
    return sql``
  }
  return sql` AND ${columnExpr} IN (${subquery})`
}

export function buildContactIdFilterClause(
  input: AnalyticsScopeFilterInput,
  columnExpr: SQL = sql`"contactId"`,
): SQL {
  const subquery = buildScopedContactIdsSubquery(input)
  if (!subquery) {
    return sql``
  }
  return sql` AND ${columnExpr} IN (${subquery})`
}

export function buildConversationIdFilterClause(
  input: AnalyticsScopeFilterInput,
  columnExpr: SQL = sql`"conversationId"`,
): SQL {
  const contactSubquery = buildScopedContactIdsSubquery(input)
  if (!contactSubquery) {
    return sql``
  }
  return sql` AND ${columnExpr} IN (
    SELECT conv.id
    FROM "Conversation" conv
    WHERE conv."workspaceId" = ${input.workspaceId}
      AND conv."contactId" IN (${contactSubquery})
  )`
}
