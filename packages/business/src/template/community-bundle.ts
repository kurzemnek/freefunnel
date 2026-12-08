import { and, db, eq, inArray } from "@chatbotx.io/database/client"
import type { TemplateSelection } from "@chatbotx.io/database/partials"
import {
  funnelLeadFormModel,
  templateInstallationModel,
} from "@chatbotx.io/database/schema"
import {
  collectFlowReferenceWarnings,
  parseTemplateExport,
  type TemplateExport,
} from "@chatbotx.io/flow-config"
import { createId } from "@chatbotx.io/utils"
import { isNumericId } from "@chatbotx.io/utils/id"
import { z } from "zod"
import { ChatbotXException } from "../errors"
import {
  miniLandingConfigSchema,
  sanitizeMiniLandingForCommunityImport,
} from "../funnel-leads/mini-landing-config"
import { funnelLeadService } from "../funnel-leads/service"
import { inboxService } from "../inbox"
import { assertPublicUrl } from "../net/ssrf-guard"
import { workspaceService } from "../workspace"
import { templateAdapterRegistry } from "./adapters/registry"
import { templateInstallService } from "./install.service"
import { templateService } from "./service"
import {
  buildTemplateSnapshot,
  templateSaveValidationException,
} from "./snapshot.service"

export const COMMUNITY_BUNDLE_CODE_PREFIX = "ff1:"
const MAX_RAW_INPUT_CHARS = 3 * 1024 * 1024
const MAX_INFLATED_BYTES = 2 * 1024 * 1024
const REMOTE_FETCH_TIMEOUT_MS = 8000
const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/
const PUBLIC_SHARE_PATH_RE =
  /^\/(?:t|api\/public\/templates)\/([A-Za-z0-9_-]{8,128})\/?$/
const BASE64URL_PAYLOAD_RE = /^[A-Za-z0-9_-]+=*$/
const HTTP_URL_PREFIX_RE = /^https?:\/\//i
const WHITESPACE_RE = /\s+/g
const NON_SLUG_CHARS_RE = /[^a-z0-9-]+/g
const MULTI_HYPHEN_RE = /-+/g
const EDGE_HYPHEN_RE = /^-+|-+$/g
const SLUG_ALPHABET = "abcdefghijkmnopqrstuvwxyz23456789"

type NodeZlib = {
  deflateRawSync: (buf: Uint8Array, options?: { level?: number }) => Uint8Array
  inflateRawSync: (
    buf: Uint8Array,
    options?: { maxOutputLength?: number },
  ) => Uint8Array
}

/**
 * Loads `node:zlib` lazily via `process.getBuiltinModule` (mirroring
 * `packages/business/src/net/ssrf-guard.ts`) so `@chatbotx.io/business`'s
 * top-level barrel stays free of static Node built-in specifiers when traced
 * into the Next.js Edge Runtime (`edge-safe-import-graph.test.ts`).
 */
const loadNodeZlib = (): NodeZlib => {
  const getMod = (
    globalThis.process as unknown as {
      getBuiltinModule?: (id: string) => unknown
    }
  )?.getBuiltinModule
  if (typeof getMod === "function") {
    const mod = getMod(["node", "zlib"].join(":")) as
      | Partial<NodeZlib>
      | undefined
    if (
      mod &&
      typeof mod.deflateRawSync === "function" &&
      typeof mod.inflateRawSync === "function"
    ) {
      return mod as NodeZlib
    }
  }
  throw new Error("Compression runtime (zlib) is unavailable")
}

export const communityBundleMiniLandingSchema = z.object({
  name: z.string().trim().min(1).max(140),
  slugHint: z.string().trim().min(2).max(80),
  config: miniLandingConfigSchema,
})

export type CommunityBundleMiniLanding = z.infer<
  typeof communityBundleMiniLandingSchema
>

export const communityBundleSchema = z.object({
  format: z.literal("freefunnel-bundle"),
  version: z.literal(1),
  exportedAt: z.string(),
  meta: z.object({
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(2000).default(""),
    authorName: z.string().trim().max(120).default(""),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  }),
  templatePayload: z.unknown().optional(),
  miniLandings: z.array(communityBundleMiniLandingSchema).max(20).default([]),
})

