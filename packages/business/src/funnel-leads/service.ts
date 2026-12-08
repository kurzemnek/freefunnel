import {
  and,
  db,
  desc,
  describeDatabaseError,
  eq,
  findOrFail,
  ilike,
  inArray,
  isNull,
  isUniqueViolationError,
  notInArray,
  or,
  sql,
} from "@chatbotx.io/database/client"
import {
  contactInboxModel,
  contactModel,
  contactNoteModel,
  contactOnSmartDelayModel,
  contactsOnSequenceModel,
  contactsToTagsModel,
  contactToTagChannelModel,
  conversationModel,
  flowModel,
  funnelLeadFormModel,
  funnelLeadSubmissionModel,
  inboxModel,
  tagModel,
  webinarEnrollmentModel,
  webinarEventModel,
} from "@chatbotx.io/database/schema"
import type {
  ContactInboxModel,
  ContactModel,
  FunnelLeadFormModel,
  FunnelLeadSubmissionModel,
} from "@chatbotx.io/database/types"
import { encryptedDataSchema, encryptUtils } from "@chatbotx.io/encryption"
import { createId } from "@chatbotx.io/utils"
import { BaseService } from "../base.service"
import { contactService } from "../contact"
import { conversationService } from "../conversation/service"
import { ChatbotXException } from "../errors"
import { logger } from "../logger"
import { createOutgoing } from "../message/create-outgoing"
import { webinarCalendarService } from "../webinar-calendar/service"
import { uploadMetrikaOfflineConversion } from "./metrika-client"
import {
  type MiniLandingConfig,
  resolveMiniLandingVariantConfig,
  sanitizeMiniLandingCss,
} from "./mini-landing-config"
import {
  type CreateFunnelLeadFormRequest,
  DEFAULT_MINI_LANDING_CONFIG,
  type FunnelLeadFormKind,
  miniLandingConfigSchema,
  type PublicMiniLandingDto,
  type SubmitPublicLeadRequest,
  type UpdateFunnelLeadFormRequest,
} from "./schema"
import { appendLeadRowToGoogleSheets } from "./sheets-sync"

export const FUNNEL_LEAD_START_PREFIX = "fflead_"
export const WEBINAR_DIRECT_START_PREFIX = "webinar_"
const LEADING_AT_RE = /^@/
const TRAILING_SLASH_RE = /\/+$/

const CLAIM_ALPHABET = "abcdefghijkmnopqrstuvwxyz23456789"
const ILIKE_SPECIAL_RE = /[%_\\]/g
const CUSTOM_CODE_FORBIDDEN_MESSAGE =
  "Вставка произвольного HTML и скриптов доступна только владельцу или администратору воркспейса"

function pickRandomAbVariant(trafficSplitPercentB: number): "a" | "b" {
  const clamped = Math.min(90, Math.max(10, trafficSplitPercentB))
  const randomSample = crypto.getRandomValues(new Uint32Array(1))[0] ?? 0
  return randomSample / 4_294_967_296 < clamped / 100 ? "b" : "a"
}

function sanitizeConfigCss(config: MiniLandingConfig): MiniLandingConfig {
  return {
    ...config,
    customCss: sanitizeMiniLandingCss(config.customCss || ""),
  }
}

function parseExistingMiniLandingConfig(raw: unknown): MiniLandingConfig {
  const parsed = miniLandingConfigSchema.safeParse(raw ?? {})
  return parsed.success ? parsed.data : DEFAULT_MINI_LANDING_CONFIG
}

function assertCreateCustomCodePermission(
  config: MiniLandingConfig | null,
  canEditCustomCode: boolean,
): void {
  if (canEditCustomCode || !config) {
    return
  }
  const variantB = config.abTest?.variantB
  if (
    config.renderMode === "custom_html" ||
    config.customHeadHtml.trim().length > 0 ||
    config.customBodyHtml.trim().length > 0 ||
    config.customHtml.trim().length > 0 ||
    variantB?.renderMode === "custom_html" ||
    variantB?.customHtml?.trim()
  ) {
    throw new ChatbotXException(CUSTOM_CODE_FORBIDDEN_MESSAGE, "forbidden", 403)
  }
}

function assertUpdateCustomCodePermission(
  prevConfig: MiniLandingConfig,
  nextConfig: MiniLandingConfig | null,
  canEditCustomCode: boolean,
): void {
  if (canEditCustomCode || !nextConfig) {
    return
  }
  const prevVariantB = prevConfig.abTest?.variantB
  const nextVariantB = nextConfig.abTest?.variantB
  if (
    nextConfig.renderMode !== prevConfig.renderMode ||
    nextConfig.customHeadHtml !== prevConfig.customHeadHtml ||
    nextConfig.customBodyHtml !== prevConfig.customBodyHtml ||
    nextConfig.customHtml !== prevConfig.customHtml ||
    (nextVariantB?.renderMode ?? undefined) !==
      (prevVariantB?.renderMode ?? undefined) ||
    (nextVariantB?.customHtml ?? "") !== (prevVariantB?.customHtml ?? "")
  ) {
    throw new ChatbotXException(CUSTOM_CODE_FORBIDDEN_MESSAGE, "forbidden", 403)
  }
}

function generateClaimCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(14))
  let out = ""
  for (const b of bytes) {
    out += CLAIM_ALPHABET[b % CLAIM_ALPHABET.length]
  }
  return out
}

