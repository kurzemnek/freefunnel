import { lookup } from "node:dns/promises"
import { rescue, TelegramAPIException } from "../exception"
import {
  createTelegramClient,
  extractTelegramTransport,
  resolveTelegramApiOrigin,
} from "../lib/http-client"
import { logger } from "../lib/logger"
import { verifyTelegramWebhookSecret } from "../lib/webhook-auth"
import type {
  TelegramApiResponse,
  TelegramAuthValue,
  TelegramBotInfo,
  TelegramChatMember,
  TelegramGetFileResponse,
  TelegramSendAudioRequest,
  TelegramSendChatActionRequest,
  TelegramSendDocumentRequest,
  TelegramSendMediaGroupRequest,
  TelegramSendMessageRequest,
  TelegramSendPhotoRequest,
  TelegramSendVideoRequest,
  TelegramTransportOptions,
} from "../schema"

const TELEGRAM_WEBHOOK_ALLOWED_UPDATES = [
  "message",
  "callback_query",
  "my_chat_member",
] as const

const URL_FETCH_FAILURE_PATTERNS = [
  "failed to get http url content",
  "wrong type of the web page content",
  "webpage_curl_failed",
  "webpage_media_empty",
]

const MAX_MEDIA_DOWNLOAD_BYTES = 25 * 1024 * 1024
const MEDIA_FETCH_TIMEOUT_MS = 30_000
const TRAILING_SLASH_RE = /\/+$/
const LEADING_AND_TRAILING_SLASH_RE = /^\/+|\/+$/g
const ENCODED_TRAVERSAL_RE = /%2e|%2f|%5c/i

const BLOCKED_INTERNAL_HOSTNAMES = new Set([
  "postgres",
  "redis",
  "filesystem",
  "realtime",
  "mcp-server",
  "javascript-executor",
  "builder",
  "worker",
  "gateway",
  "mailhog",
  "localhost",
  "localhost.localdomain",
])

const BLOCKED_IPV4_RANGES: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
]

const IPV4_RE =
  /^(25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)){3}$/

const ipv4ToInt = (ip: string): number =>
  ip
    .split(".")
    .reduce((acc, octet) => acc * 256 + Number.parseInt(octet, 10), 0)

const isBlockedIpv4 = (ip: string): boolean =>
  BLOCKED_IPV4_RANGES.some(([range, prefixLength]) => {
    const blockSize = 2 ** (32 - prefixLength)
    const start = Math.floor(ipv4ToInt(range) / blockSize) * blockSize
    const val = ipv4ToInt(ip)
    return val >= start && val < start + blockSize
  })

const canonicalizeIpv6 = (value: string): string | null => {
  const bare = value.replace(/^\[|\]$/g, "").trim()
  if (!bare.includes(":") || bare.includes("%")) {
    return null
  }
  try {
    return new URL(`http://[${bare}]`).hostname
      .replace(/^\[|\]$/g, "")
      .toLowerCase()
  } catch {
    return null
  }
}

const isBlockedIpv6 = (ip: string): boolean => {
  const canonical = canonicalizeIpv6(ip)
  if (!canonical || canonical === "::1" || canonical === "::") {
    return true
  }
  const firstGroup = Number.parseInt(canonical.split(":")[0] || "0", 16)
  if (Number.isNaN(firstGroup)) {
    return true
  }
  if (
    (firstGroup >= 0xfc_00 && firstGroup <= 0xfd_ff) ||
    (firstGroup >= 0xfe_80 && firstGroup <= 0xfe_bf) ||
    (firstGroup >= 0xff_00 && firstGroup <= 0xff_ff)
  ) {
    return true
  }
  if (
    canonical.startsWith("::ffff:") ||
    canonical.startsWith("0:0:0:0:0:ffff:") ||
    canonical.startsWith("64:ff9b:")
  ) {
    const groups = canonical.split(":")
    const last = groups.at(-1)
    const secondLast = groups.at(-2)
    if (!(last && secondLast) || last.length > 4 || secondLast.length > 4) {
      return true
    }
    const highBits = Number.parseInt(secondLast || "0", 16)
    const lowBits = Number.parseInt(last, 16)
    if (Number.isNaN(highBits) || Number.isNaN(lowBits)) {
      return true
    }
    const embedded = [
      Math.floor(highBits / 256) % 256,
      highBits % 256,
      Math.floor(lowBits / 256) % 256,
      lowBits % 256,
    ].join(".")
    return isBlockedIpv4(embedded)
  }
  return false
}