export type FreeFunnelCommunityBundle = z.infer<typeof communityBundleSchema>

export type CommunityBundleSummary = {
  name: string
  description: string
  authorName: string
  flowsCount: number
  miniLandingsCount: number
  aiAgentsCount: number
  tagsCount: number
  customFieldsCount: number
  triggersCount: number
}

export type ParsedCommunityBundle = {
  bundle: FreeFunnelCommunityBundle
  parsedTemplate: TemplateExport | null
  summary: CommunityBundleSummary
}

export type ExportCommunityBundleResult = {
  bundle: FreeFunnelCommunityBundle
  code: string
  jsonString: string
  summary: CommunityBundleSummary
}

export type ImportCommunityBundleResult = {
  summary: CommunityBundleSummary
  installedFlowsCount: number
  installedFlowIds: string[]
  createdMiniLandings: Array<{ id: string; name: string; slug: string }>
  strippedScripts: boolean
  warningsCount: number
}

const buildBundleSummary = (
  bundle: FreeFunnelCommunityBundle,
  parsedTemplate: TemplateExport | null,
): CommunityBundleSummary => ({
  name: bundle.meta.name,
  description: bundle.meta.description,
  authorName: bundle.meta.authorName,
  flowsCount: parsedTemplate?.resources.flows.length ?? 0,
  miniLandingsCount: bundle.miniLandings.length,
  aiAgentsCount: parsedTemplate?.resources.aiAgents.length ?? 0,
  tagsCount: parsedTemplate
    ? Object.keys(parsedTemplate.manifests.tags).length
    : 0,
  customFieldsCount: parsedTemplate
    ? Object.keys(parsedTemplate.manifests.customFields).length
    : 0,
  triggersCount: parsedTemplate?.resources.triggers.length ?? 0,
})

const redactTemplateSource = (payload: TemplateExport): TemplateExport => ({
  ...payload,
  source: {
    workspaceId: "0",
    tenantId: "0",
  },
})

export function encodeCommunityBundleCode(
  bundle: FreeFunnelCommunityBundle,
): string {
  const validated = communityBundleSchema.parse(bundle)
  if (
    validated.templatePayload !== undefined &&
    validated.templatePayload !== null
  ) {
    const tpl = parseTemplateExport(validated.templatePayload)
    if (!tpl.ok) {
      throw new ChatbotXException(
        `Некорректные данные шаблона для кодирования: ${tpl.reason}`,
        "bundleTemplateInvalid",
        400,
      )
    }
  }
  const zlib = loadNodeZlib()
  const rawBytes = new TextEncoder().encode(JSON.stringify(validated))
  const compressed = zlib.deflateRawSync(rawBytes, { level: 9 })
  const base64url = Buffer.from(compressed).toString("base64url")
  return `${COMMUNITY_BUNDLE_CODE_PREFIX}${base64url}`
}

