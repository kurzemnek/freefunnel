import {
  ChannelError,
  ChannelErrorCategory,
  SdkException,
} from "@chatbotx.io/sdk"

export class MaxAPIException extends SdkException {
  constructor(message: string, httpStatusCode = 400) {
    super(message, httpStatusCode)
    this.name = "MaxAPIException"
  }
}

export class MaxWebhookException extends SdkException {
  constructor(message: string, httpStatusCode = 401) {
    super(message, httpStatusCode)
    this.name = "MaxWebhookException"
  }
}

export function mapMaxChannelError(error: unknown): ChannelError {
  if (error instanceof ChannelError) {
    return error
  }
  const status = error instanceof SdkException ? error.httpStatusCode : 500
  const msg = error instanceof Error ? error.message : "MAX API error"
  const lower = msg.toLowerCase()
  if (status === 401) {
    return new ChannelError(msg, ChannelErrorCategory.AUTH_FAILED, {
      httpStatusCode: status,
    })
  }
  if (
    status === 403 ||
    lower.includes("bot.blocked") ||
    lower.includes("chat.denied") ||
    lower.includes("blocked")
  ) {
    return new ChannelError(msg, ChannelErrorCategory.USER_BLOCKED, {
      httpStatusCode: status,
    })
  }
  if (status === 429) {
    return new ChannelError(msg, ChannelErrorCategory.RATE_LIMITED, {
      httpStatusCode: status,
    })
  }
  if (status >= 500) {
    return new ChannelError(msg, ChannelErrorCategory.NETWORK_ERROR, {
      httpStatusCode: status,
    })
  }
  return new ChannelError(msg, ChannelErrorCategory.PAYLOAD_INVALID, {
    httpStatusCode: status,
  })
}
