import { timingSafeStringEqual } from "@chatbotx.io/utils/crypto"

export const TELEGRAM_WEBHOOK_SECRET_HEADER = "x-telegram-bot-api-secret-token"
const SECRET_PATTERN = /^[A-Za-z0-9_-]{1,256}$/

/** A legacy connection without a configured secret must never fail open. */
export const verifyTelegramWebhookSecret = (
  configured: unknown,
  supplied: string | null,
): boolean =>
  typeof configured === "string" &&
  SECRET_PATTERN.test(configured) &&
  supplied !== null &&
  SECRET_PATTERN.test(supplied) &&
  timingSafeStringEqual(configured, supplied)
