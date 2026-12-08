import {
  HandleRequestType,
  Integration,
  type IntegrationDefinition,
} from "@chatbotx.io/sdk"
import {
  checkMaxChannelMember,
  connectMaxBot,
  deleteMaxWebhook,
  registerMaxWebhook,
} from "./apis/bot"
import { MaxAPIException } from "./exception"
import { contactHandlers } from "./handlers/contact"
import { conversationHandlers } from "./handlers/conversation"
import { messageHandlers } from "./handlers/message"
import { webhookHandler } from "./handlers/webhook"
import type { MaxActions, MaxAuthValue, MaxConfig } from "./schema"

const config: IntegrationDefinition<MaxConfig, MaxAuthValue, MaxActions> = {
  name: "max",
  channels: {
    channel: {
      message: messageHandlers,
      conversation: conversationHandlers,
      contact: contactHandlers,
    },
  },
  actions: {
    connect: async (props) => await connectMaxBot(props),
    registerWebhook: async (props) => await registerMaxWebhook(props),
    checkChannelMember: async (props) => await checkMaxChannelMember(props),
  },
  handleRequest: async (props) => {
    const segments = new URL(props.req.url).pathname.split("/")
    const action = segments.pop()

    switch (action) {
      case HandleRequestType.webhook:
        return await webhookHandler(props)
      default:
        throw new MaxAPIException(
          `${props.req.method} ${props.req.url} is not implemented`,
        )
    }
  },
  disconnect: async (auth: MaxAuthValue): Promise<void> => {
    await deleteMaxWebhook(auth)
  },
}

export const integration = new Integration<
  IntegrationDefinition<MaxConfig, MaxAuthValue, MaxActions>
>(config)
