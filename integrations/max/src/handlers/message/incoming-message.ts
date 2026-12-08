import {
  type Context,
  contentTypes,
  type IncomingContact,
  type IncomingMessage,
  messageTypes,
  type ReceivedMessageResult,
} from "@chatbotx.io/sdk"
import { answerMaxCallback } from "../../apis/bot"
import { MaxAPIException } from "../../exception"
import { logger } from "../../lib/logger"
import { type MaxAuthValue, type MaxUser, maxUpdateSchema } from "../../schema"

const WHITESPACE_SPLIT_RE = /\s+/

const mapMaxContact = (user: MaxUser | undefined): IncomingContact => {
  const id = String(user?.user_id ?? "")
  const firstName = user?.first_name?.trim() || user?.name?.trim() || undefined
  const lastName = user?.last_name?.trim() || undefined
  return {
    sourceId: id,
    firstName,
    lastName,
  }
}

export const receiveMessage = async ({
  ctx,
  data,
}: {
  ctx: Context<MaxAuthValue>
  data: {
    integrationType: string
    integrationIdentifier: string
    payload: unknown
  }
}): Promise<ReceivedMessageResult> => {
  const update = maxUpdateSchema.parse(data.payload)

  if (update.update_type === "bot_stopped") {
    const contact = mapMaxContact(update.user)
    return {
      message: {
        sourceId: `max:stopped:${contact.sourceId}:${update.timestamp ?? 0}`,
        messageType: messageTypes.enum.incoming,
        contentType: contentTypes.enum.text,
        text: "",
        attachments: [],
        contentAttributes: {
          channelLifecycleEvent: "blocked",
          channelLifecycleTimestamp: update.timestamp ?? Date.now(),
        },
      },
      contact,
      postbackAction: null,
      quickReplyAction: null,
      ref: null,
    }
  }

  if (update.update_type === "bot_started") {
    const contact = mapMaxContact(update.user)
    const startPayload = update.payload?.trim() || null
    const text = startPayload ? `/start ${startPayload}` : "/start"
    return {
      message: {
        sourceId: `max:start:${contact.sourceId}:${update.timestamp ?? 0}:${startPayload ?? ""}`,
        messageType: messageTypes.enum.incoming,
        contentType: contentTypes.enum.text,
        text,
        attachments: [],
      },
      contact,
      postbackAction: null,
      quickReplyAction: null,
      ref: startPayload,
    }
  }

  if (update.update_type === "message_callback" && update.callback) {
    const cb = update.callback
    const contact = mapMaxContact(cb.user)
    try {
      await answerMaxCallback(ctx.auth, cb.callback_id)
    } catch (error) {
      logger.warn({ err: error }, "MAX answerCallback failed")
    }
    const payload = cb.payload ?? ""
    const incomingMessage: IncomingMessage = {
      sourceId: `max:callback:${cb.callback_id}`,
      messageType: messageTypes.enum.incoming,
      contentType: contentTypes.enum.text,
      text: payload,
      attachments: [],
    }
    return {
      message: incomingMessage,
      contact,
      postbackAction: payload || null,
      quickReplyAction: null,
      ref: null,
    }
  }

  if (update.update_type === "message_created" && update.message) {
    const msg = update.message
    const contact = mapMaxContact(msg.sender)
    const text = msg.body?.text ?? ""
    const mid = msg.body?.mid ?? `${contact.sourceId}:${update.timestamp ?? 0}`
    let ref: string | null = null
    if (text.startsWith("/start ")) {
      ref =
        text.slice("/start ".length).trim().split(WHITESPACE_SPLIT_RE)[0] ||
        null
    }
    return {
      message: {
        sourceId: `max:msg:${mid}`,
        messageType: messageTypes.enum.incoming,
        contentType: contentTypes.enum.text,
        text,
        attachments: [],
      },
      contact,
      postbackAction: null,
      quickReplyAction: null,
      ref,
    }
  }

  throw new MaxAPIException(
    `Unsupported MAX update_type: ${update.update_type}`,
  )
}