const isBlockedIp = (ip: string): boolean => {
  if (IPV4_RE.test(ip)) {
    return isBlockedIpv4(ip)
  }
  if (canonicalizeIpv6(ip) !== null) {
    return isBlockedIpv6(ip)
  }
  return true
}

const getConfiguredStorageBases = (): string[] => {
  const bases: string[] = []
  const publicStorage = process.env.NEXT_PUBLIC_STORAGE_URL?.trim()
  if (publicStorage) {
    bases.push(`${publicStorage.replace(TRAILING_SLASH_RE, "")}/`)
  }
  const s3Bucket = (process.env.S3_BUCKET?.trim() || "freefunnel").replace(
    LEADING_AND_TRAILING_SLASH_RE,
    "",
  )
  const s3Endpoint = process.env.S3_ENDPOINT?.trim()
  if (s3Endpoint) {
    bases.push(`${s3Endpoint.replace(TRAILING_SLASH_RE, "")}/${s3Bucket}/`)
  }
  bases.push(`http://filesystem:9000/${s3Bucket}/`)
  return bases
}

const isConfiguredStorageUrl = (rawUrl: string): boolean => {
  if (
    !rawUrl ||
    rawUrl.includes("..") ||
    rawUrl.includes("\\") ||
    ENCODED_TRAVERSAL_RE.test(rawUrl)
  ) {
    return false
  }

  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }

  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.username ||
    parsed.password
  ) {
    return false
  }

  try {
    const decodedPath = decodeURIComponent(parsed.pathname)
    if (decodedPath.includes("..") || decodedPath.includes("\\")) {
      return false
    }
  } catch {
    return false
  }

  for (const rawBase of getConfiguredStorageBases()) {
    try {
      const baseParsed = new URL(rawBase)
      if (
        rawUrl.startsWith(baseParsed.toString()) &&
        parsed.origin === baseParsed.origin &&
        parsed.pathname.startsWith(baseParsed.pathname) &&
        parsed.pathname.length > baseParsed.pathname.length
      ) {
        return true
      }
    } catch {
      // Ignore malformed env base
    }
  }

  return false
}

const shouldUploadMultipartDirectly = (rawUrl: string): boolean =>
  isConfiguredStorageUrl(rawUrl)

const assertSafeExternalMediaUrl = async (rawUrl: string): Promise<void> => {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new TelegramAPIException("Invalid media URL", 400)
  }

  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.username ||
    parsed.password
  ) {
    throw new TelegramAPIException("Disallowed media URL protocol", 400)
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (
    !hostname ||
    hostname.includes("%") ||
    BLOCKED_INTERNAL_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new TelegramAPIException(
      "Media URL points to a disallowed internal host",
      400,
    )
  }

  if (IPV4_RE.test(hostname) || canonicalizeIpv6(hostname) !== null) {
    if (isBlockedIp(hostname)) {
      throw new TelegramAPIException(
        "Media URL points to a disallowed private IP",
        400,
      )
    }
    return
  }

  if (!hostname.includes(".")) {
    throw new TelegramAPIException(
      "Media URL points to a disallowed single-label host",
      400,
    )
  }

  let records: Array<{ address: string; family: number }>
  try {
    records = await lookup(hostname, { all: true, verbatim: true })
  } catch {
    throw new TelegramAPIException("Failed to resolve media URL hostname", 400)
  }

  if (
    records.length === 0 ||
    records.some((record) => isBlockedIp(record.address))
  ) {
    throw new TelegramAPIException(
      "Media URL resolved to a disallowed address",
      400,
    )
  }
}

const isTelegramUrlFetchFailure = (error: unknown): boolean => {
  if (!(error instanceof TelegramAPIException)) {
    return false
  }
  if (error.httpStatusCode !== 400) {
    return false
  }
  const lower = error.message.toLowerCase()
  return URL_FETCH_FAILURE_PATTERNS.some((p) => lower.includes(p))
}

