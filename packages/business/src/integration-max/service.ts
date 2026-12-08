import {
  and,
  type DatabaseClient,
  db,
  eq,
  findOrFail,
  isDatabaseError,
} from "@chatbotx.io/database/client"
import { integrationTypes } from "@chatbotx.io/database/partials"
import { integrationMaxModel } from "@chatbotx.io/database/schema"
import type { IntegrationMaxModel } from "@chatbotx.io/database/types"
import { createId } from "@chatbotx.io/utils"
import { BaseService } from "../base.service"
import { ChatbotXException } from "../errors"
import { connectChannelIntegration } from "../inbox/connect-channel"
import { inboxService } from "../inbox/service"
import { workspaceService } from "../workspace"
import { generateSigningSecret } from "../workspace-api-token/credentials"
import type { IntegrationMaxResource } from "./schema"

const UNIQUE_VIOLATION_CODE = "23505"
const generateWebhookSecret = () => generateSigningSecret()

export class MaxIntegrationService extends BaseService {
  async listByWorkspace(
    where: Partial<Pick<IntegrationMaxModel, "workspaceId">>,
  ): Promise<IntegrationMaxResource[]> {
    const conditions = where.workspaceId
      ? eq(integrationMaxModel.workspaceId, where.workspaceId)
      : undefined
    return await db
      .select({
        id: integrationMaxModel.id,
        botId: integrationMaxModel.botId,
        name: integrationMaxModel.name,
        workspaceId: integrationMaxModel.workspaceId,
        inboxId: integrationMaxModel.inboxId,
        createdAt: integrationMaxModel.createdAt,
        updatedAt: integrationMaxModel.updatedAt,
      })
      .from(integrationMaxModel)
      .where(conditions)
  }

  async findByIdForWorkspace(input: {
    id: string
    workspaceId: string
  }): Promise<IntegrationMaxModel> {
    return await findOrFail({
      table: integrationMaxModel,
      where: { id: input.id, workspaceId: input.workspaceId },
      message: "Integration MAX not found",
    })
  }

  async findByInboxIdForWorkspace(input: {
    inboxId: string
    workspaceId: string
  }): Promise<IntegrationMaxModel> {
    return await findOrFail({
      table: integrationMaxModel,
      where: { inboxId: input.inboxId, workspaceId: input.workspaceId },
      message: "Integration MAX not found",
    })
  }

  async findByBotId(botId: string): Promise<IntegrationMaxModel | null> {
    return (
      (await db.query.integrationMaxModel.findFirst({
        where: { botId },
      })) ?? null
    )
  }

  async connect(input: {
    workspaceId?: string
    ownerId: string
    createdBy: string
    botId: string
    botUsername: string
    botToken: string
    webhookUrl?: string
    proxyUrl?: string | null
    apiBaseUrl?: string | null
    onConnected: (ctx: {
      integrationId: string
      webhookSecretToken: string
    }) => Promise<void>
  }): Promise<{
    workspaceId: string
    createdWorkspace: boolean
    wasCreated: boolean
    integrationId: string
  }> {
    const {
      ownerId,
      createdBy,
      botId,
      botUsername,
      botToken,
      webhookUrl,
      proxyUrl,
      apiBaseUrl,
      onConnected,
    } = input
    let { workspaceId } = input

    try {
      return await db.transaction(async (tx) => {
        const webhookSecretToken = generateWebhookSecret()
        const trimmedProxy = proxyUrl?.trim() || undefined
        const trimmedApiBase = apiBaseUrl?.trim() || undefined
        const auth = {
          authType: "secretText" as const,
          secretText: botToken,
          metadata: {
            webhookSecretToken,
            ...(webhookUrl ? { webhookUrl } : {}),
            ...(trimmedProxy ? { proxyUrl: trimmedProxy } : {}),
            ...(trimmedApiBase ? { apiBaseUrl: trimmedApiBase } : {}),
          },
        }
        let createdWorkspace = false
        let effectiveOwnerId = ownerId

        if (!workspaceId) {
          const workspace = await workspaceService.create({
            tx,
            createdBy,
            data: {
              name: botUsername,
              timezone: "Europe/Moscow",
              ownerId: createdBy,
            },
          })
          workspaceId = workspace.id
          effectiveOwnerId = createdBy
          createdWorkspace = true
        }

        const integrationId = createId()
        const { wasCreated } = await connectChannelIntegration({
          tx,
          ownerId: effectiveOwnerId,
          inboxData: {
            id: createId(),
            workspaceId,
            name: botUsername,
            channel: integrationTypes.enum.max,
            sourceId: botId,
          },
          insertIntegration: async (inboxId) => {
            await tx.insert(integrationMaxModel).values({
              id: integrationId,
              inboxId,
              workspaceId: workspaceId as string,
              botId,
              name: botUsername,
              auth,
            })
          },
        })

        await onConnected({ integrationId, webhookSecretToken })

        return {
          workspaceId,
          createdWorkspace,
          wasCreated,
          integrationId,
        }
      })
    } catch (error) {
      if (
        isDatabaseError(error) &&
        error.cause.code === UNIQUE_VIOLATION_CODE
      ) {
        throw new ChatbotXException("MAX bot already connected")
      }
      throw error
    }
  }

  async disconnect(input: {
    workspaceId: string
    id: string
    inboxId: string
    ownerId: string
    tx?: DatabaseClient
  }): Promise<void> {
    const { workspaceId, id, inboxId, ownerId, tx } = input

    const run = async (client: DatabaseClient) => {
      await client
        .delete(integrationMaxModel)
        .where(
          and(
            eq(integrationMaxModel.id, id),
            eq(integrationMaxModel.workspaceId, workspaceId),
          ),
        )
      await inboxService.disconnect({
        inboxId,
        ownerId,
        workspaceId,
        reason: "manual",
        tx: client,
      })
    }

    if (tx) {
      await run(tx)
      return
    }
    await db.transaction(run)
  }
}

export const maxIntegrationService = new MaxIntegrationService()
