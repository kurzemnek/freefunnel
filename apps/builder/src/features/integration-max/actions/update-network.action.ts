"use server"

import { maxIntegrationService } from "@chatbotx.io/business"
import { auditService } from "@chatbotx.io/business/audit"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { and, db, eq } from "@chatbotx.io/database/client"
import { integrationMaxModel } from "@chatbotx.io/database/schema"
import { revalidatePath } from "next/cache"
import {
  type WorkspaceIdAndIdRequestParams,
  workspaceIdAndIdRequestParams,
} from "@/features/common/schema"
import { integrations } from "@/integration"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { logger } from "@/lib/log"
import { buildBrokerCallbackUrl } from "@/lib/oauth-broker"
import { workspaceActionClient } from "@/lib/safe-action"
import { validateMaxNetworkInputs } from "../network-guard"
import {
  type UpdateMaxNetworkRequest,
  updateMaxNetworkRequest,
} from "../schema/request"

type StoredMaxAuth = {
  authType?: string
  secretText?: string
  metadata?: {
    webhookSecretToken?: string
    webhookUrl?: string
    proxyUrl?: string
    apiBaseUrl?: string
    [key: string]: unknown
  }
}

export const updateMaxNetworkAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdAndIdRequestParams)
  .inputSchema(updateMaxNetworkRequest)
  .action(
    async ({
      bindArgsParsedInputs: [workspaceId, id],
      parsedInput,
      ctx,
    }: {
      bindArgsParsedInputs: WorkspaceIdAndIdRequestParams
      parsedInput: UpdateMaxNetworkRequest
      ctx: { workspaceMemberPermissions: Record<string, unknown> }
    }) => {
      if (
        !hasWorkspacePermission(ctx.workspaceMemberPermissions, "superAdmin")
      ) {
        throw new ChatbotXException(
          "Недостаточно прав для изменения настроек сети канала",
          "forbidden",
          403,
        )
      }

      const trimmedProxy = parsedInput.proxyUrl?.trim() || undefined
      const trimmedApiBase = parsedInput.apiBaseUrl?.trim() || undefined

      await validateMaxNetworkInputs({
        proxyUrl: trimmedProxy,
        apiBaseUrl: trimmedApiBase,
      })

      const integrationMax = await maxIntegrationService.findByIdForWorkspace({
        id,
        workspaceId,
      })

      const storedAuth = (integrationMax.auth ?? {}) as StoredMaxAuth
      const botToken = storedAuth.secretText
      if (!botToken) {
        throw new ChatbotXException(
          "Токен бота MAX не найден в конфигурации канала",
          "notFound",
          404,
        )
      }

      try {
        await integrations.max.runAction("connect", {
          botToken,
          proxyUrl: trimmedProxy,
          apiBaseUrl: trimmedApiBase,
        })

        const webhookSecretToken = storedAuth.metadata?.webhookSecretToken
        const webhookUrl =
          storedAuth.metadata?.webhookUrl ||
          buildBrokerCallbackUrl(
            `/integrations/max/webhook?botId=${integrationMax.botId}`,
          )

        if (webhookSecretToken) {
          await integrations.max.runAction("registerWebhook", {
            botToken,
            webhookUrl,
            secretToken: webhookSecretToken,
            proxyUrl: trimmedProxy,
            apiBaseUrl: trimmedApiBase,
          })
        }
      } catch (error) {
        logger.warn({ err: error }, "MAX network check failed during update")
        throw new ChatbotXException(
          "Не удалось подключиться к API MAX через указанные настройки прокси/сети. Проверьте адрес и доступность прокси.",
          "validationError",
          400,
        )
      }

      const {
        proxyUrl: _oldProxy,
        apiBaseUrl: _oldApi,
        ...restMetadata
      } = storedAuth.metadata ?? {}

      const nextAuth = {
        ...storedAuth,
        authType: "secretText" as const,
        secretText: botToken,
        metadata: {
          ...restMetadata,
          ...(trimmedProxy ? { proxyUrl: trimmedProxy } : {}),
          ...(trimmedApiBase ? { apiBaseUrl: trimmedApiBase } : {}),
        },
      }

      await db
        .update(integrationMaxModel)
        .set({
          auth: nextAuth,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(integrationMaxModel.id, id),
            eq(integrationMaxModel.workspaceId, workspaceId),
          ),
        )

      await auditService.record({
        workspaceId,
        action: "update",
        detail: `updated network settings for MAX channel (#${integrationMax.id})`,
      })

      revalidatePath(`/space/${workspaceId}/settings/channels/max`)
      return { updated: true }
    },
  )