const guessFilenameFromUrl = (rawUrl: string, fallback: string): string => {
  try {
    const pathname = new URL(rawUrl).pathname
    const last = pathname.split("/").pop()?.trim()
    return last && last.length <= 120 ? last : fallback
  } catch {
    return fallback
  }
}

const readResponseWithByteCap = async (
  response: Response,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> => {
  const contentLength = Number.parseInt(
    response.headers.get("content-length") ?? "",
    10,
  )
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    await response.body?.cancel().catch(() => undefined)
    throw new TelegramAPIException("Media file exceeds 25 MiB limit", 413)
  }

  if (!response.body) {
    return new Uint8Array(new ArrayBuffer(0))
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
          await reader.cancel().catch(() => undefined)
          throw new TelegramAPIException("Media file exceeds 25 MiB limit", 413)
        }
        chunks.push(value)
      }
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(new ArrayBuffer(totalBytes))
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged
}

const downloadMediaBlob = async (
  rawUrl: string,
  defaultMime: string,
  defaultFilename: string,
): Promise<{ blob: Blob; filename: string }> => {
  if (!isConfiguredStorageUrl(rawUrl)) {
    await assertSafeExternalMediaUrl(rawUrl)
  }

  const response = await fetch(rawUrl, {
    redirect: "error",
    signal: AbortSignal.timeout(MEDIA_FETCH_TIMEOUT_MS),
  })
  if (!response.ok) {
    throw new TelegramAPIException(
      `Failed to fetch media for multipart upload (${response.status})`,
      response.status,
    )
  }
  const bytes = await readResponseWithByteCap(
    response,
    MAX_MEDIA_DOWNLOAD_BYTES,
  )
  const mime =
    response.headers.get("content-type")?.split(";")[0]?.trim() || defaultMime
  return {
    blob: new Blob([bytes], { type: mime }),
    filename: guessFilenameFromUrl(rawUrl, defaultFilename),
  }
}

export const sendTelegramMessage = (
  auth: TelegramAuthValue,
  payload: TelegramSendMessageRequest,
): Promise<number> =>
  rescue("sendMessage", async () => {
    const client = createTelegramClient(
      auth.secretText,
      extractTelegramTransport(auth),
    )
    const response = await client.post<
      TelegramApiResponse<{ message_id: number }>
    >("sendMessage", { json: payload })
    return response.result.message_id
  })

const sendTelegramPhotoMultipart = async (
  auth: TelegramAuthValue,
  payload: TelegramSendPhotoRequest,
): Promise<number> => {
  const client = createTelegramClient(
    auth.secretText,
    extractTelegramTransport(auth),
  )
  const { blob, filename } = await downloadMediaBlob(
    payload.photo,
    "image/jpeg",
    "photo.jpg",
  )
  const form = new FormData()
  form.set("chat_id", String(payload.chat_id))
  form.set("photo", blob, filename)
  if (payload.caption) {
    form.set("caption", payload.caption)
  }
  if (payload.parse_mode) {
    form.set("parse_mode", payload.parse_mode)
  }
  if (payload.reply_markup) {
    form.set("reply_markup", JSON.stringify(payload.reply_markup))
  }
  const response = await client.post<
    TelegramApiResponse<{ message_id: number }>
  >("sendPhoto", { body: form })
  return response.result.message_id
}

export const sendTelegramPhoto = async (
  auth: TelegramAuthValue,
  payload: TelegramSendPhotoRequest,
): Promise<number> => {
  if (shouldUploadMultipartDirectly(payload.photo)) {
    return await rescue("sendPhoto", () =>
      sendTelegramPhotoMultipart(auth, payload),
    )
  }
  try {
    return await rescue("sendPhoto", async () => {
      const client = createTelegramClient(
        auth.secretText,
        extractTelegramTransport(auth),
      )
      const response = await client.post<
        TelegramApiResponse<{ message_id: number }>
      >("sendPhoto", { json: payload })
      return response.result.message_id
    })
  } catch (error) {
    if (!isTelegramUrlFetchFailure(error)) {
      throw error
    }
    return await rescue("sendPhoto", () =>
      sendTelegramPhotoMultipart(auth, payload),
    )
  }
}

