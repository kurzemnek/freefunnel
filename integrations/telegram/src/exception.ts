import { SdkException } from "@chatbotx.io/sdk"
import { isHTTPError, isNetworkError, isTimeoutError } from "ky"
import { logger } from "./lib/logger"
import { redactTelegramErrorText } from "./lib/safe-error"

function asObject<T>(value: unknown): T | undefined {
  return typeof value === "object" && value !== null ? (value as T) : undefined
}

const FALLBACK_HTTP_STATUS = 400
const ENDPOINT_PATTERN = /^[A-Za-z][A-Za-z0-9]{0,63}$/

type ErrorBody = { error_code?: unknown; description?: unknown }
type OriginShape = { httpStatus?: number; errorBody?: ErrorBody }

export type ChannelErrorSource = {
  httpStatusCode: number
  code?: number | string
  subCode?: number | string | null
  type?: string
  message?: string
}

export function parseOriginError(originError: unknown): ChannelErrorSource {
  if (originError instanceof TelegramException) {
    return {
      httpStatusCode: originError.httpStatusCode,
      code: originError.code,
      subCode: originError.subCode,
      type: originError.type,
      message: originError.message,
    }
  }
  if (isHTTPError(originError)) {
    const body = asObject<ErrorBody>(originError.data)
    return {
      httpStatusCode: originError.response.status,
      code: typeof body?.error_code === "number" ? body.error_code : undefined,
      message:
        typeof body?.description === "string" ? body.description : undefined,
    }
  }

  const shaped = asObject<OriginShape>(originError)
  if (
    typeof shaped?.httpStatus === "number" &&
    Number.isInteger(shaped.httpStatus) &&
    shaped.httpStatus >= 100 &&
    shaped.httpStatus <= 599
  ) {
    const body = shaped.errorBody
    return {
      httpStatusCode: shaped.httpStatus,
      code: typeof body?.error_code === "number" ? body.error_code : undefined,
      message:
        typeof body?.description === "string" ? body.description : undefined,
    }
  }

  if (isTimeoutError(originError)) {
    return { httpStatusCode: 504, message: "Telegram request timed out" }
  }
  if (isNetworkError(originError)) {
    return { httpStatusCode: 502, message: "Telegram network request failed" }
  }
  if (originError instanceof SyntaxError) {
    return { httpStatusCode: 502, message: "Invalid Telegram API response" }
  }
  return { httpStatusCode: FALLBACK_HTTP_STATUS }
}

export class TelegramException extends SdkException {
  constructor(
    message: string,
    httpStatusCode: number = FALLBACK_HTTP_STATUS,
    code: string | number = "telegramError",
    subCode?: string | number | null,
    type?: string,
    originError?: unknown,
  ) {
    super(message, code, httpStatusCode, subCode, type)
    if (originError !== undefined) {
      this.setOriginError(originError)
    }
  }
}

export class TelegramWebhookException extends TelegramException {
  readonly webhookData?: unknown

  constructor(message: string, webhookData?: unknown) {
    super(`Webhook error: ${message}`)
    this.webhookData = webhookData
  }
}

export class TelegramAPIException extends TelegramException {}

/**
 * Copy only useful scalar diagnostics. Never retain the transport Error:
 * Ky carries credential-bearing request URLs, options, bodies and causes.
 */
export const toTelegramAPIException = (
  error: unknown,
  secrets: readonly string[] = [],
): TelegramAPIException => {
  const fields = parseOriginError(error)
  const safeText = (value: string) => redactTelegramErrorText(value, secrets)
  return new TelegramAPIException(
    safeText(fields.message ?? "Telegram API call failed"),
    fields.httpStatusCode,
    typeof fields.code === "string" ? safeText(fields.code) : fields.code,
    typeof fields.subCode === "string"
      ? safeText(fields.subCode)
      : fields.subCode,
    fields.type === undefined ? undefined : safeText(fields.type),
  )
}

/** Wrap API helpers without re-attaching or logging raw transport errors. */
export const rescue = async <T>(
  endpoint: string,
  fn: () => Promise<T>,
): Promise<T> => {
  try {
    return await fn()
  } catch (error) {
    const safeError = toTelegramAPIException(error)
    const method = ENDPOINT_PATTERN.test(endpoint) ? endpoint : "unknown"
    logger.error(
      { err: safeError, endpoint: method },
      "Telegram API call failed",
    )
    throw safeError
  }
}
