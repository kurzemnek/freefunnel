import { assertPublicUrl } from "../net/ssrf-guard"

const REQUEST_TIMEOUT_MS = 10_000
const TRAILING_SLASHES_RE = /\/+$/
const PROTOCOL_PREFIX_RE = /^https?:\/\//i
const BARE_SUBDOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i
const AMOCRM_HOST_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(amocrm\.ru|kommo\.com)$/i

export type CrmOutboundLeadPayload = {
  title: string
  name?: string | null
  phone?: string | null
  email?: string | null
  amount?: number | null
  currency?: string | null
  utmSource?: string | null
  utmMedium?: string | null
  utmCampaign?: string | null
  utmContent?: string | null
  utmTerm?: string | null
  comments?: string | null
}

export type CrmLeadDeliveryResult = {
  externalId: string
}

export function normalizeBitrix24EndpointUrl(rawWebhookUrl: string): string {
  const trimmed = rawWebhookUrl.trim()
  if (!trimmed) {
    throw new Error("Укажите URL входящего вебхука Битрикс24")
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error("Некорректный формат URL вебхука Битрикс24")
  }

  const cleanPathname = parsed.pathname.replace(TRAILING_SLASHES_RE, "")
  if (cleanPathname.endsWith("/crm.lead.add.json")) {
    return `${parsed.origin}${cleanPathname}`
  }
  if (cleanPathname.endsWith("/crm.lead.add")) {
    return `${parsed.origin}${cleanPathname}.json`
  }
  return `${parsed.origin}${cleanPathname}/crm.lead.add.json`
}

export function normalizeAmoCrmHostname(rawSubdomain: string): string {
  const cleaned = rawSubdomain
    .trim()
    .toLowerCase()
    .replace(PROTOCOL_PREFIX_RE, "")
    .replace(TRAILING_SLASHES_RE, "")

  if (!cleaned || cleaned.includes("/") || cleaned.includes(":")) {
    throw new Error(
      "Укажите корректный поддомен amoCRM (например company.amocrm.ru)",
    )
  }

  const candidate = BARE_SUBDOMAIN_RE.test(cleaned)
    ? `${cleaned}.amocrm.ru`
    : cleaned

  if (!AMOCRM_HOST_RE.test(candidate)) {
    throw new Error(
      "Разрешены только официальные домены *.amocrm.ru и *.kommo.com",
    )
  }

  return candidate
}

export async function sendBitrix24Lead(input: {
  webhookUrl: string
  lead: CrmOutboundLeadPayload
}): Promise<CrmLeadDeliveryResult> {
  const endpointUrl = normalizeBitrix24EndpointUrl(input.webhookUrl)
  await assertPublicUrl(endpointUrl, "Bitrix24 webhook URL")

  const parsed = new URL(endpointUrl)
  if (parsed.protocol !== "https:") {
    throw new Error("Вебхук Битрикс24 должен использовать протокол HTTPS")
  }

  const fields: Record<string, unknown> = {
    TITLE: input.lead.title,
  }
  if (input.lead.name?.trim()) {
    fields.NAME = input.lead.name.trim()
  }
  if (
    input.lead.amount !== undefined &&
    input.lead.amount !== null &&
    Number.isFinite(input.lead.amount)
  ) {
    fields.OPPORTUNITY = input.lead.amount
    fields.CURRENCY_ID = (input.lead.currency || "RUB").toUpperCase()
  }
  if (input.lead.phone?.trim()) {
    fields.PHONE = [{ VALUE: input.lead.phone.trim(), VALUE_TYPE: "WORK" }]
  }
  if (input.lead.email?.trim()) {
    fields.EMAIL = [{ VALUE: input.lead.email.trim(), VALUE_TYPE: "WORK" }]
  }
  if (input.lead.utmSource?.trim()) {
    fields.UTM_SOURCE = input.lead.utmSource.trim()
  }
  if (input.lead.utmMedium?.trim()) {
    fields.UTM_MEDIUM = input.lead.utmMedium.trim()
  }
  if (input.lead.utmCampaign?.trim()) {
    fields.UTM_CAMPAIGN = input.lead.utmCampaign.trim()
  }
  if (input.lead.utmContent?.trim()) {
    fields.UTM_CONTENT = input.lead.utmContent.trim()
  }
  if (input.lead.utmTerm?.trim()) {
    fields.UTM_TERM = input.lead.utmTerm.trim()
  }
  if (input.lead.comments?.trim()) {
    fields.COMMENTS = input.lead.comments.trim()
  }

  const response = await fetch(endpointUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ FIELDS: fields }),
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  let body: Record<string, unknown> = {}
  try {
    body = (await response.json()) as Record<string, unknown>
  } catch {
    // Non-JSON error response handled below
  }

  if (!response.ok || body.error) {
    let desc = `HTTP ${response.status}`
    if (typeof body.error_description === "string") {
      desc = body.error_description
    } else if (typeof body.error === "string") {
      desc = body.error
    }
    throw new Error(`Ошибка Битрикс24: ${desc}`)
  }

  const resultId = body.result
  if (resultId === undefined || resultId === null) {
    throw new Error("Битрикс24 не вернул идентификатор созданного лида")
  }

  return { externalId: String(resultId) }
}

