import {
  type ButtonStepProps,
  buttonTypes,
  encodeButtonPayload,
  stepTypes,
} from "@chatbotx.io/flow-config"
import {
  contentTypes,
  type MessageButtonTemplate,
  type MessageHandlers,
  type ReceivedMessageResult,
  type SendFlowStepData,
} from "@chatbotx.io/sdk"
import { z } from "zod"
import { postSignedEnvelope } from "../../lib/delivery"
import { logger } from "../../lib/logger"
import type { ApiAuthValue } from "../../schema"

const messageStatusPayloadSchema = z.object({
  messageSourceId: z.string().min(1),
  status: z.string(),
})

const mapStepButtonToCanonical = (
  flowId: string | undefined,
  button: ButtonStepProps,
): MessageButtonTemplate => {
  if (button.buttonType === buttonTypes.enum.openWebsite) {
    return {
      id: button.id,
      label: button.label,
      buttonType: "url",
      url: button.beforeStep.url,
    }
  }
  return {
    id: button.id,
    label: button.label,
    buttonType: "postback",
    postback: encodeButtonPayload({
      flowId: flowId ?? "",
      buttonId: button.id,
    }),
  }
}

const extractStepButtons = (
  flowId: string | undefined,
  step: SendFlowStepData,
): MessageButtonTemplate[] => {
  if (!("buttons" in step && Array.isArray(step.buttons))) {
    return []
  }
  return (step.buttons as ButtonStepProps[]).map((button) =>
    mapStepButtonToCanonical(flowId, button),
  )
}

export const sendMessage: MessageHandlers<ApiAuthValue>["sendMessage"] = async (
  props,
) => {
  const {
    ctx,
    data: { contact, message, quickReplies },
  } = props

  if (!ctx.auth.callbackUrl) {
    return { messageIds: [], sentCount: 0 }
  }

  const attrs = (message.contentAttributes ?? undefined) as
    | Record<string, unknown>
    | undefined
  const flowMeta =
    attrs && ("flowId" in attrs || "nodeId" in attrs || "stepId" in attrs)
      ? {
          flowId: typeof attrs.flowId === "string" ? attrs.flowId : null,
          nodeId: typeof attrs.nodeId === "string" ? attrs.nodeId : null,
          stepId: typeof attrs.stepId === "string" ? attrs.stepId : null,
        }
      : undefined

  const response = await postSignedEnvelope({
    callbackUrl: ctx.auth.callbackUrl,
    signingSecret: ctx.auth.signingSecret,
    envelope: {
      event: "message_created",
      timestamp: new Date().toISOString(),
      contact: { id: contact.id, sourceId: contact.sourceId },
      conversation: { id: message.conversationId },
      ...(flowMeta ? { flow: flowMeta } : {}),
      message: {
        id: message.id,
        text: message.text,
        messageType: message.messageType,
        contentType: message.contentType,
        attachments: message.attachments,
        contentAttributes: message.contentAttributes,
        quickReplies,
        buttons: quickReplies ?? [],
      },
    },
  })

  return {
    messageIds: response?.messageId ? [response.messageId] : [],
    sentCount: 1,
  }
}

export const sendFlowStep: MessageHandlers<ApiAuthValue>["sendFlowStep"] =
  async (props) => {
    const {
      ctx,
      data: { contact, step, quickReplies, flowId },
    } = props

    if (!ctx.auth.callbackUrl) {
      return { messageIds: [], sentCount: 0 }
    }

    const { text, contentAttributes } = mapFlowStepToEnvelope(step)
    const stepButtons = extractStepButtons(flowId, step)
    const mergedQuickReplies = [...stepButtons, ...(quickReplies ?? [])]
    const nodeId =
      "nodeId" in step && typeof step.nodeId === "string" ? step.nodeId : null

    const response = await postSignedEnvelope({
      callbackUrl: ctx.auth.callbackUrl,
      signingSecret: ctx.auth.signingSecret,
      envelope: {
        event: "message_created",
        timestamp: new Date().toISOString(),
        contact: { id: contact.id, sourceId: contact.sourceId },
        flow: {
          flowId: flowId ?? null,
          nodeId,
          stepId: step.id ?? null,
          stepType: step.stepType,
        },
        message: {
          text,
          messageType: "outgoing",
          contentType: contentTypes.enum.text,
          contentAttributes,
          quickReplies: mergedQuickReplies,
          buttons: mergedQuickReplies,
        },
      },
    })

    return {
      messageIds: response?.messageId ? [response.messageId] : [],
      sentCount: 1,
    }
  }

const fileTypeForStep = (
  stepType: SendFlowStepData["stepType"],
): "image" | "audio" | "video" | "file" => {
  switch (stepType) {
    case stepTypes.enum.sendImage:
    case stepTypes.enum.sendGif:
      return "image"
    case stepTypes.enum.sendAudio:
      return "audio"
    case stepTypes.enum.sendVideo:
      return "video"
    default:
      return "file"
  }
}

const mapFlowStepToEnvelope = (
  step: SendFlowStepData,
): { text: string | null; contentAttributes?: Record<string, unknown> } => {
  switch (step.stepType) {
    case stepTypes.enum.sendText:
      return { text: step.text }
    case stepTypes.enum.sendImage:
    case stepTypes.enum.sendGif:
    case stepTypes.enum.sendVideo:
    case stepTypes.enum.sendAudio:
    case stepTypes.enum.sendFile:
      return {
        text: null,
        contentAttributes: {
          attachments: [
            { url: step.url, fileType: fileTypeForStep(step.stepType) },
          ],
        },
      }
    case stepTypes.enum.sendMultipleImages:
      return {
        text: null,
        contentAttributes: {
          attachments: step.images.map((image) => ({
            url: image.url,
            fileType: "image" as const,
          })),
        },
      }
    case stepTypes.enum.sendQuickReply:
      return { text: step.message }
    case stepTypes.enum.sendCarousel:
      return {
        text: null,
        contentAttributes: {
          type: "template",
          payload: {
            templateType: "carousel",
            cards: step.cards.map((card) => ({
              id: card.id,
              title: card.title,
              subtitle: card.subtitle,
              imageUrl: card.image?.url,
              buttons: card.buttons,
            })),
          },
        },
      }
    default:
      logger.warn(
        { stepType: step.stepType },
        "API channel: unsupported flow step type, degrading to text",
      )
      return {
        text:
          "text" in step && typeof step.text === "string" ? step.text : null,
      }
  }
}

export const handleMessageStatus: NonNullable<
  MessageHandlers<ApiAuthValue>["handleMessageStatus"]
> = ({ data }): Promise<ReceivedMessageResult | null> => {
  const validated = messageStatusPayloadSchema.parse(data.payload)

  return Promise.resolve({
    message: {
      sourceId: validated.messageSourceId,
      messageType: "outgoing",
      contentType: contentTypes.enum.text,
      contentAttributes: { deliveryStatus: validated.status },
    },
    contact: { sourceId: "" },
    postbackAction: null,
    quickReplyAction: null,
    ref: null,
  })
}
