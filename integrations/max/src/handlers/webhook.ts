import type { HandleRequestProps } from "@chatbotx.io/sdk"
import { MaxWebhookException } from "../exception"
import {
  MAX_WEBHOOK_SECRET_HEADER,
  verifyMaxWebhookSecret,
} from "../lib/webhook-auth"
import { type MaxConfig, maxUpdateSchema } from "../schema"

export const webhookHandler = async (
  props: HandleRequestProps<MaxConfig>,
): Promise<string> => {
  const { req, config, queue } = props

  if (
    !verifyMaxWebhookSecret(
      config.webhookSecretToken,
      req.headers.get(MAX_WEBHOOK_SECRET_HEADER),
    )
  ) {
    throw new MaxWebhookException("Invalid MAX webhook request", 403)
  }

  const body = await req.text()
  if (!body) {
    throw new MaxWebhookException("Empty MAX webhook payload", 400)
  }

  const update = maxUpdateSchema.parse(JSON.parse(body))
  const integrationIdentifier = config.botId ?? ""

  if (
    update.update_type === "bot_started" ||
    update.update_type === "bot_stopped" ||
    update.update_type === "message_created" ||
    update.update_type === "message_callback"
  ) {
    if (
      update.update_type === "message_created" &&
      update.message?.recipient?.chat_type &&
      update.message.recipient.chat_type !== "dialog"
    ) {
      return JSON.stringify({ ok: true, ignored: true })
    }

    await queue?.add("incomingMessage", {
      type: "incomingMessage",
      data: {
        integrationType: "max",
        integrationIdentifier,
        payload: update,
      },
    })
    return JSON.stringify({ ok: true })
  }

  return JSON.stringify({ ok: true, ignored: true })
}
