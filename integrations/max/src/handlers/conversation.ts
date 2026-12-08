import type { ConversationHandlers } from "@chatbotx.io/sdk"
import type { MaxAuthValue } from "../schema"

const sendTyping: ConversationHandlers<MaxAuthValue>["sendTyping"] =
  async () => {
    // MAX Bot API does not require separate typing indicator calls
  }

export const conversationHandlers = {
  sendTyping,
}