export const sendTelegramMediaGroup = (
  auth: TelegramAuthValue,
  payload: TelegramSendMediaGroupRequest,
): Promise<number[]> =>
  rescue("sendMediaGroup", async () => {
    const client = createTelegramClient(
      auth.secretText,
      extractTelegramTransport(auth),
    )
    const response = await client.post<
      TelegramApiResponse<Array<{ message_id: number }>>
    >("sendMediaGroup", { json: payload })
    return response.result.map((message) => message.message_id)
  })

const sendTelegramDocumentMultipart = async (
  auth: TelegramAuthValue,
  payload: TelegramSendDocumentRequest,
): Promise<number> => {
  const client = createTelegramClient(
    auth.secretText,
    extractTelegramTransport(auth),
  )
  const { blob, filename } = await downloadMediaBlob(
    payload.document,
    "application/octet-stream",
    "document.pdf",
  )
  const form = new FormData()
  form.set("chat_id", String(payload.chat_id))
  form.set("document", blob, filename)
  if (payload.caption) {
    form.set("caption", payload.caption)
  }
  if (payload.reply_markup) {
    form.set("reply_markup", JSON.stringify(payload.reply_markup))
  }
  const response = await client.post<
    TelegramApiResponse<{ message_id: number }>
  >("sendDocument", { body: form })
  return response.result.message_id
}

export const sendTelegramDocument = async (
  auth: TelegramAuthValue,
  payload: TelegramSendDocumentRequest,
): Promise<number> => {
  if (shouldUploadMultipartDirectly(payload.document)) {
    return await rescue("sendDocument", () =>
      sendTelegramDocumentMultipart(auth, payload),
    )
  }
  try {
    return await rescue("sendDocument", async () => {
      const client = createTelegramClient(
        auth.secretText,
        extractTelegramTransport(auth),
      )
      const response = await client.post<
        TelegramApiResponse<{ message_id: number }>
      >("sendDocument", { json: payload })
      return response.result.message_id
    })
  } catch (error) {
    if (!isTelegramUrlFetchFailure(error)) {
      throw error
    }
    return await rescue("sendDocument", () =>
      sendTelegramDocumentMultipart(auth, payload),
    )
  }
}

export const sendTelegramAudio = (
  auth: TelegramAuthValue,
  payload: TelegramSendAudioRequest,
): Promise<number> =>
  rescue("sendAudio", async () => {
    const client = createTelegramClient(
      auth.secretText,
      extractTelegramTransport(auth),
    )
    const response = await client.post<
      TelegramApiResponse<{ message_id: number }>
    >("sendAudio", { json: payload })
    return response.result.message_id
  })

export const sendTelegramVideo = (
  auth: TelegramAuthValue,
  payload: TelegramSendVideoRequest,
): Promise<number> =>
  rescue("sendVideo", async () => {
    const client = createTelegramClient(
      auth.secretText,
      extractTelegramTransport(auth),
    )
    const response = await client.post<
      TelegramApiResponse<{ message_id: number }>
    >("sendVideo", { json: payload })
    return response.result.message_id
  })

export const sendChatAction = (
  auth: TelegramAuthValue,
  payload: TelegramSendChatActionRequest,
): Promise<void> =>
  rescue("sendChatAction", async () => {
    const client = createTelegramClient(
      auth.secretText,
      extractTelegramTransport(auth),
    )
    await client.post<TelegramApiResponse<unknown>>("sendChatAction", {
      json: payload,
    })
  })

export const answerCallbackQuery = (
  auth: TelegramAuthValue,
  callbackQueryId: string,
): Promise<void> =>
  rescue("answerCallbackQuery", async () => {
    const client = createTelegramClient(
      auth.secretText,
      extractTelegramTransport(auth),
    )
    await client.post<TelegramApiResponse<unknown>>("answerCallbackQuery", {
      json: { callback_query_id: callbackQueryId },
    })
  })

export const getMe = (auth: TelegramAuthValue): Promise<TelegramBotInfo> =>
  rescue("getMe", async () => {
    const client = createTelegramClient(
      auth.secretText,
      extractTelegramTransport(auth),
    )
    const response =
      await client.get<TelegramApiResponse<TelegramBotInfo>>("getMe")
    return response.result
  })