export function parseCommunityBundleInput(
  rawInput: string,
): ParsedCommunityBundle {
  if (typeof rawInput !== "string" || rawInput.length > MAX_RAW_INPUT_CHARS) {
    throw new ChatbotXException(
      "Размер данных связки превышает допустимый лимит (3 МБ)",
      "bundleInputTooLarge",
      413,
    )
  }

  const trimmed = rawInput.trim()
  if (!trimmed) {
    throw new ChatbotXException(
      "Вставьте код связки ff1:..., JSON-файл или ссылку на шаблон",
      "bundleInputEmpty",
      400,
    )
  }

  let jsonText: string
  if (trimmed.startsWith(COMMUNITY_BUNDLE_CODE_PREFIX)) {
    const compactPayload = trimmed
      .slice(COMMUNITY_BUNDLE_CODE_PREFIX.length)
      .replace(WHITESPACE_RE, "")

    if (!(compactPayload && BASE64URL_PAYLOAD_RE.test(compactPayload))) {
      throw new ChatbotXException(
        "Некорректный формат кода связки ff1:...",
        "bundleInvalidCode",
        400,
      )
    }

    const compressedBytes = Buffer.from(compactPayload, "base64url")
    if (compressedBytes.byteLength === 0) {
      throw new ChatbotXException(
        "Код связки повреждён или обрезан",
        "bundleInvalidCode",
        400,
      )
    }

    const zlib = loadNodeZlib()
    let inflatedBytes: Uint8Array
    try {
      inflatedBytes = zlib.inflateRawSync(compressedBytes, {
        maxOutputLength: MAX_INFLATED_BYTES,
      })
    } catch (error) {
      const code = (error as { code?: string })?.code
      const message = error instanceof Error ? error.message : ""
      if (
        code === "ERR_BUFFER_TOO_LARGE" ||
        error instanceof RangeError ||
        message.includes("Cannot create a Buffer larger than") ||
        message.includes("maxOutputLength")
      ) {
        throw new ChatbotXException(
          "Распакованный размер связки превышает лимит безопасности (2 МБ)",
          "bundleTooLarge",
          413,
        )
      }
      throw new ChatbotXException(
        "Не удалось распаковать код связки ff1:... — проверьте, что строка скопирована целиком",
        "bundleInvalidCode",
        400,
      )
    }

    jsonText = new TextDecoder("utf-8", { fatal: false }).decode(inflatedBytes)
  } else {
    if (Buffer.byteLength(trimmed, "utf8") > MAX_INFLATED_BYTES) {
      throw new ChatbotXException(
        "Размер JSON-файла связки превышает лимит (2 МБ)",
        "bundleTooLarge",
        413,
      )
    }
    jsonText = trimmed
  }

  let rawObject: unknown
  try {
    rawObject = JSON.parse(jsonText)
  } catch {
    throw new ChatbotXException(
      "Не удалось прочитать формат связки: ожидается код ff1:... или файл .freefunnel.json",
      "bundleInvalidJson",
      400,
    )
  }

  const parsedBundle = communityBundleSchema.safeParse(rawObject)
  if (!parsedBundle.success) {
    throw new ChatbotXException(
      "Файл или код не является поддерживаемой связкой FreeFunnel (v1)",
      "bundleInvalidSchema",
      400,
    )
  }

  const bundle = parsedBundle.data
  let parsedTemplate: TemplateExport | null = null

  if (bundle.templatePayload !== undefined && bundle.templatePayload !== null) {
    const templateResult = parseTemplateExport(bundle.templatePayload)
    if (!templateResult.ok) {
      throw new ChatbotXException(
        `Некорректная структура сценариев в связке: ${templateResult.reason}`,
        "bundleTemplateInvalid",
        400,
      )
    }
    parsedTemplate = templateResult.data
    bundle.templatePayload = templateResult.data
  }

  const summary = buildBundleSummary(bundle, parsedTemplate)
  return { bundle, parsedTemplate, summary }
}

const readBoundedResponseText = async (
  response: Response,
  maxBytes: number,
): Promise<string> => {
  const declaredLength = response.headers.get("content-length")
  if (declaredLength) {
    const parsedLength = Number.parseInt(declaredLength, 10)
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new ChatbotXException(
        "Удалённая связка превышает допустимый размер (2 МБ)",
        "bundleTooLarge",
        413,
      )
    }
  }

  if (!response.body) {
    const text = await response.text()
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new ChatbotXException(
        "Удалённая связка превышает допустимый размер (2 МБ)",
        "bundleTooLarge",
        413,
      )
    }
    return text
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      if (value) {
        totalBytes += value.byteLength
        if (totalBytes > maxBytes) {
          await reader.cancel()
          throw new ChatbotXException(
            "Удалённая связка превышает допустимый размер (2 МБ)",
            "bundleTooLarge",
            413,
          )
        }
        chunks.push(value)
      }
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }

  return new TextDecoder("utf-8").decode(merged)
}

