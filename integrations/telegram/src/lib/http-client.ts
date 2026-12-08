import { createProxiedFetch } from "@chatbotx.io/utils"
import ky, { type KyInstance } from "ky"
import { toTelegramAPIException } from "../exception"
import type { TelegramAuthValue, TelegramTransportOptions } from "../schema"

type GetOptions = {
  searchParams?: Record<string, string>
}

type PostOptions = {
  json?: unknown
  body?: FormData
}

const DEFAULT_TELEGRAM_API_ORIGIN = "https://api.telegram.org"
const TRAILING_SLASH_RE = /\/+$/

export const resolveTelegramApiOrigin = (
  transport?: TelegramTransportOptions,
): string => {
  const raw =
    transport?.apiBaseUrl?.trim() ||
    process.env.TELEGRAM_API_BASE_URL?.trim() ||
    DEFAULT_TELEGRAM_API_ORIGIN
  return raw.replace(TRAILING_SLASH_RE, "")
}

export const resolveTelegramProxyUrl = (
  transport?: TelegramTransportOptions,
): string | undefined => {
  const raw =
    transport?.proxyUrl?.trim() || process.env.TELEGRAM_PROXY_URL?.trim()
  return raw || undefined
}

export const extractTelegramTransport = (
  auth?: TelegramAuthValue | null,
): TelegramTransportOptions => ({
  proxyUrl:
    typeof auth?.metadata?.proxyUrl === "string"
      ? auth.metadata.proxyUrl
      : undefined,
  apiBaseUrl:
    typeof auth?.metadata?.apiBaseUrl === "string"
      ? auth.metadata.apiBaseUrl
      : undefined,
})

function extractProxySecrets(proxyUrl: string | undefined): string[] {
  if (!proxyUrl) {
    return []
  }
  const secrets = [proxyUrl]
  try {
    const parsed = new URL(proxyUrl)
    if (parsed.password) {
      secrets.push(parsed.password)
      secrets.push(decodeURIComponent(parsed.password))
    }
  } catch {
    // Ignore malformed proxy URL here; createProxiedFetch validates it
  }
  return secrets
}

class TelegramHttpClient {
  private readonly client: KyInstance
  private readonly botToken: string
  private readonly extraSecrets: string[]

  constructor(botToken: string, transport?: TelegramTransportOptions) {
    this.botToken = botToken
    const origin = resolveTelegramApiOrigin(transport)
    const proxyUrl = resolveTelegramProxyUrl(transport)
    this.extraSecrets = extractProxySecrets(proxyUrl)
    const customFetch = proxyUrl ? createProxiedFetch({ proxyUrl }) : undefined

    this.client = ky.create({
      baseUrl: `${origin}/bot${botToken}/`,
      timeout: 30_000,
      ...(customFetch ? { fetch: customFetch } : {}),
      retry: {
        limit: 3,
        methods: ["get", "post"],
        statusCodes: [408, 413, 429, 500, 502, 503, 504],
        backoffLimit: 1000,
      },
    })
  }

  private async request<T>(
    call: () => Promise<T>,
    secrets: readonly string[] = [],
  ): Promise<T> {
    try {
      return await call()
    } catch (error) {
      throw toTelegramAPIException(error, [
        this.botToken,
        ...this.extraSecrets,
        ...secrets,
      ])
    }
  }

  get<T>(endpoint: string, options?: GetOptions): Promise<T> {
    return this.request(() => this.client.get(endpoint, options).json<T>())
  }

  post<T>(endpoint: string, options?: PostOptions): Promise<T> {
    const json = options?.json
    const secret =
      typeof json === "object" && json !== null && "secret_token" in json
        ? json.secret_token
        : undefined
    return this.request(
      () => this.client.post(endpoint, options).json<T>(),
      typeof secret === "string" ? [secret] : [],
    )
  }
}

export const createTelegramClient = (
  botToken: string,
  transport?: TelegramTransportOptions,
): TelegramHttpClient => new TelegramHttpClient(botToken, transport)
