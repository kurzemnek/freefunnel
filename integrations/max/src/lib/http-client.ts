import { createProxiedFetch } from "@chatbotx.io/utils"
import ky, { HTTPError, type KyInstance } from "ky"
import { MaxAPIException } from "../exception"
import type { MaxAuthValue, MaxTransportOptions } from "../schema"

const DEFAULT_MAX_API_ORIGIN = "https://platform-api.max.ru"
const TRAILING_SLASH_RE = /\/+$/
const LEADING_SLASH_RE = /^\/+/

export const resolveMaxApiOrigin = (
  transport?: MaxTransportOptions,
): string => {
  const raw =
    transport?.apiBaseUrl?.trim() ||
    process.env.MAX_API_BASE_URL?.trim() ||
    DEFAULT_MAX_API_ORIGIN
  return raw.replace(TRAILING_SLASH_RE, "")
}

export const resolveMaxProxyUrl = (
  transport?: MaxTransportOptions,
): string | undefined => {
  const raw = transport?.proxyUrl?.trim() || process.env.MAX_PROXY_URL?.trim()
  return raw || undefined
}

export const extractMaxTransport = (
  auth?: MaxAuthValue | null,
): MaxTransportOptions => ({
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
      try {
        secrets.push(decodeURIComponent(parsed.password))
      } catch {
        // Keep raw password when percent-encoding is malformed
      }
    }
  } catch {
    // Ignore malformed proxy URL here; createProxiedFetch validates it
  }
  return secrets
}

function sanitizeSecretText(
  message: string,
  secrets: string[],
  unconditionalSecrets: string[] = [],
): string {
  let out = message
  for (const secret of unconditionalSecrets) {
    if (secret) {
      out = out.split(secret).join("[REDACTED]")
      out = out.split(encodeURIComponent(secret)).join("[REDACTED]")
    }
  }
  for (const secret of secrets) {
    if (secret && secret.length >= 8) {
      out = out.split(secret).join("[REDACTED]")
      out = out.split(encodeURIComponent(secret)).join("[REDACTED]")
    }
  }
  return out.slice(0, 512)
}

class MaxHttpClient {
  private readonly client: KyInstance
  private readonly secrets: string[]
  private readonly unconditionalSecrets: string[]

  constructor(botToken: string, transport?: MaxTransportOptions) {
    const origin = resolveMaxApiOrigin(transport)
    const proxyUrl = resolveMaxProxyUrl(transport)
    const proxySecrets = extractProxySecrets(proxyUrl)
    this.secrets = [botToken]
    this.unconditionalSecrets = proxySecrets
    const customFetch = proxyUrl ? createProxiedFetch({ proxyUrl }) : undefined

    this.client = ky.create({
      baseUrl: `${origin}/`,
      timeout: 25_000,
      headers: {
        Authorization: botToken,
        Accept: "application/json",
      },
      ...(customFetch ? { fetch: customFetch } : {}),
      retry: {
        limit: 2,
        methods: ["get", "post", "delete"],
        statusCodes: [408, 429, 500, 502, 503, 504],
        backoffLimit: 1000,
      },
    })
  }

  private async run<T>(
    fn: () => Promise<T>,
    extraSecrets: string[] = [],
  ): Promise<T> {
    try {
      return await fn()
    } catch (error) {
      const allSecrets = [...this.secrets, ...extraSecrets]
      if (error instanceof HTTPError) {
        const status = error.response.status
        let bodyMsg = ""
        try {
          const parsed = (await error.response.clone().json()) as {
            message?: string
            code?: string
          }
          bodyMsg = [parsed.code, parsed.message].filter(Boolean).join(": ")
        } catch {
          bodyMsg = ""
        }
        throw new MaxAPIException(
          sanitizeSecretText(
            bodyMsg || `MAX HTTP ${status}`,
            allSecrets,
            this.unconditionalSecrets,
          ),
          status,
        )
      }
      const msg = error instanceof Error ? error.message : "MAX network error"
      throw new MaxAPIException(
        sanitizeSecretText(msg, allSecrets, this.unconditionalSecrets),
        503,
      )
    }
  }

  get<T>(endpoint: string, searchParams?: Record<string, string>): Promise<T> {
    return this.run(() =>
      this.client
        .get(endpoint.replace(LEADING_SLASH_RE, ""), { searchParams })
        .json<T>(),
    )
  }

  post<T>(
    endpoint: string,
    options?: {
      json?: unknown
      searchParams?: Record<string, string>
      secrets?: string[]
    },
  ): Promise<T> {
    return this.run(
      () =>
        this.client
          .post(endpoint.replace(LEADING_SLASH_RE, ""), {
            json: options?.json,
            searchParams: options?.searchParams,
          })
          .json<T>(),
      options?.secrets ?? [],
    )
  }

  delete<T>(
    endpoint: string,
    searchParams?: Record<string, string>,
  ): Promise<T> {
    return this.run(() =>
      this.client
        .delete(endpoint.replace(LEADING_SLASH_RE, ""), { searchParams })
        .json<T>(),
    )
  }
}

export const createMaxClient = (
  botToken: string,
  transport?: MaxTransportOptions,
): MaxHttpClient => new MaxHttpClient(botToken, transport)