export async function fetchCommunityBundleFromUrl(
  urlStr: string,
): Promise<ParsedCommunityBundle> {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(urlStr.trim())
  } catch {
    throw new ChatbotXException(
      "Некорректная ссылка на шаблон FreeFunnel",
      "bundleInvalidShareUrl",
      400,
    )
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new ChatbotXException(
      "Поддерживаются только ссылки http:// и https://",
      "bundleInvalidShareUrl",
      400,
    )
  }

  const pathMatch = PUBLIC_SHARE_PATH_RE.exec(parsedUrl.pathname)
  const shareToken = pathMatch?.[1]
  if (!(shareToken && SHARE_TOKEN_RE.test(shareToken))) {
    throw new ChatbotXException(
      "Ссылка должна вести на страницу шаблона вида https://сервер/t/<токен>",
      "bundleInvalidShareUrl",
      400,
    )
  }

  const endpointUrl = `${parsedUrl.origin}/api/public/templates/${shareToken}`

  try {
    await assertPublicUrl(endpointUrl, "Template share URL")
  } catch {
    throw new ChatbotXException(
      "Запрос к локальному или внутреннему сетевому адресу заблокирован защитой SSRF",
      "ssrfBlocked",
      400,
    )
  }

  let response: Response
  try {
    response = await fetch(endpointUrl, {
      method: "GET",
      headers: { accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(REMOTE_FETCH_TIMEOUT_MS),
    })
  } catch {
    throw new ChatbotXException(
      "Не удалось подключиться к серверу шаблона (таймаут, редирект или ошибка сети)",
      "bundleRemoteFetchFailed",
      502,
    )
  }

  if (response.status === 404) {
    throw new ChatbotXException(
      "Шаблон по этой ссылке не найден или владелец отключил публичный доступ",
      "notFound",
      404,
    )
  }

  if (!response.ok) {
    throw new ChatbotXException(
      `Удалённый сервер вернул ошибку (${response.status}) при загрузке шаблона`,
      "bundleRemoteFetchFailed",
      502,
    )
  }

  const rawBody = await readBoundedResponseText(response, MAX_INFLATED_BYTES)
  return parseCommunityBundleInput(rawBody)
}

/**
 * Discovers workspace-owned Tags, Custom Fields, AI Agents, AI Functions,
 * Triggers, and sub-Flows referenced inside the selected flows so exporting a
 * flow selection automatically bundles its dependencies without manual picks.
 */
