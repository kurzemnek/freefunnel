import { contactService, webinarCalendarService } from "@chatbotx.io/business"
import type { WebinarScheduledSlot } from "@chatbotx.io/database/schema"
import { buttonTypes, stepTypes } from "@chatbotx.io/flow-config"
import { createId } from "@chatbotx.io/utils"
import { logger } from "../../lib/logger"
import { resolveIntegrationContextFromContactInbox } from "../../services/integrations"

const GENUINE_BOT_BLOCK_PHRASES = [
  "bot was blocked",
  "user is deactivated",
  "chat not found",
  "peer_id_invalid",
  "dialog_suspended",
] as const

export function isProviderUserBlockedError(message: string): boolean {
  const lower = message.toLowerCase()
  return GENUINE_BOT_BLOCK_PHRASES.some((phrase) => lower.includes(phrase))
}

export type DispatchWebinarSlotsOptions = {
  now?: Date
  enrollmentId?: string
}

export async function dispatchWebinarSlots(
  options: Date | DispatchWebinarSlotsOptions = {},
): Promise<number> {
  const now =
    options instanceof Date ? options : (options.now ?? new Date())
  const enrollmentId =
    options instanceof Date ? undefined : options.enrollmentId

  const dueRows = await webinarCalendarService.listDueEnrollments({
    now,
    limit: enrollmentId ? 1 : 100,
    enrollmentId,
  })

  if (dueRows.length === 0) {
    return 0
  }

  let sentCount = 0

  for (const { enrollment: candidate, contact, contactInbox } of dueRows) {
    // Atomically claim the enrollment lease so concurrent cron + immediate `/start`
    // dispatches can never send the same pending slot twice.
    const claimedEnrollment =
      await webinarCalendarService.claimEnrollmentForDispatch({
        enrollmentId: candidate.id,
        now,
      })

    if (!claimedEnrollment) {
      continue
    }

    const updatedSlots: WebinarScheduledSlot[] = []

    for (const slot of claimedEnrollment.scheduledJobs) {
      if (slot.status !== "pending") {
        updatedSlots.push(slot)
        continue
      }

      const dueMs = new Date(slot.dueAt).getTime()
      if (Number.isNaN(dueMs) || dueMs > now.getTime()) {
        updatedSlots.push(slot)
        continue
      }

      if (contact.blockedAt) {
        updatedSlots.push({
          ...slot,
          status: "held_blocked",
          error: "Contact has blocked the bot",
        })
        continue
      }

      try {
        const { integration, ctx } =
          await resolveIntegrationContextFromContactInbox({
            workspaceId: claimedEnrollment.workspaceId,
            contactInbox,
          })

        const buttons = (slot.buttons ?? []).map((btn) => ({
          id: createId(),
          label: btn.label,
          buttonType: buttonTypes.enum.openWebsite,
          beforeStep: {
            id: createId(),
            stepType: stepTypes.enum.openWebsite,
            url: btn.url,
          },
          steps: [],
        }))

        const stepPayload = slot.imageUrl
          ? {
              id: createId(),
              stepType: stepTypes.enum.sendImage,
              url: slot.imageUrl,
              caption: slot.text,
              buttons,
            }
          : {
              id: createId(),
              stepType: stepTypes.enum.sendText,
              content: slot.text,
              buttons,
            }

        const response = await integration.runChannelHandler(
          "message",
          "sendFlowStep",
          {
            ctx,
            data: {
              contact: {
                id: contact.id,
                sourceId: contactInbox.sourceId,
              },
              flowId: claimedEnrollment.eventId,
              step: stepPayload as never,
            },
          },
        )

        updatedSlots.push({
          ...slot,
          status: "sent",
          providerMessageId: response?.messageIds?.[0] ?? null,
          sentAt: new Date().toISOString(),
          error: null,
        })
        sentCount += 1
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err)
        if (isProviderUserBlockedError(message)) {
          try {
            await contactService.block({
              workspaceId: claimedEnrollment.workspaceId,
              id: contact.id,
            })
          } catch (blockErr) {
            logger.warn(
              { err: blockErr, contactId: contact.id },
              "Failed to mark contact blocked after webinar user-blocked error",
            )
          }
          updatedSlots.push({
            ...slot,
            status: "held_blocked",
            error: message,
          })
        } else {
          logger.error(
            {
              err,
              enrollmentId: claimedEnrollment.id,
              slotKey: slot.slotKey,
              workspaceId: claimedEnrollment.workspaceId,
            },
            "Webinar slot dispatch failed",
          )
          updatedSlots.push({
            ...slot,
            status: "failed",
            error: message,
          })
        }
      }
    }

    // Always finalize `nextDueAt` back to the true remaining pending schedule
    // (clearing the short-lived claim lease even if no slot mutated).
    await webinarCalendarService.saveEnrollmentSlots({
      enrollmentId: claimedEnrollment.id,
      slots: updatedSlots,
    })
  }

  return sentCount
}