function rethrowSlugConflict(error: unknown): never {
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

function stripEncryptedSecrets(form: FunnelLeadFormModel) {
  const {
    metrikaOauthTokenEncrypted,
    googleServiceAccountEncrypted,
    ...publicFields
  } = form
  return {
    ...publicFields,
    hasMetrikaToken: Boolean(metrikaOauthTokenEncrypted),
    hasGoogleCredentials: Boolean(googleServiceAccountEncrypted),
  }
}

async function encryptOptionalSecret(
  raw: string | null | undefined,
): Promise<string | null> {
  const trimmed = raw?.trim()
  if (!trimmed) {
    return null
  }
  const encrypted = await encryptUtils.encryptText(trimmed)
  return JSON.stringify(encrypted)
}

async function decryptOptionalSecret(
  blob: string | null | undefined,
): Promise<string | null> {
  if (!blob) {
    return null
  }
  const parsed = encryptedDataSchema.parse(JSON.parse(blob))
  return await encryptUtils.decryptText(parsed)
}

export type FunnelLeadFormAbStats = {
  viewsA: number
  viewsB: number
  submissionsA: number
  submissionsB: number
  claimedA: number
  claimedB: number
}

export type FunnelLeadFormStats = {
  viewsCount: number
  totalSubmissions: number
  claimedInBot: number
  metrikaUploaded: number
  abStats: FunnelLeadFormAbStats
}

export type WorkspaceTestContactChannelDto = {
  contactInboxId: string
  inboxId: string
  inboxName: string
  channel: "telegram" | "max"
  username: string | null
}

export type WorkspaceTestContactDto = {
  id: string
  name: string
  phone: string | null
  channels: WorkspaceTestContactChannelDto[]
}

export type { PublicMiniLandingDto } from "./schema"

export class FunnelLeadService extends BaseService {
  private async assertWorkspaceReferences(
    workspaceId: string,
    refs: {
      telegramInboxId?: string | null
      maxInboxId?: string | null
      webinarEventId?: string | null
      welcomeFlowTelegramId?: string | null
      welcomeFlowMaxId?: string | null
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

    if (refs.webinarEventId) {
      const [row] = await db
        .select({ id: webinarEventModel.id })
        .from(webinarEventModel)
        .where(
          and(
            eq(webinarEventModel.id, refs.webinarEventId),
            eq(webinarEventModel.workspaceId, workspaceId),
          ),
        )
        .limit(1)
      if (!row) {
        throw new ChatbotXException(
          "Selected webinar event does not belong to this workspace",
          "badRequest",
          400,
        )
      }
    }

    if (refs.welcomeFlowTelegramId) {
      const [row] = await db
        .select({ id: flowModel.id })
        .from(flowModel)
        .where(
          and(
            eq(flowModel.id, refs.welcomeFlowTelegramId),
            eq(flowModel.workspaceId, workspaceId),
          ),
        )
        .limit(1)
      if (!row) {
        throw new ChatbotXException(
          "Selected Telegram welcome flow does not belong to this workspace",
          "badRequest",
          400,
        )
      }
    }

    if (refs.welcomeFlowMaxId) {
      const [row] = await db
        .select({ id: flowModel.id })
        .from(flowModel)
        .where(
          and(
            eq(flowModel.id, refs.welcomeFlowMaxId),
            eq(flowModel.workspaceId, workspaceId),
          ),
        )
        .limit(1)
      if (!row) {
        throw new ChatbotXException(
          "Selected MAX welcome flow does not belong to this workspace",
          "badRequest",
          400,
        )
      }
    }
  }

  async listForms(workspaceId: string, kind?: FunnelLeadFormKind) {
    const conditions = [eq(funnelLeadFormModel.workspaceId, workspaceId)]
    if (kind) {
      conditions.push(eq(funnelLeadFormModel.kind, kind))
    }

    const forms = await db
      .select()
      .from(funnelLeadFormModel)
      .where(and(...conditions))
      .orderBy(desc(funnelLeadFormModel.createdAt))

    if (forms.length === 0) {
      return []
    }

    const aggregatedStats = await db
      .select({
        formId: funnelLeadSubmissionModel.formId,
        totalSubmissions: sql<number>`count(*)::int`,
        claimedInBot: sql<number>`count(*) filter (where ${funnelLeadSubmissionModel.claimedAt} is not null)::int`,
        metrikaUploaded: sql<number>`count(*) filter (where ${funnelLeadSubmissionModel.metrikaLeadUploadedAt} is not null or ${funnelLeadSubmissionModel.metrikaBotUploadedAt} is not null)::int`,
        submissionsB: sql<number>`count(*) filter (where ${funnelLeadSubmissionModel.abVariant} = 'b')::int`,
        claimedB: sql<number>`count(*) filter (where ${funnelLeadSubmissionModel.abVariant} = 'b' and ${funnelLeadSubmissionModel.claimedAt} is not null)::int`,
      })
      .from(funnelLeadSubmissionModel)
      .where(eq(funnelLeadSubmissionModel.workspaceId, workspaceId))
      .groupBy(funnelLeadSubmissionModel.formId)

    const statsByFormId = new Map(
      aggregatedStats.map((row) => [row.formId, row]),
    )

    return forms.map((form) => {
      const counts = statsByFormId.get(form.id)
      const viewsCount = form.viewsCount ?? 0
      const viewsB = form.viewsVariantB ?? 0
      const viewsA = Math.max(0, viewsCount - viewsB)
      const totalSubmissions = Number(counts?.totalSubmissions ?? 0)
      const claimedInBot = Number(counts?.claimedInBot ?? 0)
      const submissionsB = Number(counts?.submissionsB ?? 0)
      const claimedB = Number(counts?.claimedB ?? 0)
      const abStats: FunnelLeadFormAbStats = {
        viewsA,
        viewsB,
        submissionsA: Math.max(0, totalSubmissions - submissionsB),
        submissionsB,
        claimedA: Math.max(0, claimedInBot - claimedB),
        claimedB,
      }

      return {
        ...stripEncryptedSecrets(form),
        abStats,
        stats: {
          viewsCount,
          totalSubmissions,
          claimedInBot,
          metrikaUploaded: Number(counts?.metrikaUploaded ?? 0),
          abStats,
        },
      }
    })
  }

  async getForm(input: { workspaceId: string; id: string }) {
    const [form] = await db
      .select()
      .from(funnelLeadFormModel)
      .where(
        and(
          eq(funnelLeadFormModel.workspaceId, input.workspaceId),
          eq(funnelLeadFormModel.id, input.id),
        ),
      )
      .limit(1)

    if (!form) {
      throw new ChatbotXException("Funnel lead form not found", "notFound", 404)
    }

    return stripEncryptedSecrets(form)
  }

  async listRecentSubmissions(input: {
    workspaceId: string
    formId?: string
    slug?: string
    limit?: number
  }) {
    const conditions = [
      eq(funnelLeadSubmissionModel.workspaceId, input.workspaceId),
    ]

    if (input.formId) {
      conditions.push(eq(funnelLeadSubmissionModel.formId, input.formId))
    }

    if (input.slug) {
      const [form] = await db
        .select({ id: funnelLeadFormModel.id })
        .from(funnelLeadFormModel)
        .where(
          and(
            eq(funnelLeadFormModel.workspaceId, input.workspaceId),
            eq(funnelLeadFormModel.slug, input.slug),
          ),
        )
        .limit(1)

      if (!form) {
        return []
      }
      conditions.push(eq(funnelLeadSubmissionModel.formId, form.id))
    }

    const cappedLimit = Math.min(Math.max(input.limit ?? 50, 1), 500)

    return await db
      .select()
      .from(funnelLeadSubmissionModel)
      .where(and(...conditions))
      .orderBy(desc(funnelLeadSubmissionModel.createdAt))
      .limit(cappedLimit)
  }

  async createForm(input: {
    workspaceId: string
    data: CreateFunnelLeadFormRequest
    canEditCustomCode?: boolean
  }) {
    const canEditCustomCode = input.canEditCustomCode ?? true
    await this.assertWorkspaceReferences(input.workspaceId, input.data)

    const metrikaOauthTokenEncrypted = await encryptOptionalSecret(
      input.data.metrikaOauthToken,
    )
    const googleServiceAccountEncrypted = await encryptOptionalSecret(
      input.data.googleServiceAccountJson,
    )

    const parsedConfig =
      input.data.kind === "mini_landing" || input.data.miniLandingConfig != null
        ? sanitizeConfigCss(
            miniLandingConfigSchema.parse(
              input.data.miniLandingConfig ?? DEFAULT_MINI_LANDING_CONFIG,
            ),
          )
        : null

    assertCreateCustomCodePermission(parsedConfig, canEditCustomCode)

    const resolvedConfig = parsedConfig
      ? (parsedConfig as Record<string, unknown>)
      : null

    let created: FunnelLeadFormModel | undefined
    try {
      const rows = await db
        .insert(funnelLeadFormModel)
        .values({
          id: createId(),
          workspaceId: input.workspaceId,
          name: input.data.name,
          slug: input.data.slug,
          kind: input.data.kind ?? "embed_form",
          active: true,
          allowedOrigins: input.data.allowedOrigins,
          miniLandingConfig: resolvedConfig,
          vkPixelId: input.data.vkPixelId?.trim() || null,
          viewsCount: 0,
          viewsVariantB: 0,
          telegramInboxId: input.data.telegramInboxId ?? null,
          maxInboxId: input.data.maxInboxId ?? null,
          webinarEventId: input.data.webinarEventId ?? null,
          welcomeFlowTelegramId: input.data.welcomeFlowTelegramId ?? null,
          welcomeFlowMaxId: input.data.welcomeFlowMaxId ?? null,
          metrikaCounterId: input.data.metrikaCounterId?.trim() || null,
          metrikaOauthTokenEncrypted,
          metrikaGoalLead: input.data.metrikaGoalLead,
          metrikaGoalBot: input.data.metrikaGoalBot,
          googleSpreadsheetId: input.data.googleSpreadsheetId?.trim() || null,
          googleSheetTab: input.data.googleSheetTab,
          googleServiceAccountEncrypted,
          notifyTelegramChatId: input.data.notifyTelegramChatId?.trim() || null,
        })
        .returning()
      created = rows[0]
    } catch (error) {
      rethrowSlugConflict(error)
    }

    if (!created) {
      throw new ChatbotXException("Failed to create funnel lead form")
    }
    const {
      metrikaOauthTokenEncrypted: _m,
      googleServiceAccountEncrypted: _g,
      ...safe
    } = created
    return safe
  }

  async updateForm(input: {
    workspaceId: string
    data: UpdateFunnelLeadFormRequest
    canEditCustomCode?: boolean
  }) {
    const canEditCustomCode = input.canEditCustomCode ?? true
    const [existing] = await db
      .select()
      .from(funnelLeadFormModel)
      .where(
        and(
          eq(funnelLeadFormModel.workspaceId, input.workspaceId),
          eq(funnelLeadFormModel.id, input.data.id),
        ),
      )
      .limit(1)

    if (!existing) {
      throw new ChatbotXException("Funnel lead form not found", "notFound", 404)
    }

    await this.assertWorkspaceReferences(input.workspaceId, {
      telegramInboxId: input.data.telegramInboxId,
      maxInboxId: input.data.maxInboxId,
      webinarEventId: input.data.webinarEventId,
      welcomeFlowTelegramId: input.data.welcomeFlowTelegramId,
      welcomeFlowMaxId: input.data.welcomeFlowMaxId,
    })

    let metrikaOauthTokenEncrypted = existing.metrikaOauthTokenEncrypted
    if (input.data.clearMetrikaToken) {
      metrikaOauthTokenEncrypted = null
    } else if (
      input.data.metrikaOauthToken !== undefined &&
      input.data.metrikaOauthToken !== null &&
      input.data.metrikaOauthToken.trim().length > 0
    ) {
      metrikaOauthTokenEncrypted = await encryptOptionalSecret(
        input.data.metrikaOauthToken,
      )
    }

    let googleServiceAccountEncrypted = existing.googleServiceAccountEncrypted
    if (input.data.clearGoogleCredentials) {
      googleServiceAccountEncrypted = null
    } else if (
      input.data.googleServiceAccountJson !== undefined &&
      input.data.googleServiceAccountJson !== null &&
      input.data.googleServiceAccountJson.trim().length > 0
    ) {
      googleServiceAccountEncrypted = await encryptOptionalSecret(
        input.data.googleServiceAccountJson,
      )
    }

    const nextKind =
      input.data.kind ??
      (existing.kind as FunnelLeadFormKind | undefined) ??
      "embed_form"

    const prevParsedConfig = parseExistingMiniLandingConfig(
      existing.miniLandingConfig,
    )

    let nextParsedConfig: MiniLandingConfig | null = null
    if (input.data.miniLandingConfig === null) {
      nextParsedConfig =
        nextKind === "mini_landing"
          ? sanitizeConfigCss(
              miniLandingConfigSchema.parse(DEFAULT_MINI_LANDING_CONFIG),
            )
          : null
    } else if (input.data.miniLandingConfig !== undefined) {
      nextParsedConfig = sanitizeConfigCss(
        miniLandingConfigSchema.parse({
          ...(existing.miniLandingConfig ?? {}),
          ...input.data.miniLandingConfig,
        }),
      )
    } else if (existing.miniLandingConfig) {
      nextParsedConfig = sanitizeConfigCss(prevParsedConfig)
    } else if (nextKind === "mini_landing") {
      nextParsedConfig = sanitizeConfigCss(
        miniLandingConfigSchema.parse(DEFAULT_MINI_LANDING_CONFIG),
      )
    }

    assertUpdateCustomCodePermission(
      prevParsedConfig,
      nextParsedConfig,
      canEditCustomCode,
    )

    const nextMiniLandingConfig = nextParsedConfig
      ? (nextParsedConfig as Record<string, unknown>)
      : null

    let updated: FunnelLeadFormModel | undefined
    try {
      const rows = await db
        .update(funnelLeadFormModel)
        .set({
          name: input.data.name ?? existing.name,
          slug: input.data.slug ?? existing.slug,
          kind: nextKind,
          active: input.data.active ?? existing.active,
          allowedOrigins: input.data.allowedOrigins ?? existing.allowedOrigins,
          miniLandingConfig: nextMiniLandingConfig,
          vkPixelId:
            input.data.vkPixelId === undefined
              ? existing.vkPixelId
              : input.data.vkPixelId?.trim() || null,
          telegramInboxId:
            input.data.telegramInboxId === undefined
              ? existing.telegramInboxId
              : input.data.telegramInboxId,
          maxInboxId:
            input.data.maxInboxId === undefined
              ? existing.maxInboxId
              : input.data.maxInboxId,
          webinarEventId:
            input.data.webinarEventId === undefined
              ? existing.webinarEventId
              : input.data.webinarEventId,
          welcomeFlowTelegramId:
            input.data.welcomeFlowTelegramId === undefined
              ? existing.welcomeFlowTelegramId
              : input.data.welcomeFlowTelegramId,
          welcomeFlowMaxId:
            input.data.welcomeFlowMaxId === undefined
              ? existing.welcomeFlowMaxId
              : input.data.welcomeFlowMaxId,
          metrikaCounterId:
            input.data.metrikaCounterId === undefined
              ? existing.metrikaCounterId
              : input.data.metrikaCounterId?.trim() || null,
          metrikaOauthTokenEncrypted,
          metrikaGoalLead:
            input.data.metrikaGoalLead ?? existing.metrikaGoalLead,
          metrikaGoalBot: input.data.metrikaGoalBot ?? existing.metrikaGoalBot,
          googleSpreadsheetId:
            input.data.googleSpreadsheetId === undefined
              ? existing.googleSpreadsheetId
              : input.data.googleSpreadsheetId?.trim() || null,
          googleSheetTab: input.data.googleSheetTab ?? existing.googleSheetTab,
          googleServiceAccountEncrypted,
          notifyTelegramChatId:
            input.data.notifyTelegramChatId === undefined
              ? existing.notifyTelegramChatId
              : input.data.notifyTelegramChatId?.trim() || null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(funnelLeadFormModel.workspaceId, input.workspaceId),
            eq(funnelLeadFormModel.id, existing.id),
          ),
        )
        .returning()
      updated = rows[0]
    } catch (error) {
      rethrowSlugConflict(error)
    }

    if (!updated) {
      throw new ChatbotXException("Failed to update funnel lead form")
    }
    const {
      metrikaOauthTokenEncrypted: _m,
      googleServiceAccountEncrypted: _g,
      ...safe
    } = updated
    return safe
  }

  async duplicateForm(input: { workspaceId: string; id: string }) {
    const [existing] = await db
      .select()
      .from(funnelLeadFormModel)
      .where(
        and(
          eq(funnelLeadFormModel.workspaceId, input.workspaceId),
          eq(funnelLeadFormModel.id, input.id),
        ),
      )
      .limit(1)

    if (!existing) {
      throw new ChatbotXException("Funnel lead form not found", "notFound", 404)
    }

    const suffix = generateClaimCode().slice(0, 4)
    const clonedSlug = `${existing.slug.slice(0, 70)}-copy-${suffix}`
    const clonedName = `${existing.name} (копия)`.slice(0, 200)

    let duplicated: FunnelLeadFormModel | undefined
    try {
      const rows = await db
        .insert(funnelLeadFormModel)
        .values({
          id: createId(),
          workspaceId: input.workspaceId,
          name: clonedName,
          slug: clonedSlug,
          kind: existing.kind,
          active: existing.active,
          allowedOrigins: existing.allowedOrigins,
          miniLandingConfig: existing.miniLandingConfig,
          vkPixelId: existing.vkPixelId,
          viewsCount: 0,
          viewsVariantB: 0,
          telegramInboxId: existing.telegramInboxId,
          maxInboxId: existing.maxInboxId,
          webinarEventId: existing.webinarEventId,
          welcomeFlowTelegramId: existing.welcomeFlowTelegramId,
          welcomeFlowMaxId: existing.welcomeFlowMaxId,
          metrikaCounterId: existing.metrikaCounterId,
          metrikaOauthTokenEncrypted: existing.metrikaOauthTokenEncrypted,
          metrikaGoalLead: existing.metrikaGoalLead,
          metrikaGoalBot: existing.metrikaGoalBot,
          googleSpreadsheetId: existing.googleSpreadsheetId,
          googleSheetTab: existing.googleSheetTab,
          googleServiceAccountEncrypted: existing.googleServiceAccountEncrypted,
          notifyTelegramChatId: existing.notifyTelegramChatId,
        })
        .returning()
      duplicated = rows[0]
    } catch (error) {
      rethrowSlugConflict(error)
    }

    if (!duplicated) {
      throw new ChatbotXException("Failed to duplicate funnel lead form")
    }
    const {
      metrikaOauthTokenEncrypted: _m,
      googleServiceAccountEncrypted: _g,
      ...safe
    } = duplicated
    return safe
  }

  async promoteAbWinner(input: {
    workspaceId: string
    id: string
    winner: "a" | "b"
    canEditCustomCode?: boolean
  }) {
    const canEditCustomCode = input.canEditCustomCode ?? true
    const [existing] = await db
      .select()
      .from(funnelLeadFormModel)
      .where(
        and(
          eq(funnelLeadFormModel.workspaceId, input.workspaceId),
          eq(funnelLeadFormModel.id, input.id),
        ),
      )
      .limit(1)

    if (!existing) {
      throw new ChatbotXException("Funnel lead form not found", "notFound", 404)
    }

    const prevConfig = parseExistingMiniLandingConfig(
      existing.miniLandingConfig,
    )

    let nextConfig: MiniLandingConfig
    if (input.winner === "b") {
      const mergedFromB = resolveMiniLandingVariantConfig(
        {
          ...prevConfig,
          abTest: {
            ...prevConfig.abTest,
            enabled: true,
          },
        },
        "b",
      )
      nextConfig = sanitizeConfigCss({
        ...mergedFromB,
        abTest: {
          ...prevConfig.abTest,
          enabled: false,
        },
      })
      assertUpdateCustomCodePermission(
        prevConfig,
        nextConfig,
        canEditCustomCode,
      )
    } else {
      nextConfig = sanitizeConfigCss({
        ...prevConfig,
        abTest: {
          ...prevConfig.abTest,
          enabled: false,
        },
      })
    }

    const [updated] = await db
      .update(funnelLeadFormModel)
      .set({
        miniLandingConfig: nextConfig as Record<string, unknown>,
        ...(input.winner === "b" ? { viewsVariantB: 0 } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(funnelLeadFormModel.workspaceId, input.workspaceId),
          eq(funnelLeadFormModel.id, existing.id),
        ),
      )
      .returning()

    if (!updated) {
      throw new ChatbotXException("Failed to promote A/B winner")
    }

    return stripEncryptedSecrets(updated)
  }

  async deleteForm(input: { workspaceId: string; id: string }): Promise<void> {
    await db
      .delete(funnelLeadFormModel)
      .where(
        and(
          eq(funnelLeadFormModel.workspaceId, input.workspaceId),
          eq(funnelLeadFormModel.id, input.id),
        ),
      )
  }

  async findActiveFormBySlug(
    slug: string,
  ): Promise<FunnelLeadFormModel | null> {
    const [form] = await db
      .select()
      .from(funnelLeadFormModel)
      .where(
        and(
          eq(funnelLeadFormModel.slug, slug),
          eq(funnelLeadFormModel.active, true),
        ),
      )
      .limit(1)
    return form ?? null
  }

  async getPublicMiniLandingBySlug(
    slug: string,
    options?: {
      recordView?: boolean
      forcedVariant?: "a" | "b"
      cookieVariant?: "a" | "b"
    },
  ): Promise<PublicMiniLandingDto | null> {
    const form = await this.findActiveFormBySlug(slug)
    if (form?.kind !== "mini_landing") {
      return null
    }

    const baseConfig = parseExistingMiniLandingConfig(form.miniLandingConfig)

    let assignedVariant: "a" | "b" = "a"
    if (baseConfig.abTest.enabled) {
      if (options?.forcedVariant === "a" || options?.forcedVariant === "b") {
        assignedVariant = options.forcedVariant
      } else if (
        options?.cookieVariant === "a" ||
        options?.cookieVariant === "b"
      ) {
        assignedVariant = options.cookieVariant
      } else {
        assignedVariant = pickRandomAbVariant(
          baseConfig.abTest.trafficSplitPercentB,
        )
      }
    }

    if (options?.recordView && !options?.forcedVariant) {
      await db
        .update(funnelLeadFormModel)
        .set({
          viewsCount: sql`${funnelLeadFormModel.viewsCount} + 1`,
          ...(assignedVariant === "b"
            ? {
                viewsVariantB: sql`${funnelLeadFormModel.viewsVariantB} + 1`,
              }
            : {}),
        })
        .where(eq(funnelLeadFormModel.id, form.id))
    }

    const config = resolveMiniLandingVariantConfig(baseConfig, assignedVariant)

    return {
      slug: form.slug,
      name: form.name,
      config,
      abVariant: assignedVariant,
      hasTelegram: Boolean(form.telegramInboxId),
      hasMax: Boolean(form.maxInboxId),
      metrikaCounterId: form.metrikaCounterId ?? null,
      metrikaGoalLead: form.metrikaGoalLead,
      vkPixelId: form.vkPixelId ?? null,
    }
  }

  private async buildBotDeepLinks(
    form: FunnelLeadFormModel,
    claimCode: string,
  ): Promise<{ telegramUrl: string | null; maxUrl: string | null }> {
    const payload = `${FUNNEL_LEAD_START_PREFIX}${claimCode}`
    let telegramUrl: string | null = null
    let maxUrl: string | null = null

    if (form.telegramInboxId) {
      const [tgInbox] = await db
        .select()
        .from(inboxModel)
        .where(
          and(
            eq(inboxModel.id, form.telegramInboxId),
            eq(inboxModel.workspaceId, form.workspaceId),
          ),
        )
        .limit(1)
      if (tgInbox?.name) {
        telegramUrl = `https://t.me/${tgInbox.name.replace(LEADING_AT_RE, "")}?start=${payload}`
      }
    }

    if (form.maxInboxId) {
      const [maxInbox] = await db
        .select()
        .from(inboxModel)
        .where(
          and(
            eq(inboxModel.id, form.maxInboxId),
            eq(inboxModel.workspaceId, form.workspaceId),
          ),
        )
        .limit(1)
      if (maxInbox?.name) {
        maxUrl = `https://max.ru/${maxInbox.name.replace(LEADING_AT_RE, "")}?start=${payload}`
      }
    }

    return { telegramUrl, maxUrl }
  }

  /**
   * Public site lead submission handler (Tilda / Next.js / HTML embed / Mini-Landing /p/[slug]).
   * Enforces optional `allowedOrigins` allowlist, idempotency, deep-link generation,
   * and triggers Yandex Metrika `ff_site_lead` upload & Google Sheets sync asynchronously
   * without blocking the public visitor's redirect.
   */
  async submitPublicLead(input: {
    slug: string
    origin?: string | null
    data: SubmitPublicLeadRequest
  }): Promise<{
    submission: FunnelLeadSubmissionModel
    claimCode: string
    telegramUrl: string | null
    maxUrl: string | null
    allowedOrigin: string
  }> {
    const form = await this.findActiveFormBySlug(input.slug)
    if (!form) {
      throw new ChatbotXException("Lead form not found", "notFound", 404)
    }

    let allowedOrigin = "*"
    if (form.allowedOrigins.length > 0) {
      const normalizedOrigin = (input.origin ?? "")
        .trim()
        .replace(TRAILING_SLASH_RE, "")
      const matched = form.allowedOrigins.find(
        (candidate) =>
          candidate.trim().replace(TRAILING_SLASH_RE, "") === normalizedOrigin,
      )
      if (!matched) {
        throw new ChatbotXException("Origin is not allowed", "forbidden", 403)
      }
      allowedOrigin = matched
    } else if (input.origin) {
      allowedOrigin = input.origin
    }

    if (input.data.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(funnelLeadSubmissionModel)
        .where(
          and(
            eq(funnelLeadSubmissionModel.formId, form.id),
            eq(
              funnelLeadSubmissionModel.idempotencyKey,
              input.data.idempotencyKey,
            ),
          ),
        )
        .limit(1)
      if (existing) {
        const links = await this.buildBotDeepLinks(form, existing.claimCode)
        return {
          submission: existing,
          claimCode: existing.claimCode,
          ...links,
          allowedOrigin,
        }
      }
    }

    const claimCode = generateClaimCode()
    const [submission] = await db
      .insert(funnelLeadSubmissionModel)
      .values({
        id: createId(),
        workspaceId: form.workspaceId,
        formId: form.id,
        claimCode,
        idempotencyKey: input.data.idempotencyKey ?? null,
        name: input.data.name ?? null,
        phone: input.data.phone ?? null,
        email: input.data.email ?? null,
        chosenChannel: input.data.chosenChannel ?? null,
        abVariant: input.data.abVariant ?? null,
        consentPolicyUrl: input.data.consentPolicyUrl ?? null,
        utmSource: input.data.utmSource ?? null,
        utmMedium: input.data.utmMedium ?? null,
        utmCampaign: input.data.utmCampaign ?? null,
        utmContent: input.data.utmContent ?? null,
        utmTerm: input.data.utmTerm ?? null,
        yclid: input.data.yclid ?? null,
        metrikaClientId: input.data.metrikaClientId ?? null,
        landingUrl: input.data.landingUrl ?? null,
        referrerUrl: input.data.referrerUrl ?? null,
      })
      .returning()

    if (!submission) {
      throw new ChatbotXException("Failed to save lead submission")
    }

    this.syncSubmissionSideEffects({
      form,
      submission,
      stage: "site_lead",
    }).catch((err: unknown) => {
      logger.warn(
        { err, formId: form.id, submissionId: submission.id },
        "Background lead submission side-effects failed",
      )
    })

    const links = await this.buildBotDeepLinks(form, claimCode)
    return {
      submission,
      claimCode,
      ...links,
      allowedOrigin,
    }
  }

  private async syncSubmissionSideEffects(args: {
    form: FunnelLeadFormModel
    submission: FunnelLeadSubmissionModel
    stage: "site_lead" | "bot_claimed"
  }): Promise<void> {
    const { form, submission, stage } = args

    if (form.metrikaCounterId && form.metrikaOauthTokenEncrypted) {
      try {
        const oauthToken = await decryptOptionalSecret(
          form.metrikaOauthTokenEncrypted,
        )
        if (oauthToken) {
          const goalName =
            stage === "site_lead" ? form.metrikaGoalLead : form.metrikaGoalBot
          const res = await uploadMetrikaOfflineConversion({
            counterId: form.metrikaCounterId,
            oauthToken,
            goalName,
            yclid: submission.yclid,
            metrikaClientId: submission.metrikaClientId,
          })
          if (res.uploaded) {
            await db
              .update(funnelLeadSubmissionModel)
              .set(
                stage === "site_lead"
                  ? { metrikaLeadUploadedAt: new Date() }
                  : { metrikaBotUploadedAt: new Date() },
              )
              .where(eq(funnelLeadSubmissionModel.id, submission.id))
          }
        }
      } catch (err: unknown) {
        logger.warn(
          { err, formId: form.id, submissionId: submission.id, stage },
          "Metrika offline conversion upload failed",
        )
      }
    }

    if (form.googleSpreadsheetId && form.googleServiceAccountEncrypted) {
      try {
        const serviceAccountJson = await decryptOptionalSecret(
          form.googleServiceAccountEncrypted,
        )
        if (serviceAccountJson) {
          await appendLeadRowToGoogleSheets({
            spreadsheetId: form.googleSpreadsheetId,
            sheetTab: form.googleSheetTab,
            serviceAccountJson,
            values: [
              new Date().toISOString(),
              stage === "site_lead" ? "Заявка с сайта" : "Вход в бота",
              submission.name ?? "",
              submission.phone ?? "",
              submission.email ?? "",
              submission.claimedChannel ?? submission.chosenChannel ?? "",
              submission.contactId ?? "",
              submission.utmSource ?? "",
              submission.utmMedium ?? "",
              submission.utmCampaign ?? "",
              submission.utmContent ?? "",
              submission.yclid ?? "",
              submission.metrikaClientId ?? "",
              submission.landingUrl ?? "",
            ],
          })
          await db
            .update(funnelLeadSubmissionModel)
            .set({ sheetsSyncedAt: new Date() })
            .where(eq(funnelLeadSubmissionModel.id, submission.id))
        }
      } catch (err: unknown) {
        logger.warn(
          { err, formId: form.id, submissionId: submission.id, stage },
          "Google Sheets lead sync failed",
        )
      }
    }
  }

  async handleInboundStartPayload(input: {
    workspaceId: string
    ref: string
    contact: ContactModel
    contactInbox: ContactInboxModel
  }): Promise<{
    handled: boolean
    enrolledWebinarEventId?: string
    webinarEnrollmentId?: string
    welcomeFlowId?: string | null
  }> {
    const trimmedRef = input.ref.trim()

    if (trimmedRef.startsWith(WEBINAR_DIRECT_START_PREFIX)) {
      const slug = trimmedRef.slice(WEBINAR_DIRECT_START_PREFIX.length).trim()
      if (!slug) {
        return { handled: false }
      }
      const event = await webinarCalendarService.findActiveBySlug({
        workspaceId: input.workspaceId,
        slug,
      })
      if (!event) {
        return { handled: false }
      }
      const result = await webinarCalendarService.enrollContact({
        workspaceId: input.workspaceId,
        eventId: event.id,
        contactId: input.contact.id,
        contactInboxId: input.contactInbox.id,
        channel: input.contactInbox.channel,
      })
      return {
        handled: true,
        enrolledWebinarEventId: event.id,
        webinarEnrollmentId: result.enrollment.id,
      }
    }

    if (!trimmedRef.startsWith(FUNNEL_LEAD_START_PREFIX)) {
      return { handled: false }
    }

    const claimCode = trimmedRef.slice(FUNNEL_LEAD_START_PREFIX.length).trim()
    if (!claimCode) {
      return { handled: false }
    }

    const [submission] = await db
      .select()
      .from(funnelLeadSubmissionModel)
      .where(
        and(
          eq(funnelLeadSubmissionModel.workspaceId, input.workspaceId),
          eq(funnelLeadSubmissionModel.claimCode, claimCode),
        ),
      )
      .limit(1)

    if (!submission) {
      return { handled: false }
    }

    const form = await findOrFail({
      table: funnelLeadFormModel,
      where: { id: submission.formId, workspaceId: input.workspaceId },
      message: "Funnel lead form not found",
    })

    const isFirstClaim = !submission.claimedAt

    const contactUpdates: Partial<typeof contactModel.$inferInsert> = {}
    if (submission.phone && !input.contact.phoneNumber) {
      contactUpdates.phoneNumber = submission.phone
    }
    if (submission.email && !input.contact.email) {
      contactUpdates.email = submission.email
    }
    if (submission.name && !input.contact.firstName) {
      contactUpdates.firstName = submission.name
    }
    if (Object.keys(contactUpdates).length > 0) {
      await db
        .update(contactModel)
        .set({ ...contactUpdates, updatedAt: new Date() })
        .where(eq(contactModel.id, input.contact.id))
    }

    if (isFirstClaim) {
      const noteLines = [
        `Заявка с сайта (${form.name})`,
        submission.phone ? `Телефон: ${submission.phone}` : null,
        submission.email ? `Email: ${submission.email}` : null,
        submission.utmSource || submission.utmCampaign
          ? `UTM: ${[submission.utmSource, submission.utmMedium, submission.utmCampaign, submission.utmContent].filter(Boolean).join(" / ")}`
          : null,
        submission.yclid ? `yclid: ${submission.yclid}` : null,
        submission.metrikaClientId
          ? `Metrika ClientID: ${submission.metrikaClientId}`
          : null,
        submission.landingUrl ? `Страница: ${submission.landingUrl}` : null,
      ].filter(Boolean)

      await db.insert(contactNoteModel).values({
        id: createId(),
        contactId: input.contact.id,
        text: noteLines.join("\n"),
      })
    }

    const [updatedSubmission] = await db
      .update(funnelLeadSubmissionModel)
      .set({
        contactId: input.contact.id,
        contactInboxId: input.contactInbox.id,
        claimedChannel: input.contactInbox.channel,
        claimedAt: submission.claimedAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(eq(funnelLeadSubmissionModel.id, submission.id))
      .returning()

    if (isFirstClaim && updatedSubmission) {
      await this.syncSubmissionSideEffects({
        form,
        submission: updatedSubmission,
        stage: "bot_claimed",
      })
    }

    let enrolledWebinarEventId: string | undefined
    let webinarEnrollmentId: string | undefined
    if (form.webinarEventId) {
      const result = await webinarCalendarService.enrollContact({
        workspaceId: input.workspaceId,
        eventId: form.webinarEventId,
        contactId: input.contact.id,
        contactInboxId: input.contactInbox.id,
        channel: input.contactInbox.channel,
      })
      enrolledWebinarEventId = form.webinarEventId
      webinarEnrollmentId = result.enrollment.id
    }

    let welcomeFlowId: string | null = null
    if (input.contactInbox.channel === "telegram") {
      welcomeFlowId = form.welcomeFlowTelegramId
    } else if (input.contactInbox.channel === "max") {
      welcomeFlowId = form.welcomeFlowMaxId
    }

    return {
      handled: true,
      enrolledWebinarEventId,
      webinarEnrollmentId,
      welcomeFlowId,
    }
  }

  async listWorkspaceTestContacts(input: {
    workspaceId: string
    search?: string
    limit?: number
  }): Promise<WorkspaceTestContactDto[]> {
    const cappedLimit = Math.min(Math.max(input.limit ?? 20, 1), 100)
    const trimmedSearch = input.search?.trim() ?? ""

    const conditions = [
      eq(contactModel.workspaceId, input.workspaceId),
      sql`exists (
        select 1
        from ${contactInboxModel}
        inner join ${inboxModel} on ${inboxModel.id} = ${contactInboxModel.inboxId}
        where ${contactInboxModel.contactId} = ${contactModel.id}
          and ${inboxModel.workspaceId} = ${input.workspaceId}
          and ${contactInboxModel.channel} in ('telegram', 'max')
      )`,
    ]

    if (trimmedSearch.length > 0) {
      const escaped = trimmedSearch.replace(ILIKE_SPECIAL_RE, "\\$&")
      const pattern = `%${escaped}%`
      const searchCond = or(
        ilike(contactModel.fullName, pattern),
        ilike(contactModel.phoneNumber, pattern),
        ilike(contactModel.email, pattern),
        sql`exists (
          select 1
          from ${contactInboxModel}
          inner join ${inboxModel} on ${inboxModel.id} = ${contactInboxModel.inboxId}
          where ${contactInboxModel.contactId} = ${contactModel.id}
            and ${inboxModel.workspaceId} = ${input.workspaceId}
            and ${contactInboxModel.sourceUsername} ilike ${pattern}
        )`,
      )
      if (searchCond) {
        conditions.push(searchCond)
      }
    }

    const contacts = await db
      .select({
        id: contactModel.id,
        firstName: contactModel.firstName,
        lastName: contactModel.lastName,
        fullName: contactModel.fullName,
        phoneNumber: contactModel.phoneNumber,
      })
      .from(contactModel)
      .where(and(...conditions))
      .orderBy(desc(contactModel.updatedAt), desc(contactModel.createdAt))
      .limit(cappedLimit)

    if (contacts.length === 0) {
      return []
    }

    const contactIds = contacts.map((c) => c.id)
    const inboxRows = await db
      .select({
        contactInboxId: contactInboxModel.id,
        contactId: contactInboxModel.contactId,
        inboxId: inboxModel.id,
        inboxName: inboxModel.name,
        channel: contactInboxModel.channel,
        sourceUsername: contactInboxModel.sourceUsername,
      })
      .from(contactInboxModel)
      .innerJoin(inboxModel, eq(inboxModel.id, contactInboxModel.inboxId))
      .where(
        and(
          inArray(contactInboxModel.contactId, contactIds),
          eq(inboxModel.workspaceId, input.workspaceId),
          inArray(contactInboxModel.channel, ["telegram", "max"]),
        ),
      )
      .orderBy(
        desc(contactInboxModel.lastIncomingMessageAt),
        desc(contactInboxModel.lastMessageAt),
        desc(contactInboxModel.createdAt),
      )

    const channelsByContactId = new Map<
      string,
      WorkspaceTestContactChannelDto[]
    >()
    for (const row of inboxRows) {
      if (row.channel !== "telegram" && row.channel !== "max") {
        continue
      }
      const list = channelsByContactId.get(row.contactId) ?? []
      list.push({
        contactInboxId: row.contactInboxId,
        inboxId: row.inboxId,
        inboxName: row.inboxName,
        channel: row.channel,
        username: row.sourceUsername ?? null,
      })
      channelsByContactId.set(row.contactId, list)
    }

    return contacts
      .map((c) => {
        const channels = channelsByContactId.get(c.id) ?? []
        const firstUsername = channels.find((ch) => ch.username)?.username
        const resolvedName =
          c.fullName?.trim() ||
          [c.firstName, c.lastName].filter(Boolean).join(" ").trim() ||
          (firstUsername
            ? `@${firstUsername.replace(LEADING_AT_RE, "")}`
            : "") ||
          c.phoneNumber ||
          `Контакт #${c.id.slice(-6)}`

        return {
          id: c.id,
          name: resolvedName,
          phone: c.phoneNumber ?? null,
          channels,
        }
      })
      .filter((c) => c.channels.length > 0)
  }

  async resetContactAndTestFunnel(input: {
    workspaceId: string
    contactId: string
    contactInboxId?: string
    flowId?: string
    formId?: string
    clearTags?: boolean
  }): Promise<{
    ok: boolean
    dispatchedFlow: boolean
    channel: string | null
    inboxName: string | null
    claimCode: string | null
    telegramUrl: string | null
    maxUrl: string | null
  }> {
    const clearTags = input.clearTags ?? true

    const [contact] = await db
      .select()
      .from(contactModel)
      .where(
        and(
          eq(contactModel.id, input.contactId),
          eq(contactModel.workspaceId, input.workspaceId),
        ),
      )
      .limit(1)

    if (!contact) {
      throw new ChatbotXException(
        "Контакт не найден в текущем воркспейсе",
        "notFound",
        404,
      )
    }

    const contactInboxes = await db
      .select({
        contactInbox: contactInboxModel,
        inboxName: inboxModel.name,
      })
      .from(contactInboxModel)
      .innerJoin(inboxModel, eq(inboxModel.id, contactInboxModel.inboxId))
      .where(
        and(
          eq(contactInboxModel.contactId, contact.id),
          eq(inboxModel.workspaceId, input.workspaceId),
          inArray(contactInboxModel.channel, ["telegram", "max"]),
        ),
      )
      .orderBy(
        desc(contactInboxModel.lastIncomingMessageAt),
        desc(contactInboxModel.lastMessageAt),
        desc(contactInboxModel.createdAt),
      )

    const contactInboxIds = contactInboxes.map((row) => row.contactInbox.id)

    if (clearTags) {
      await db
        .delete(contactsToTagsModel)
        .where(
          and(
            eq(contactsToTagsModel.contactId, contact.id),
            sql`${contactsToTagsModel.tagId} in (select ${tagModel.id} from ${tagModel} where ${tagModel.workspaceId} = ${input.workspaceId})`,
          ),
        )

      if (contactInboxIds.length > 0) {
        await db
          .delete(contactToTagChannelModel)
          .where(
            inArray(contactToTagChannelModel.contactInboxId, contactInboxIds),
          )
      }

      await contactService
        .invalidate({ workspaceId: input.workspaceId, ids: [contact.id] })
        .catch(() => undefined)
    }

    // Reset active sequence subscriptions, pending smart delays, and stuck conversation challenges
    await db
      .delete(contactsOnSequenceModel)
      .where(
        and(
          eq(contactsOnSequenceModel.workspaceId, input.workspaceId),
          eq(contactsOnSequenceModel.contactId, contact.id),
        ),
      )

    if (contactInboxIds.length > 0) {
      await db
        .update(contactOnSmartDelayModel)
        .set({ status: "canceled" })
        .where(
          and(
            eq(contactOnSmartDelayModel.workspaceId, input.workspaceId),
            inArray(contactOnSmartDelayModel.contactInboxId, contactInboxIds),
            notInArray(contactOnSmartDelayModel.status, [
              "completed",
              "failed",
              "canceled",
            ]),
          ),
        )
    }

    const updatedConversations = await db
      .update(conversationModel)
      .set({
        botEnabled: true,
        botResumeAt: null,
        currentStep: null,
        additionalAttributes: sql`CASE WHEN ${conversationModel.additionalAttributes} IS NULL THEN NULL ELSE ${conversationModel.additionalAttributes} - 'challenge' END`,
      })
      .where(
        and(
          eq(conversationModel.workspaceId, input.workspaceId),
          eq(conversationModel.contactId, contact.id),
        ),
      )
      .returning({ id: conversationModel.id })

    if (updatedConversations.length > 0) {
      await conversationService
        .invalidate({
          workspaceId: input.workspaceId,
          ids: updatedConversations.map((c) => c.id),
        })
        .catch(() => undefined)
    }

    let claimCode: string | null = null
    let telegramUrl: string | null = null
    let maxUrl: string | null = null

    if (input.formId) {
      const [form] = await db
        .select()
        .from(funnelLeadFormModel)
        .where(
          and(
            eq(funnelLeadFormModel.id, input.formId),
            eq(funnelLeadFormModel.workspaceId, input.workspaceId),
          ),
        )
        .limit(1)

      if (!form) {
        throw new ChatbotXException(
          "Мини-лендинг не найден в текущем воркспейсе",
          "notFound",
          404,
        )
      }

      const selfTestCleanupCond = or(
        eq(funnelLeadSubmissionModel.contactId, contact.id),
        and(
          eq(funnelLeadSubmissionModel.utmSource, "self_test"),
          isNull(funnelLeadSubmissionModel.claimedAt),
        ),
      )
      if (selfTestCleanupCond) {
        await db
          .delete(funnelLeadSubmissionModel)
          .where(
            and(
              eq(funnelLeadSubmissionModel.workspaceId, input.workspaceId),
              eq(funnelLeadSubmissionModel.formId, form.id),
              selfTestCleanupCond,
            ),
          )
      }

      if (form.webinarEventId) {
        await db
          .delete(webinarEnrollmentModel)
          .where(
            and(
              eq(webinarEnrollmentModel.workspaceId, input.workspaceId),
              eq(webinarEnrollmentModel.eventId, form.webinarEventId),
              eq(webinarEnrollmentModel.contactId, contact.id),
            ),
          )
      }

      const freshCode = generateClaimCode()
      await db.insert(funnelLeadSubmissionModel).values({
        id: createId(),
        workspaceId: form.workspaceId,
        formId: form.id,
        claimCode: freshCode,
        name: contact.fullName || contact.firstName || "Тест автора",
        phone: contact.phoneNumber ?? null,
        email: contact.email ?? null,
        utmSource: "self_test",
      })

      const links = await this.buildBotDeepLinks(form, freshCode)
      claimCode = freshCode
      telegramUrl = links.telegramUrl
      maxUrl = links.maxUrl
    } else if (clearTags) {
      await db
        .delete(webinarEnrollmentModel)
        .where(
          and(
            eq(webinarEnrollmentModel.workspaceId, input.workspaceId),
            eq(webinarEnrollmentModel.contactId, contact.id),
          ),
        )
    }

    let dispatchedFlow = false
    const selectedInboxEntry =
      (input.contactInboxId
        ? contactInboxes.find(
            (row) => row.contactInbox.id === input.contactInboxId,
          )
        : undefined) ?? contactInboxes[0]

    if (input.flowId) {
      const [flow] = await db
        .select()
        .from(flowModel)
        .where(
          and(
            eq(flowModel.id, input.flowId),
            eq(flowModel.workspaceId, input.workspaceId),
          ),
        )
        .limit(1)

      if (!flow) {
        throw new ChatbotXException(
          "Сценарий не найден в текущем воркспейсе",
          "notFound",
          404,
        )
      }

      if (!flow.currentVersionId) {
        throw new ChatbotXException(
          "Сценарий ещё не опубликован — нажмите «Опубликовать» в редакторе перед тестом",
          "badRequest",
          400,
        )
      }

      if (!selectedInboxEntry) {
        throw new ChatbotXException(
          "У выбранного контакта нет активного диалога в Telegram или MAX",
          "badRequest",
          400,
        )
      }

      const conversation = await conversationService.findOrCreate({
        workspaceId: input.workspaceId,
        contactId: contact.id,
        sourceId: null,
      })

      await createOutgoing({
        conversation: {
          ...conversation,
          botEnabled: true,
          botResumeAt: null,
        },
        contactInbox: selectedInboxEntry.contactInbox,
        input: { flowId: flow.id },
      })

      dispatchedFlow = true
    }

    return {
      ok: true,
      dispatchedFlow,
      channel: selectedInboxEntry?.contactInbox.channel ?? null,
      inboxName: selectedInboxEntry?.inboxName ?? null,
      claimCode,
      telegramUrl,
      maxUrl,
    }
  }
}

export const funnelLeadService = new FunnelLeadService()