const enrichFlowSelectionWithDependencies = async (
  workspaceId: string,
  initialFlowIds: string[],
  firstPassPayload: TemplateExport,
): Promise<{ selection: TemplateSelection; hasExtraDependencies: boolean }> => {
  const candidateTagIds = new Set<string>()
  const candidateCustomFieldIds = new Set<string>()
  const candidateAiAgentIds = new Set<string>()
  const candidateAiFunctionIds = new Set<string>()
  const candidateTriggerIds = new Set<string>()
  const candidateFlowIds = new Set<string>(initialFlowIds)

  for (const flow of firstPassPayload.resources.flows) {
    const refs = collectFlowReferenceWarnings({
      name: flow.name,
      active: flow.active,
      enableInInbox: flow.enableInInbox,
      startNodeId: flow.startNodeId,
      nodes: flow.nodes,
      edges: flow.edges,
    })

    for (const ref of refs) {
      if (!isNumericId(ref.value)) {
        continue
      }
      switch (ref.entityKind) {
        case "tag":
          candidateTagIds.add(ref.value)
          break
        case "customField":
          candidateCustomFieldIds.add(ref.value)
          break
        case "aiAgent":
          candidateAiAgentIds.add(ref.value)
          break
        case "aiFunction":
          candidateAiFunctionIds.add(ref.value)
          break
        case "trigger":
          candidateTriggerIds.add(ref.value)
          break
        case "flow":
          candidateFlowIds.add(ref.value)
          break
        default:
          break
      }
    }
  }

  const [
    verifiedTagRows,
    verifiedCustomFieldRows,
    verifiedAiAgentIds,
    verifiedAiFunctionIds,
    verifiedTriggerIds,
    verifiedFlowIds,
  ] = await Promise.all([
    candidateTagIds.size > 0
      ? db.query.tagModel.findMany({
          where: {
            workspaceId,
            deletedAt: { isNull: true as const },
            id: { in: [...candidateTagIds] },
          },
          columns: { id: true },
        })
      : Promise.resolve([]),
    candidateCustomFieldIds.size > 0
      ? db.query.customFieldModel.findMany({
          where: {
            workspaceId,
            id: { in: [...candidateCustomFieldIds] },
          },
          columns: { id: true },
        })
      : Promise.resolve([]),
    candidateAiAgentIds.size > 0
      ? templateAdapterRegistry.aiAgents.collector.verifyOwnership(
          workspaceId,
          [...candidateAiAgentIds],
        )
      : Promise.resolve([]),
    candidateAiFunctionIds.size > 0
      ? templateAdapterRegistry.aiFunctions.collector.verifyOwnership(
          workspaceId,
          [...candidateAiFunctionIds],
        )
      : Promise.resolve([]),
    candidateTriggerIds.size > 0
      ? templateAdapterRegistry.triggers.collector.verifyOwnership(
          workspaceId,
          [...candidateTriggerIds],
        )
      : Promise.resolve([]),
    candidateFlowIds.size > initialFlowIds.length
      ? templateAdapterRegistry.flows.collector.verifyOwnership(workspaceId, [
          ...candidateFlowIds,
        ])
      : Promise.resolve(initialFlowIds),
  ])

  const tagIds = verifiedTagRows.map((row) => row.id)
  const customFieldIds = verifiedCustomFieldRows.map((row) => row.id)

  const hasExtraDependencies =
    tagIds.length > 0 ||
    customFieldIds.length > 0 ||
    verifiedAiAgentIds.length > 0 ||
    verifiedAiFunctionIds.length > 0 ||
    verifiedTriggerIds.length > 0 ||
    verifiedFlowIds.length > initialFlowIds.length

  const selection: TemplateSelection = {
    flows: { mode: "ids", ids: verifiedFlowIds },
    ...(tagIds.length > 0 ? { tags: { mode: "ids", ids: tagIds } } : {}),
    ...(customFieldIds.length > 0
      ? { customFields: { mode: "ids", ids: customFieldIds } }
      : {}),
    ...(verifiedAiAgentIds.length > 0
      ? { aiAgents: { mode: "ids", ids: verifiedAiAgentIds } }
      : {}),
    ...(verifiedAiFunctionIds.length > 0
      ? { aiFunctions: { mode: "ids", ids: verifiedAiFunctionIds } }
      : {}),
    ...(verifiedTriggerIds.length > 0
      ? { triggers: { mode: "ids", ids: verifiedTriggerIds } }
      : {}),
  }

  return { selection, hasExtraDependencies }
}

const normalizeSlugHint = (raw: string): string => {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(NON_SLUG_CHARS_RE, "-")
    .replace(MULTI_HYPHEN_RE, "-")
    .replace(EDGE_HYPHEN_RE, "")
    .slice(0, 80)
    .replace(EDGE_HYPHEN_RE, "")

  if (cleaned.length < 2) {
    return "landing"
  }
  return cleaned
}

const generateRandomSlugSuffix = (length = 5): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  let out = ""
  for (const byte of bytes) {
    out += SLUG_ALPHABET[byte % SLUG_ALPHABET.length]
  }
  return out
}

const resolveAvailableMiniLandingSlug = async (
  slugHint: string,
): Promise<string> => {
  const baseSlug = normalizeSlugHint(slugHint)

  const [existing] = await db
    .select({ id: funnelLeadFormModel.id })
    .from(funnelLeadFormModel)
    .where(eq(funnelLeadFormModel.slug, baseSlug))
    .limit(1)

  if (!existing) {
    return baseSlug
  }

  for (let attempt = 0; attempt < 6; attempt++) {
    const suffix = generateRandomSlugSuffix(5)
    const candidate = `${baseSlug.slice(0, 73).replace(EDGE_HYPHEN_RE, "")}-${suffix}`
    const [collision] = await db
      .select({ id: funnelLeadFormModel.id })
      .from(funnelLeadFormModel)
      .where(eq(funnelLeadFormModel.slug, candidate))
      .limit(1)
    if (!collision) {
      return candidate
    }
  }

  return `${baseSlug.slice(0, 68).replace(EDGE_HYPHEN_RE, "")}-${generateRandomSlugSuffix(8)}`
}

