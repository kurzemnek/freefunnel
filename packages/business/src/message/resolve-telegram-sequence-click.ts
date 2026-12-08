import { type DatabaseClient, db } from "@chatbotx.io/database/client"
import { createMessageRepository } from "@chatbotx.io/database/repositories"
import { SEQUENCE_SCHEDULE_PAYLOAD_TYPE } from "@chatbotx.io/flow-config"
import { z } from "zod"

const callbackMessageSchema = z.object({
  sourceId: z.string().regex(/^\d+$/),
  sentAt: z.number().int().min(300).max(8_640_000_000_000),
})

const sequenceMetadataSchema = z.object({
  type: z.literal(SEQUENCE_SCHEDULE_PAYLOAD_TYPE),
  sequenceStepId: z.string().regex(/^\d+$/),
  dispatchId: z.string().regex(/^\d+$/),
  contactInboxId: z.string(),
})

const buttonSchema = z.object({ id: z.string() })
const templateSchema = z.object({
  buttons: z.array(buttonSchema).optional(),
  cards: z
    .array(z.object({ buttons: z.array(buttonSchema).optional() }))
    .optional(),
})

/** Resolve the message the contact tapped, never the latest enrollment. */
export async function resolveTelegramSequenceClick(props: {
  tx?: DatabaseClient
  workspaceId: string
  conversationId: string
  contactInboxId: string
  flowId: string
  buttonId: string
  callbackMessage: unknown
}): Promise<{ sequenceStepId: string; dispatchId: string } | null> {
  const callback = callbackMessageSchema.safeParse(props.callbackMessage)
  if (!callback.success || callback.data.sentAt * 1000 > Date.now() + 300_000) {
    return null
  }

  const repository = await createMessageRepository(props.tx ?? db)
  // The provider's original message date bounds the shard lookup. Allow clock
  // skew and the interval between creating the row and receiving its API id.
  const message = await repository.findBySourceId(
    callback.data.sourceId,
    props.conversationId,
    props.workspaceId,
    new Date(callback.data.sentAt * 1000 - 300_000),
  )
  if (
    !message ||
    message.workspaceId !== props.workspaceId ||
    message.conversationId !== props.conversationId ||
    message.contactInboxId !== props.contactInboxId ||
    message.messageType !== "outgoing" ||
    message.senderType !== "bot" ||
    message.deletedAt ||
    message.contentAttributes?.flowId !== props.flowId
  ) {
    return null
  }

  const metadata = sequenceMetadataSchema.safeParse(
    message.contentAttributes.metadata,
  )
  const template = templateSchema.safeParse(message.contentAttributes.payload)
  if (
    !metadata.success ||
    metadata.data.contactInboxId !== props.contactInboxId ||
    !template.success
  ) {
    return null
  }
  const buttons = [
    ...(template.data.buttons ?? []),
    ...(template.data.cards ?? []).flatMap((card) => card.buttons ?? []),
  ]
  if (!buttons.some((button) => button.id === props.buttonId)) {
    return null
  }

  return {
    sequenceStepId: metadata.data.sequenceStepId,
    dispatchId: metadata.data.dispatchId,
  }
}
