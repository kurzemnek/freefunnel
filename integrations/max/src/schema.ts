import type { BaseConfig, SecretTextAuthValue } from "@chatbotx.io/sdk"
import { z } from "zod"

export type MaxTransportOptions = {
  proxyUrl?: string | null
  apiBaseUrl?: string | null
}

export type MaxAuthMetadata = {
  webhookSecretToken?: string
  webhookUrl?: string
  proxyUrl?: string | null
  apiBaseUrl?: string | null
}

export type MaxConfig = BaseConfig & {
  webhookSecretToken?: string
  botId?: string
  stateParams?: {
    workspaceId: string
  }
}

export type MaxAuthValue = SecretTextAuthValue & {
  metadata?: MaxAuthMetadata
}

export type MaxActions = {
  connect: (props: { botToken: string } & MaxTransportOptions) => Promise<{
    id: string
    username: string
    name: string
  }>
  registerWebhook: (
    props: {
      botToken: string
      webhookUrl: string
      secretToken: string
    } & MaxTransportOptions,
  ) => Promise<void>
  checkChannelMember: (
    props: {
      botToken: string
      channelId: string
      userId: string
    } & MaxTransportOptions,
  ) => Promise<{
    subscribed: boolean
  }>
}

export const maxUserSchema = z.object({
  user_id: z.union([z.number(), z.string()]),
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  name: z.string().nullish(),
  username: z.string().nullish(),
  is_bot: z.boolean().optional(),
})
export type MaxUser = z.infer<typeof maxUserSchema>

export const maxMessageBodySchema = z.object({
  mid: z.string().optional(),
  text: z.string().nullish(),
  attachments: z.array(z.record(z.string(), z.unknown())).nullish(),
})

export const maxMessageSchema = z.object({
  sender: maxUserSchema.optional(),
  recipient: z
    .object({
      chat_id: z.union([z.number(), z.string()]).optional(),
      chat_type: z.string().optional(),
      user_id: z.union([z.number(), z.string()]).optional(),
    })
    .optional(),
  timestamp: z.number().optional(),
  body: maxMessageBodySchema.optional(),
})

export const maxCallbackSchema = z.object({
  callback_id: z.string(),
  payload: z.string().nullish(),
  timestamp: z.number().optional(),
  user: maxUserSchema,
})

export const maxUpdateSchema = z.object({
  update_type: z.string(),
  timestamp: z.number().optional(),
  chat_id: z.union([z.number(), z.string()]).optional(),
  user: maxUserSchema.optional(),
  payload: z.string().nullish(),
  message: maxMessageSchema.optional(),
  callback: maxCallbackSchema.optional(),
})
export type MaxUpdate = z.infer<typeof maxUpdateSchema>

export type MaxInlineButton =
  | { type: "link"; text: string; url: string }
  | { type: "callback"; text: string; payload: string }

export type MaxAttachmentPayload =
  | { type: "image"; payload: { url: string } }
  | { type: "file"; payload: { url: string } }
  | { type: "inline_keyboard"; payload: { buttons: MaxInlineButton[][] } }

export type MaxSendMessageBody = {
  text?: string
  format?: "html" | "markdown"
  attachments?: MaxAttachmentPayload[]
}

export type MaxBotInfo = {
  user_id: number | string
  username?: string | null
  name?: string | null
  first_name?: string | null
}