export async function exportWorkspaceBundle(input: {
  workspaceId: string
  tenantId?: string
  name: string
  description?: string
  authorName?: string
  tags?: string[]
  flowIds: string[]
  miniLandingIds: string[]
}): Promise<ExportCommunityBundleResult> {
  const uniqueFlowIds = [...new Set(input.flowIds)]
  const uniqueMiniLandingIds = [...new Set(input.miniLandingIds)]

  if (uniqueFlowIds.length === 0 && uniqueMiniLandingIds.length === 0) {
    throw new ChatbotXException(
      "Выберите хотя бы один сценарий или мини-лендинг для создания связки",
      "bundleEmptySelection",
      400,
    )
  }

  const tenantId =
    input.tenantId ??
    (
      await workspaceService.findOrFail({
        where: { id: input.workspaceId },
      })
    ).tenantId

  let templatePayload: TemplateExport | undefined
  if (uniqueFlowIds.length > 0) {
    const firstPass = await buildTemplateSnapshot({
      workspaceId: input.workspaceId,
      tenantId,
      selection: {
        flows: { mode: "ids", ids: uniqueFlowIds },
      },
    })

    const { selection, hasExtraDependencies } =
      await enrichFlowSelectionWithDependencies(
        input.workspaceId,
        uniqueFlowIds,
        firstPass.payload,
      )

    const finalSnapshot = hasExtraDependencies
      ? await buildTemplateSnapshot({
          workspaceId: input.workspaceId,
          tenantId,
          selection,
        })
      : firstPass

    templatePayload = redactTemplateSource(finalSnapshot.payload)
  }

  let miniLandings: CommunityBundleMiniLanding[] = []
  if (uniqueMiniLandingIds.length > 0) {
    const rows = await db
      .select({
        id: funnelLeadFormModel.id,
        name: funnelLeadFormModel.name,
        slug: funnelLeadFormModel.slug,
        miniLandingConfig: funnelLeadFormModel.miniLandingConfig,
      })
      .from(funnelLeadFormModel)
      .where(
        and(
          eq(funnelLeadFormModel.workspaceId, input.workspaceId),
          eq(funnelLeadFormModel.kind, "mini_landing"),
          inArray(funnelLeadFormModel.id, uniqueMiniLandingIds),
        ),
      )

    if (rows.length !== uniqueMiniLandingIds.length) {
      throw templateSaveValidationException()
    }

    const rowById = new Map(rows.map((row) => [row.id, row]))
    miniLandings = uniqueMiniLandingIds.flatMap((id) => {
      const row = rowById.get(id)
      if (!row) {
        return []
      }
      return [
        {
          name: row.name.trim().slice(0, 140) || "Мини-лендинг",
          slugHint: normalizeSlugHint(row.slug),
          config: miniLandingConfigSchema.parse(row.miniLandingConfig ?? {}),
        },
      ]
    })
  }

  const bundle: FreeFunnelCommunityBundle = communityBundleSchema.parse({
    format: "freefunnel-bundle",
    version: 1,
    exportedAt: new Date().toISOString(),
    meta: {
      name: input.name,
      description: input.description ?? "",
      authorName: input.authorName ?? "",
      tags: input.tags ?? [],
    },
    ...(templatePayload ? { templatePayload } : {}),
    miniLandings,
  })

  const code = encodeCommunityBundleCode(bundle)
  const jsonString = JSON.stringify(bundle, null, 2)
  const summary = buildBundleSummary(bundle, templatePayload ?? null)

  return { bundle, code, jsonString, summary }
}

