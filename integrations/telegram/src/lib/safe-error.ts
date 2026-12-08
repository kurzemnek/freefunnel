const MAX_ERROR_CHARS = 512

/** Only bounded diagnostic text may leave the transport boundary. */
export const redactTelegramErrorText = (
  text: string,
  secrets: readonly string[] = [],
): string => {
  let safe = text
  for (const secret of secrets) {
    if (secret) {
      safe = safe
        .replaceAll(secret, "[redacted]")
        .replaceAll(encodeURIComponent(secret), "[redacted]")
    }
  }
  return safe
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[URL redacted]")
    .replace(/\b\d{6,}:[A-Za-z0-9_-]{20,}\b/g, "[bot token redacted]")
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .slice(0, MAX_ERROR_CHARS)
}
