"use server"

import {
  hasWorkspaceAccess,
  maxIntegrationService,
  userQuotaService,
  workspaceService,
} from "@chatbotx.io/business"
import { auditService } from "@chatbotx.io/business/audit"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import type { UserModel } from "@chatbotx.io/database/types"
import { redirect } from "next/navigation"
import { isCloud } from "@/env"
import { integrations } from "@/integration"
import { logger } from "@/lib/log"
import { buildBrokerCallbackUrl } from "@/lib/oauth-broker"
import { authActionClient } from "@/lib/safe-action"
import { validateMaxNetworkInputs } from "../network-guard"
import { type ConnectMaxRequest, connectMaxRequest } from "../schema/request"

export const connectMaxAction = authActionClient
  .inputSchema(connectMaxRequest)
  .action(
    async ({
      parsedInput,
      ctx,
    }: {
      parsedInput: ConnectMaxRequest
      ctx: { user: UserModel }
    }) => {
      try {
        const workspaceId = parsedInput.workspaceId ?? undefined

        await validateMaxNetworkInputs({
          proxyUrl: parsedInput.proxyUrl,
          apiBaseUrl: parsedInput.apiBaseUrl,
        })

        const botData = await integrations.max.runAction("connect", {
          botToken: parsedInput.botToken,
          proxyUrl: parsedInput.proxyUrl,
          apiBaseUrl: parsedInput.apiBaseUrl,
        })

        let ownerId = ctx.user.id
        if (workspaceId) {
          if (!(await hasWorkspaceAccess({ workspaceId, user: ctx.user }))) {
            throw new ChatbotXException("Workspace not found", "notFound", 404)
          }
          const workspace = await workspaceService.findOrFail({
            where: { id: workspaceId },
          })
          ownerId = workspace.ownerId
        }

        if (!workspaceId && isCloud()) {
          const { blocked, reason } = await userQuotaService.getAccessState(
            ctx.user.id,
          )
          if (blocked) {
            throw reason === "mac"
              ? new ChatbotXException(
                  "Monthly active contact limit reached",
                  "macLimitReached",
                  403,
                )
              : new ChatbotXException("Trial expired", "trialExpired", 403)
          }
        }

        const webhookUrl = buildBrokerCallbackUrl(
          `/integrations/max/webhook?botId=${botData.id}`,
        )

        const result = await maxIntegrationService.connect({
          workspaceId,
          ownerId,
          createdBy: ctx.user.id,
          botId: botData.id,
          botUsername: botData.username || botData.name,
          botToken: parsedInput.botToken,
          webhookUrl,
          proxyUrl: parsedInput.proxyUrl,
          apiBaseUrl: parsedInput.apiBaseUrl,
          onConnected: async ({ webhookSecretToken }) => {
            await integrations.max.runAction("registerWebhook", {
              botToken: parsedInput.botToken,
              webhookUrl,
              secretToken: webhookSecretToken,
              proxyUrl: parsedInput.proxyUrl,
              apiBaseUrl: parsedInput.apiBaseUrl,
            })
          },
        })

        if (result.createdWorkspace) {
          await auditService.record({
            userId: ctx.user.id,
            workspaceId: result.workspaceId,
            action: "create",
            detail: `created the workspace (#${result.workspaceId})`,
          })
        }

        if (result.wasCreated) {
          await auditService.record({
            workspaceId: result.workspaceId,
            action: "connect",
            detail: `connected a new MAX channel (#${result.integrationId})`,
          })
        }

        return { workspaceId: result.workspaceId }
      } catch (error) {
        if (error instanceof ChatbotXException) {
          if (error.code === "channelDuplicated" && parsedInput.workspaceId) {
            redirect(
              `/space/${parsedInput.workspaceId}/settings/channels?channel=max&error=duplicated`,
            )
          }
          throw error
        }

        logger.error({ err: error }, "Failed to connect MAX bot")
        throw new ChatbotXException(
          "Failed to connect MAX. Please check the bot token and try again.",
        )
      }
    },
  )