export async function exportFromSavedTemplate(input: {
  templateId: string
  workspaceId: string
}): Promise<ExportCommunityBundleResult> {
  const row = await templateService.findByIdOrFail({
    workspaceId: input.workspaceId,
    templateId: input.templateId,
  })

  const parsedPayload = parseTemplateExport(row.payload)
  if (!parsedPayload.ok) {
    throw new ChatbotXException(
      `Сохранённый шаблон несовместим с текущим форматом экспорта: ${parsedPayload.reason}`,
      "templatePayloadIncompatible",
      400,
    )
  }

  const cleanPayload = redactTemplateSource(parsedPayload.data)
  const bundle: FreeFunnelCommunityBundle = communityBundleSchema.parse({
    format: "freefunnel-bundle",
    version: 1,
    exportedAt: row.updatedAt.toISOString(),
    meta: {
      name: row.name.trim().slice(0, 160),
      description: (row.description ?? "").trim().slice(0, 2000),
      authorName: (row.publisherName ?? "").trim().slice(0, 120),
      tags: [],
    },
    templatePayload: cleanPayload,
    miniLandings: [],
  })

  const code = encodeCommunityBundleCode(bundle)
  const jsonString = JSON.stringify(bundle, null, 2)
  const summary = buildBundleSummary(bundle, cleanPayload)

  return { bundle, code, jsonString, summary }
}

export async function buildPublicBundleForShareToken(
  shareToken: string,
): Promise<{
  bundle: FreeFunnelCommunityBundle
  code: string
  summary: CommunityBundleSummary
} | null> {
  if (!SHARE_TOKEN_RE.test(shareToken)) {
    return null
  }

  const row = await db.query.templateModel.findFirst({
    where: {
      shareToken,
      deletedAt: { isNull: true as const },
    },
  })

  if (!row?.shareEnabled) {
    return null
  }

  if (row.shareExpiresAt && row.shareExpiresAt.getTime() < Date.now()) {
    return null
  }

  const parsedPayload = parseTemplateExport(row.payload)
  if (!parsedPayload.ok) {
    return null
  }

  const cleanPayload = redactTemplateSource(parsedPayload.data)
  const bundle: FreeFunnelCommunityBundle = communityBundleSchema.parse({
    format: "freefunnel-bundle",
    version: 1,
    exportedAt: row.updatedAt.toISOString(),
    meta: {
      name: row.name.trim().slice(0, 160),
      description: (row.description ?? "").trim().slice(0, 2000),
      authorName: (row.publisherName ?? "").trim().slice(0, 120),
      tags: [],
    },
    templatePayload: cleanPayload,
    miniLandings: [],
  })

  const code = encodeCommunityBundleCode(bundle)
  const summary = buildBundleSummary(bundle, cleanPayload)

  return { bundle, code, summary }
}

export async function resolveCommunityBundleSource(
  rawCodeOrJsonOrUrl: string,
): Promise<ParsedCommunityBundle> {
  const trimmed = rawCodeOrJsonOrUrl.trim()
  if (HTTP_URL_PREFIX_RE.test(trimmed)) {
    return await fetchCommunityBundleFromUrl(trimmed)
  }
  return parseCommunityBundleInput(rawCodeOrJsonOrUrl)
}

