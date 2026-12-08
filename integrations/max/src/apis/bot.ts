import { MaxAPIException } from "../exception"
import { createMaxClient, extractMaxTransport } from "../lib/http-client"
import { verifyMaxWebhookSecret } from "../lib/webhook-auth"
import type {
  MaxAuthValue,
  MaxBotInfo,
  MaxSendMessageBody,
  MaxTransportOptions,
} from "../schema"

export const MAX_WEBHOOK_UPDATE_TYPES = [
  "bot_started",
  "bot_stopped",
  "message_created",
  "message_callback",
] as const

export const connectMaxBot = async ({
  botToken,
  proxyUrl,
  apiBaseUrl,
}: {
  botToken: string
} & MaxTransportOptions): Promise<{
  id: string
  username: string
  name: string
}> => {
  const client = createMaxClient(botToken, { proxyUrl, apiBaseUrl })
  const me = await client.get<MaxBotInfo>("me")
  const id = String(me.user_id ?? "").trim()
  if (!id) {
    throw new MaxAPIException("Invalid MAX bot token", 401)
  }
  const username = (me.username ?? `id${id}_bot`).trim()
  const name = (me.name ?? me.first_name ?? username).trim()
  return { id, username, name }
}

export const registerMaxWebhook = async ({
  botToken,
  webhookUrl,
  secretToken,
  proxyUrl,
  apiBaseUrl,
}: {
  botToken: string
  webhookUrl: string
  secretToken: string
} & MaxTransportOptions): Promise<void> => {
  if (!verifyMaxWebhookSecret(secretToken, secretToken)) {
    throw new MaxAPIException("Invalid MAX webhook secret", 400)
  }
  const client = createMaxClient(botToken, { proxyUrl, apiBaseUrl })
  await client.post("subscriptions", {
    json: {
      url: webhookUrl,
      update_types: [...MAX_WEBHOOK_UPDATE_TYPES],
      secret: secretToken,
    },
    secrets: [secretToken],
  })
}

export const deleteMaxWebhook = async (auth: MaxAuthValue): Promise<void> => {
  const webhookUrl = auth.metadata?.webhookUrl
  if (!webhookUrl) {
    return
  }
  const client = createMaxClient(auth.secretText, extractMaxTransport(auth))
  await client.delete("subscriptions", { url: webhookUrl })
}

export const sendMaxMessage = async (
  auth: MaxAuthValue,
  userId: string,
  body: MaxSendMessageBody,
): Promise<string> => {
  const client = createMaxClient(auth.secretText, extractMaxTransport(auth))
  const response = await client.post<{
    message?: { body?: { mid?: string } }
  }>("messages", {
    searchParams: {
      user_id: String(userId),
      disable_link_preview: "true",
    },
    json: body,
  })
  const mid = response?.message?.body?.mid
  if (!mid) {
    throw new MaxAPIException("MAX API returned empty message ID", 502)
  }
  return String(mid)
}

export const answerMaxCallback = async (
  auth: MaxAuthValue,
  callbackId: string,
): Promise<void> => {
  const client = createMaxClient(auth.secretText, extractMaxTransport(auth))
  await client.post("answers", {
    searchParams: { callback_id: callbackId },
    json: { notification: null },
  })
}

export const checkMaxChannelMember = async ({
  botToken,
  channelId,
  userId,
  proxyUrl,
  apiBaseUrl,
}: {
  botToken: string
  channelId: string
  userId: string
} & MaxTransportOptions): Promise<{ subscribed: boolean }> => {
  const client = createMaxClient(botToken, { proxyUrl, apiBaseUrl })
  const encodedChat = encodeURIComponent(channelId.trim())
  const response = await client.get<{
    members?: Array<{ user_id?: number | string }>
  }>(`chats/${encodedChat}/members`, {
    user_ids: String(userId),
  })
  const members = Array.isArray(response?.members) ? response.members : []
  const subscribed = members.some(
    (member) => String(member.user_id) === String(userId),
  )
  return { subscribed }
}
