"use server"

import { maxIntegrationService, workspaceService } from "@chatbotx.io/business"
import { auditService } from "@chatbotx.io/business/audit"
import type { MaxAuthValue } from "@chatbotx.io/integration-max"
import {
  type WorkspaceIdAndIdRequestParams,
  workspaceIdAndIdRequestParams,
} from "@/features/common/schema"
import { integrations } from "@/integration"
import { logger } from "@/lib/log"
import { workspaceActionClientAllowExpired } from "@/lib/safe-action"

export const disconnectMaxAction = workspaceActionClientAllowExpired
  .bindArgsSchemas(workspaceIdAndIdRequestParams)
  .action(
    async ({
      bindArgsParsedInputs: [workspaceId, id],
    }: {
      bindArgsParsedInputs: WorkspaceIdAndIdRequestParams
    }) => {
      const [integrationMax, workspace] = await Promise.all([
        maxIntegrationService.findByIdForWorkspace({ id, workspaceId }),
        workspaceService.findById({ id: workspaceId }),
      ])

      try {
        await integrations.max.disconnect(integrationMax.auth as MaxAuthValue)
      } catch (error) {
        logger.warn(
          { err: error },
          "MAX disconnect API call failed — proceeding with local cleanup",
        )
      }

      await maxIntegrationService.disconnect({
        workspaceId,
        id: integrationMax.id,
        inboxId: integrationMax.inboxId,
        ownerId: workspace.ownerId,
      })

      await auditService.record({
        action: "disconnect",
        detail: `disconnected the MAX channel (#${integrationMax.id})`,
      })
    },
  )