export async function importCommunityBundle(input: {
  workspaceId: string
  installedBy?: string | null
  rawCodeOrJsonOrUrl: string
}): Promise<ImportCommunityBundleResult> {
  await workspaceService.findOrFail({
    where: { id: input.workspaceId },
  })

  const { bundle, parsedTemplate, summary } =
    await resolveCommunityBundleSource(input.rawCodeOrJsonOrUrl)

  if (!parsedTemplate && bundle.miniLandings.length === 0) {
    throw new ChatbotXException(
      "Связка не содержит ни сценариев, ни мини-лендингов для установки",
      "bundleEmpty",
      400,
    )
  }

  let installedFlowIds: string[] = []
  let warningsCount = 0

  if (parsedTemplate) {
    const safeSourceWorkspaceId = isNumericId(parsedTemplate.source.workspaceId)
      ? parsedTemplate.source.workspaceId
      : "0"

    const [installation] = await db
      .insert(templateInstallationModel)
      .values({
        id: createId(),
        workspaceId: input.workspaceId,
        templateId: null,
        templateName: bundle.meta.name,
        sourceWorkspaceId: safeSourceWorkspaceId,
        formatVersion: parsedTemplate.formatVersion,
        status: "pending",
        permissions: { allowEdit: true, allowDelete: true },
        autoUpdate: false,
        installedBy: input.installedBy ?? null,
      })
      .returning()

    await templateInstallService.run({
      installationId: installation.id,
      workspaceId: input.workspaceId,
      payload: parsedTemplate,
      templateName: bundle.meta.name,
      createInstallFolder: false,
    })

    const [installedFlowRows, finishedInstallation] = await Promise.all([
      db.query.templateInstalledResourceModel.findMany({
        where: {
          installationId: installation.id,
          workspaceId: input.workspaceId,
          category: "flows",
          resourceKind: "flow",
          wasExisting: false,
        },
        columns: {
          resourceId: true,
          sourceResourceId: true,
        },
      }),
      db.query.templateInstallationModel.findFirst({
        where: { id: installation.id },
        columns: { warningCount: true },
      }),
    ])

    const flowBySourceId = new Map(
      installedFlowRows.map((row) => [row.sourceResourceId, row.resourceId]),
    )
    const orderedFlowIds = parsedTemplate.resources.flows
      .map((entry) => flowBySourceId.get(entry.sourceId))
      .filter((id): id is string => Boolean(id))

    installedFlowIds =
      orderedFlowIds.length > 0
        ? orderedFlowIds
        : installedFlowRows.map((row) => row.resourceId)
    warningsCount = finishedInstallation?.warningCount ?? 0
  }

  const createdMiniLandings: Array<{ id: string; name: string; slug: string }> =
    []
  let strippedScripts = false

  if (bundle.miniLandings.length > 0) {
    const inboxesRes = await inboxService.listAllConnectedByWorkspace({
      workspaceId: input.workspaceId,
    })
    const tgInbox = inboxesRes.data.find(
      (inbox) => inbox.channel === "telegram",
    )
    const maxInbox = inboxesRes.data.find((inbox) => inbox.channel === "max")
    const primaryWelcomeFlowId = installedFlowIds[0] ?? null

    for (const entry of bundle.miniLandings) {
      const { config: sanitizedConfig, strippedExecutableCode } =
        sanitizeMiniLandingForCommunityImport(entry.config)

      if (strippedExecutableCode) {
        strippedScripts = true
      }

      let createdForm: { id: string; name: string; slug: string } | null = null
      for (let attempt = 0; attempt < 3; attempt++) {
        const candidateSlug =
          attempt === 0
            ? await resolveAvailableMiniLandingSlug(entry.slugHint)
            : `${normalizeSlugHint(entry.slugHint).slice(0, 72).replace(EDGE_HYPHEN_RE, "")}-${generateRandomSlugSuffix(6)}`

        try {
          const created = await funnelLeadService.createForm({
            workspaceId: input.workspaceId,
            data: {
              name: entry.name,
              slug: candidateSlug,
              kind: "mini_landing",
              allowedOrigins: [],
              miniLandingConfig: sanitizedConfig,
              telegramInboxId: tgInbox?.id ?? null,
              maxInboxId: maxInbox?.id ?? null,
              welcomeFlowTelegramId: primaryWelcomeFlowId,
              welcomeFlowMaxId: primaryWelcomeFlowId,
              metrikaGoalLead: "ff_site_lead",
              metrikaGoalBot: "ff_bot_registered",
              googleSheetTab: "Лиды",
            },
          })
          createdForm = {
            id: created.id,
            name: created.name,
            slug: created.slug,
          }
          break
        } catch (error) {
          const isSlugConflict =
            error instanceof ChatbotXException && error.code === "conflict"
          if (!isSlugConflict || attempt === 2) {
            throw error
          }
        }
      }

      if (createdForm) {
        createdMiniLandings.push(createdForm)
      }
    }
  }

  return {
    summary,
    installedFlowsCount: installedFlowIds.length,
    installedFlowIds,
    createdMiniLandings,
    strippedScripts,
    warningsCount,
  }
}

export const communityBundleService = {
  encodeCode: encodeCommunityBundleCode,
  parseInput: parseCommunityBundleInput,
  fetchFromUrl: fetchCommunityBundleFromUrl,
  resolveSource: resolveCommunityBundleSource,
  exportWorkspaceBundle,
  exportFromSavedTemplate,
  buildPublicBundleForShareToken,
  importBundle: importCommunityBundle,
}
