import { ChatbotXException } from "../errors"
import { isCloud } from "../keys"
import { assertPublicUrl } from "../net"

const MAX_BASE_URL_LENGTH = 2048
const INVALID_BASE_URL_ERROR = "OpenAI-compatible base URL is invalid."
const BLOCKED_BASE_URL_ERROR = "OpenAI-compatible base URL is not allowed."
const ALLOWED_DOCKER_HOST_AI_PORTS = new Set(["11434", "1234"])
const TRAILING_SLASH_RE = /\/+$/

const isAllowedLocalAiEndpoint = (normalizedUrl: string): boolean => {
  let candidate: URL
  try {
    candidate = new URL(normalizedUrl)
  } catch {
    return false
  }

  if (candidate.username || candidate.password) {
    return false
  }

  if (
    candidate.protocol === "http:" &&
    candidate.hostname.toLowerCase() === "host.docker.internal" &&
    ALLOWED_DOCKER_HOST_AI_PORTS.has(candidate.port)
  ) {
    return true
  }

  const rawAllowlist = process.env.FF_ALLOWED_LOCAL_AI_URLS?.trim()
  if (!rawAllowlist) {
    return false
  }

  for (const rawEntry of rawAllowlist.split(",")) {
    const trimmed = rawEntry.trim()
    if (!trimmed) {
      continue
    }
    try {
      const allowed = new URL(trimmed)
      if (candidate.origin !== allowed.origin) {
        continue
      }
      const allowedPath = allowed.pathname.replace(TRAILING_SLASH_RE, "")
      const candidatePath = candidate.pathname.replace(TRAILING_SLASH_RE, "")
      if (
        allowedPath === "" ||
        candidatePath === allowedPath ||
        candidatePath.startsWith(`${allowedPath}/`)
      ) {
        return true
      }
    } catch {
      // Ignore malformed allowlist entry
    }
  }

  return false
}

export const normalizeOpenaiCompatibleBaseUrl = (baseURL: string): string => {
  const trimmed = baseURL.trim()
  if (!trimmed || trimmed.length > MAX_BASE_URL_LENGTH) {
    throw new ChatbotXException(INVALID_BASE_URL_ERROR, "invalidBaseUrl", 400)
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new ChatbotXException(INVALID_BASE_URL_ERROR, "invalidBaseUrl", 400)
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ChatbotXException(INVALID_BASE_URL_ERROR, "invalidBaseUrl", 400)
  }

  return parsed.toString()
}

export const validateOpenaiCompatibleBaseUrlForEnvironment = async (
  baseURL: string,
): Promise<string> => {
  const normalizedBaseUrl = normalizeOpenaiCompatibleBaseUrl(baseURL)

  if (!isCloud() && isAllowedLocalAiEndpoint(normalizedBaseUrl)) {
    return normalizedBaseUrl
  }

  try {
    await assertPublicUrl(normalizedBaseUrl, "OpenAI-compatible base URL")
  } catch {
    throw new ChatbotXException(BLOCKED_BASE_URL_ERROR, "ssrfBlocked", 400)
  }

  return normalizedBaseUrl
}
