import { z } from "zod"

const BLOCKED_INTERNAL_HOSTS = new Set([
  "postgres",
  "redis",
  "filesystem",
  "realtime",
  "mcp-server",
  "javascript-executor",
  "metadata.google.internal",
])

function isBlockedMetadataOrInternalHost(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, "")
  if (BLOCKED_INTERNAL_HOSTS.has(host)) {
    return true
  }
  if (
    host === "169.254.169.254" ||
    host.startsWith("169.254.") ||
    host.endsWith(":a9fe:a9fe")
  ) {
    return true
  }
  return false
}

export const proxyUrlSchema = z
  .string()
  .trim()
  .optional()
  .refine(
    (value) => {
      if (!value) {
        return true
      }
      try {
        const parsed = new URL(value)
        const protocol = parsed.protocol.toLowerCase()
        if (!["http:", "https:", "socks5:", "socks5h:"].includes(protocol)) {
          return false
        }
        return !isBlockedMetadataOrInternalHost(parsed.hostname)
      } catch {
        return false
      }
    },
    {
      message:
        "Укажите корректный прокси (http://, https://, socks5:// или socks5h://)",
    },
  )

export const apiBaseUrlSchema = z
  .string()
  .trim()
  .optional()
  .refine(
    (value) => {
      if (!value) {
        return true
      }
      try {
        const parsed = new URL(value)
        if (parsed.protocol.toLowerCase() !== "https:") {
          return false
        }
        const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "")
        if (
          host === "localhost" ||
          host === "127.0.0.1" ||
          host === "::1" ||
          isBlockedMetadataOrInternalHost(host)
        ) {
          return false
        }
        return true
      } catch {
        return false
      }
    },
    {
      message:
        "Для API-сервера разрешён только публичный HTTPS-адрес (https://...)",
    },
  )

export const connectTelegramRequest = z.object({
  botToken: z.string().trim().min(1),
  proxyUrl: proxyUrlSchema,
  apiBaseUrl: apiBaseUrlSchema,
  workspaceId: z.string().nullish(),
})

export type ConnectTelegramRequest = z.infer<typeof connectTelegramRequest>
