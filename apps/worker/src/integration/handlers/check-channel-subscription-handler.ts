import { contactCustomFieldService } from "@chatbotx.io/business"
import type { CheckChannelSubscriptionStepSchema } from "@chatbotx.io/flow-config"
import { logger } from "../../lib/logger"
import {
  allIntegrations,
  integrationService,
} from "../../services/integrations"
import type { ExecuteStepProps } from "./flow"
import type { ExecuteStepResult } from "./step"

type ChannelAuthMetadata = {
  proxyUrl?: string
  apiBaseUrl?: string
}

export async function handleCheckChannelSubscription({
  conversation,
  contactInbox,
  step,
}: ExecuteStepProps<CheckChannelSubscriptionStepSchema>): Promise<ExecuteStepResult> {
  if (!contactInbox) {
    return {
      status: "error",
      errorMessage: "Missing contact inbox",
      result: null,
    }
  }

  const channel = contactInbox.channel
  let channelId = ""
  if (channel === "telegram") {
    channelId = step.telegramChannelId.trim()
  } else if (channel === "max") {
    channelId = step.maxChannelId.trim()
  }

  if (channel !== "telegram" && channel !== "max") {
    return {
      status: "error",
      errorMessage: `Channel "${channel}" does not support channel subscription checks`,
      result: null,
    }
  }

  if (!channelId) {
    return {
      status: "error",
      errorMessage: `Target channel ID is not configured for ${channel}`,
      result: null,
    }
  }

  try {
    const integrationRow =
      await integrationService.getIntegrationFromContactInbox(contactInbox)
    const auth = integrationRow.auth as {
      secretText?: string
      metadata?: ChannelAuthMetadata
    }
    const botToken = auth?.secretText?.trim()
    if (!botToken) {
      return {
        status: "error",
        errorMessage: `Missing bot token for ${channel} inbox`,
        result: null,
      }
    }

    const integration = allIntegrations[channel]
    if (!integration) {
      return {
        status: "error",
        errorMessage: `Integration not registered for ${channel}`,
        result: null,
      }
    }

    const membership = (await integration.runAction("checkChannelMember", {
      botToken,
      channelId,
      userId: contactInbox.sourceId,
      proxyUrl: auth.metadata?.proxyUrl,
      apiBaseUrl: auth.metadata?.apiBaseUrl,
    })) as { subscribed: boolean; status: string }

    if (step.saveToCustomFieldId) {
      try {
        await contactCustomFieldService.setValueByKey({
          workspaceId: conversation.workspaceId,
          contactId: conversation.contactId,
          keyword: step.saveToCustomFieldId,
          value: membership.subscribed ? "true" : "false",
          contactInboxId: contactInbox.id,
          allowBotFields: true,
        })
      } catch (fieldErr: unknown) {
        logger.warn(
          {
            err: fieldErr,
            workspaceId: conversation.workspaceId,
            contactId: conversation.contactId,
            customFieldId: step.saveToCustomFieldId,
          },
          "Failed to persist subscription check result into custom field",
        )
      }
    }

    return {
      status: membership.subscribed ? "success" : "skip",
      result: membership,
    }
  } catch (err: unknown) {
    const errorMessage =
      err instanceof Error
        ? err.message
        : "Channel membership verification failed"
    logger.warn(
      {
        err,
        workspaceId: conversation.workspaceId,
        contactId: conversation.contactId,
        channel,
        channelId,
      },
      "Channel subscription check failed (fail-closed -> error state)",
    )
    return {
      status: "error",
      errorMessage,
      result: null,
    }
  }
}
