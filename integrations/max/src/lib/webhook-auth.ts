import { timingSafeStringEqual } from "@chatbotx.io/utils/crypto"

export const MAX_WEBHOOK_SECRET_HEADER = "x-max-bot-api-secret"
const SECRET_PATTERN = /^[A-Za-z0-9_-]{24,256}$/

export const verifyMaxWebhookSecret = (
  expected: unknown,
  provided: string | null | undefined,
): boolean =>
  typeof expected === "string" &&
  SECRET_PATTERN.test(expected) &&
  typeof provided === "string" &&
  SECRET_PATTERN.test(provided) &&
  timingSafeStringEqual(expected, provided)