export const deleteWebhook = (
  botToken: string,
  transport?: TelegramTransportOptions,
): Promise<void> =>
  rescue("deleteWebhook", async () => {
    const client = createTelegramClient(botToken, transport)
    await client.post<TelegramApiResponse<boolean>>("deleteWebhook", {
      json: { drop_pending_updates: false },
    })
    logger.debug("Deleted Telegram webhook")
  })

export const setWebhook = (
  botToken: string,
  webhookUrl: string,
  secretToken?: string,
  transport?: TelegramTransportOptions,
): Promise<void> =>
  rescue("setWebhook", async () => {
    const client = createTelegramClient(botToken, transport)
    await client.post<TelegramApiResponse<boolean>>("setWebhook", {
      json: {
        url: webhookUrl,
        allowed_updates: [...TELEGRAM_WEBHOOK_ALLOWED_UPDATES],
        ...(secretToken ? { secret_token: secretToken } : {}),
      },
    })
  })

export const connect = ({
  botToken,
  proxyUrl,
  apiBaseUrl,
}: {
  botToken: string
} & TelegramTransportOptions): Promise<TelegramBotInfo> =>
  rescue("getMe", async () => {
    const client = createTelegramClient(botToken, { proxyUrl, apiBaseUrl })
    const response =
      await client.get<TelegramApiResponse<TelegramBotInfo>>("getMe")

    if (!response.ok) {
      throw new TelegramAPIException("Invalid bot token")
    }

    return response.result
  })

export const registerWebhook = ({
  botToken,
  webhookUrl,
  secretToken,
  proxyUrl,
  apiBaseUrl,
}: {
  botToken: string
  webhookUrl: string
  secretToken: string
} & TelegramTransportOptions): Promise<void> =>
  rescue("setWebhook", async () => {
    if (!verifyTelegramWebhookSecret(secretToken, secretToken)) {
      throw new TelegramAPIException("Invalid Telegram webhook secret")
    }
    const client = createTelegramClient(botToken, { proxyUrl, apiBaseUrl })
    await client.post<TelegramApiResponse<boolean>>("setWebhook", {
      json: {
        url: webhookUrl,
        secret_token: secretToken,
        allowed_updates: [...TELEGRAM_WEBHOOK_ALLOWED_UPDATES],
      },
    })
    logger.debug(`Registered Telegram webhook: ${webhookUrl}`)
  })

export const checkChannelMember = ({
  botToken,
  channelId,
  userId,
  proxyUrl,
  apiBaseUrl,
}: {
  botToken: string
  channelId: string
  userId: string
} & TelegramTransportOptions): Promise<{
  subscribed: boolean
  status: string
}> =>
  rescue("getChatMember", async () => {
    const client = createTelegramClient(botToken, { proxyUrl, apiBaseUrl })
    const response = await client.get<TelegramApiResponse<TelegramChatMember>>(
      "getChatMember",
      {
        searchParams: {
          chat_id: channelId,
          user_id: userId,
        },
      },
    )
    const member = response.result
    const subscribed =
      member.status === "creator" ||
      member.status === "administrator" ||
      member.status === "member" ||
      (member.status === "restricted" && member.is_member === true)
    return {
      subscribed,
      status: member.status,
    }
  })

export const getTelegramFileUrl = async (
  auth: TelegramAuthValue,
  fileId: string,
): Promise<string | undefined> => {
  try {
    return await rescue("getFile", async () => {
      const transport = extractTelegramTransport(auth)
      const client = createTelegramClient(auth.secretText, transport)
      const response = await client.get<
        TelegramApiResponse<TelegramGetFileResponse>
      >("getFile", { searchParams: { file_id: fileId } })
      const filePath = response.result.file_path
      if (!filePath) {
        return
      }
      const origin = resolveTelegramApiOrigin(transport)
      return `${origin}/file/bot${auth.secretText}/${filePath}`
    })
  } catch (error) {
    if (error instanceof TelegramAPIException && error.httpStatusCode === 404) {
      return
    }
    throw error
  }
}
