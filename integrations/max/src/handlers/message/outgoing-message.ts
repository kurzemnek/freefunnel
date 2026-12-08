import {
  type ButtonStepProps,
  buttonTypes,
  encodeButtonPayload,
  stepTypes,
} from "@chatbotx.io/flow-config"
import type { MessageButtonTemplate, MessageHandlers } from "@chatbotx.io/sdk"
import { chunk } from "remeda"
import { sendMaxMessage } from "../../apis/bot"
import { mapMaxChannelError } from "../../exception"
import type {
  MaxAttachmentPayload,
  MaxAuthValue,
  MaxInlineButton,
} from "../../schema"

const MAX_BUTTONS_PER_ROW = 2

const mapFlowButton = (
  flowId: string,
  button: ButtonStepProps,
): MaxInlineButton => {
  if (button.buttonType === buttonTypes.enum.openWebsite) {
    return {
      type: "link",
      text: button.label,
      url: button.beforeStep.url,
    }
  }
  return {
    type: "callback",
    text: button.label,
    payload: encodeButtonPayload({ flowId, buttonId: button.id }),
  }
}

const mapCanonicalButton = (button: MessageButtonTemplate): MaxInlineButton =>
  button.buttonType === "url"
    ? { type: "link", text: button.label, url: button.url }
    : { type: "callback", text: button.label, payload: button.postback }

const buildKeyboardAttachment = (
  buttons: MaxInlineButton[],
): MaxAttachmentPayload | null => {
  if (buttons.length === 0) {
    return null
  }
  return {
    type: "inline_keyboard",
    payload: {
      buttons: chunk(buttons, MAX_BUTTONS_PER_ROW),
    },
  }
}

export const sendMessage: MessageHandlers<MaxAuthValue>["sendMessage"] = async (
  props,
) => {
  const {
    ctx,
    data: { contact, message, quickReplies },
  } = props

  try {
    const attachments: MaxAttachmentPayload[] = []
    for (const att of message.attachments ?? []) {
      if (att.url && att.fileType === "image") {
        attachments.push({ type: "image", payload: { url: att.url } })
      } else if (att.url) {
        attachments.push({ type: "file", payload: { url: att.url } })
      }
    }
    const kb = buildKeyboardAttachment(
      (quickReplies ?? []).map(mapCanonicalButton),
    )
    if (kb) {
      attachments.push(kb)
    }

    const mid = await sendMaxMessage(ctx.auth, contact.sourceId, {
      text: message.text ?? "",
      format: "html",
      ...(attachments.length > 0 ? { attachments } : {}),
    })

    return {
      messageIds: [mid],
      sentCount: 1,
    }
  } catch (error) {
    throw mapMaxChannelError(error)
  }
}

export const sendFlowStep: MessageHandlers<MaxAuthValue>["sendFlowStep"] =
  async (props) => {
    const {
      ctx,
      data: { contact, step, quickReplies, flowId },
    } = props

    try {
      const stepButtons: MaxInlineButton[] =
        "buttons" in step && Array.isArray(step.buttons)
          ? (step.buttons as ButtonStepProps[]).map((button) =>
              mapFlowButton(flowId, button),
            )
          : []
      const allButtons = [
        ...stepButtons,
        ...(quickReplies ?? []).map(mapCanonicalButton),
      ]
      const kb = buildKeyboardAttachment(allButtons)

      if (step.stepType === stepTypes.enum.sendText) {
        const mid = await sendMaxMessage(ctx.auth, contact.sourceId, {
          text: step.text,
          format: "html",
          ...(kb ? { attachments: [kb] } : {}),
        })
        return { messageIds: [mid], sentCount: 1 }
      }

      if (step.stepType === stepTypes.enum.sendQuickReply) {
        const mid = await sendMaxMessage(ctx.auth, contact.sourceId, {
          text: step.message,
          format: "html",
          ...(kb ? { attachments: [kb] } : {}),
        })
        return { messageIds: [mid], sentCount: 1 }
      }

      if (
        step.stepType === stepTypes.enum.sendImage ||
        step.stepType === stepTypes.enum.sendGif
      ) {
        const attachments: MaxAttachmentPayload[] = [
          { type: "image", payload: { url: step.url } },
          ...(kb ? [kb] : []),
        ]
        const mid = await sendMaxMessage(ctx.auth, contact.sourceId, {
          text: "",
          format: "html",
          attachments,
        })
        return { messageIds: [mid], sentCount: 1 }
      }

      if (
        step.stepType === stepTypes.enum.sendFile ||
        step.stepType === stepTypes.enum.sendVideo ||
        step.stepType === stepTypes.enum.sendAudio
      ) {
        const attachments: MaxAttachmentPayload[] = [
          { type: "file", payload: { url: step.url } },
          ...(kb ? [kb] : []),
        ]
        const mid = await sendMaxMessage(ctx.auth, contact.sourceId, {
          text: step.url,
          format: "html",
          attachments,
        })
        return { messageIds: [mid], sentCount: 1 }
      }

      return { messageIds: [], sentCount: 0 }
    } catch (error) {
      throw mapMaxChannelError(error)
    }
  }