export async function sendAmoCrmLead(input: {
  subdomain: string
  accessToken: string
  pipelineId?: number | null
  statusId?: number | null
  lead: CrmOutboundLeadPayload
}): Promise<CrmLeadDeliveryResult> {
  const token = input.accessToken.trim()
  if (!token) {
    throw new Error("Укажите долгосрочный Bearer-токен amoCRM")
  }

  const hostname = normalizeAmoCrmHostname(input.subdomain)
  const endpointUrl = `https://${hostname}/api/v4/leads/complex`
  await assertPublicUrl(endpointUrl, "amoCRM endpoint URL")

  const contactCustomFields: Record<string, unknown>[] = []
  if (input.lead.phone?.trim()) {
    contactCustomFields.push({
      field_code: "PHONE",
      values: [{ enum_code: "WORK", value: input.lead.phone.trim() }],
    })
  }
  if (input.lead.email?.trim()) {
    contactCustomFields.push({
      field_code: "EMAIL",
      values: [{ enum_code: "WORK", value: input.lead.email.trim() }],
    })
  }

  const leadObject: Record<string, unknown> = {
    name: input.lead.title,
    ...(input.lead.amount !== undefined &&
    input.lead.amount !== null &&
    Number.isFinite(input.lead.amount)
      ? { price: Math.round(input.lead.amount) }
      : {}),
    ...(input.pipelineId ? { pipeline_id: input.pipelineId } : {}),
    ...(input.statusId ? { status_id: input.statusId } : {}),
    _embedded: {
      contacts: [
        {
          name:
            input.lead.name?.trim() ||
            input.lead.phone?.trim() ||
            input.lead.email?.trim() ||
            "Клиент",
          ...(contactCustomFields.length > 0
            ? { custom_fields_values: contactCustomFields }
            : {}),
        },
      ],
    },
  }

  const response = await fetch(endpointUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify([leadObject]),
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  let parsedBody: unknown = null
  try {
    parsedBody = await response.json()
  } catch {
    // Handled below
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error(
        "Ошибка авторизации amoCRM (401): проверьте долгосрочный токен доступа",
      )
    }
    const errObj =
      parsedBody && typeof parsedBody === "object" && !Array.isArray(parsedBody)
        ? (parsedBody as Record<string, unknown>)
        : {}
    let detail = `HTTP ${response.status}`
    if (typeof errObj.detail === "string") {
      detail = errObj.detail
    } else if (typeof errObj.title === "string") {
      detail = errObj.title
    }
    throw new Error(`Ошибка amoCRM: ${detail}`)
  }

  const firstItem =
    Array.isArray(parsedBody) &&
    parsedBody[0] &&
    typeof parsedBody[0] === "object"
      ? (parsedBody[0] as Record<string, unknown>)
      : null

  if (!firstItem || firstItem.id === undefined || firstItem.id === null) {
    throw new Error("amoCRM не вернул идентификатор созданной сделки")
  }

  return { externalId: String(firstItem.id) }
}
