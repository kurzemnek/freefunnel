"use server"

import {
  assertPublicUrl,
  hasWorkspaceAccess,
  telegramIntegrationService,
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
import {
  type ConnectTelegramRequest,
  connectTelegramRequest,
} from "../schema/request"

const BLOCKED_DOCKER_HOSTS = new Set([
  "postgres",
  "redis",
  "filesystem",
  "realtime",
  "mcp-server",
  "javascript-executor",
  "metadata.google.internal",
])

async function validateTelegramNetworkInputs(input: {
  proxyUrl?: string
  apiBaseUrl?: string
}): Promise<void> {
  if (input.apiBaseUrl) {
    const parsedApi = new URL(input.apiBaseUrl)
    if (parsedApi.protocol.toLowerCase() !== "https:") {
      throw new ChatbotXException(
        "Для API-сервера разрешён только протокол https://",
        "validationError",
        400,
      )
    }
    const apiHost = parsedApi.hostname.toLowerCase().replace(/^\[|\]$/g, "")
    if (
      BLOCKED_DOCKER_HOSTS.has(apiHost) ||
      apiHost === "169.254.169.254" ||
      apiHost.startsWith("169.254.") ||
      apiHost.endsWith(":a9fe:a9fe")
    ) {
      throw new ChatbotXException(
        "Указанный адрес API-сервера заблокирован политикой безопасности",
        "validationError",
        400,
      )
    }
    if (process.env.FF_ALLOW_PRIVATE_API_BASE_URL !== "true") {
      try {
        await assertPublicUrl(input.apiBaseUrl, "Telegram API base URL")
      } catch {
        throw new ChatbotXException(
          "Для API-сервера разрешены только публичные HTTPS-адреса",
          "validationError",
          400,
        )
      }
    }
  }

  if (input.proxyUrl) {
    const parsedProxy = new URL(input.proxyUrl)
    const proxyHost = parsedProxy.hostname.toLowerCase().replace(/^\[|\]$/g, "")
    if (
      BLOCKED_DOCKER_HOSTS.has(proxyHost) ||
      proxyHost === "169.254.169.254" ||
      proxyHost.startsWith("169.254.") ||
      proxyHost.endsWith(":a9fe:a9fe")
    ) {
      throw new ChatbotXException(
        "Адрес прокси недопустим (внутренние сервисы и метаданные запрещены)",
        "validationError",
        400,
      )
    }
    const allowPrivateProxy =
      process.env.FF_ALLOW_PRIVATE_PROXY !== "false" ||
      proxyHost === "172.18.0.1"
    if (!allowPrivateProxy) {
      const httpProbeUrl = `http://${parsedProxy.host}`
      try {
        await assertPublicUrl(httpProbeUrl, "Telegram proxy URL")
      } catch {
        throw new ChatbotXException(
          "Приватные адреса прокси отключены политикой сервера",
          "validationError",
          400,
        )
      }
    }
  }
}

export const connectTelegramAction = authActionClient
  .inputSchema(connectTelegramRequest)
  .action(
    async ({
      parsedInput,
      ctx,
    }: {
      parsedInput: ConnectTelegramRequest
      ctx: { user: UserModel }
    }) => {
      try {
        const workspaceId = parsedInput.workspaceId ?? undefined

        await validateTelegramNetworkInputs({
          proxyUrl: parsedInput.proxyUrl,
          apiBaseUrl: parsedInput.apiBaseUrl,
        })

        // Validate bot token and fetch bot info from Telegram
        const botData = await integrations.telegram.runAction("connect", {
          botToken: parsedInput.botToken,
          proxyUrl: parsedInput.proxyUrl,
          apiBaseUrl: parsedInput.apiBaseUrl,
        })

        // Resolve ownerId before the transaction to avoid an extra read inside it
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

        const result = await telegramIntegrationService.connect({
          workspaceId,
          ownerId,
          createdBy: ctx.user.id,
          botId: botData.id,
          botUsername: botData.username,
          botToken: parsedInput.botToken,
          proxyUrl: parsedInput.proxyUrl,
          apiBaseUrl: parsedInput.apiBaseUrl,
          onConnected: async ({ webhookSecretToken }) => {
            // Register webhook URL with Telegram
            const webhookUrl = buildBrokerCallbackUrl(
              `/integrations/telegram/webhook?botId=${botData.id}`,
            )
            await integrations.telegram.runAction("registerWebhook", {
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
            detail: `connected a new Telegram channel (#${result.integrationId})`,
          })
        }

        return { workspaceId: result.workspaceId }
      } catch (error) {
        if (error instanceof ChatbotXException) {
          if (error.code === "channelDuplicated" && parsedInput.workspaceId) {
            redirect(
              `/space/${parsedInput.workspaceId}/settings/channels?channel=telegram&error=duplicated`,
            )
          }
          throw error
        }

        logger.error(error, "Failed to connect Telegram bot")
        throw new ChatbotXException(
          "Failed to connect Telegram. Please check the bot token and try again.",
        )
      }
    },
  )
