"use server"

import {
  createRuIntegrationRuleRequest,
  deleteRuIntegrationRuleRequest,
  ruIntegrationService,
  runRuIntegrationTestRequest,
  updateRuIntegrationRuleRequest,
} from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { revalidatePath } from "next/cache"
import { workspaceIdrequestParams } from "@/features/common/schema"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { workspaceActionClient } from "@/lib/safe-action"

const ruIntegrationsActionClient = workspaceActionClient.use(
  ({ ctx, next }) => {
    if (!hasWorkspacePermission(ctx.workspaceMemberPermissions, "superAdmin")) {
      throw new ChatbotXException(
        "Настройка платёжных ключей и CRM доступна только администратору воркспейса",
        "forbidden",
        403,
      )
    }
    return next()
  },
)

function revalidateRuIntegrationPaths(workspaceId: string) {
  revalidatePath(`/space/${workspaceId}/ru-integrations`)
  revalidatePath(`/space/${workspaceId}/settings/integrations/ru-payments-crm`)
}

export const createRuIntegrationRuleAction = ruIntegrationsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(createRuIntegrationRuleRequest)
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    const rule = await ruIntegrationService.createRule({
      workspaceId,
      data: parsedInput,
    })
    revalidateRuIntegrationPaths(workspaceId)
    return rule
  })

export const updateRuIntegrationRuleAction = ruIntegrationsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(updateRuIntegrationRuleRequest)
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    const rule = await ruIntegrationService.updateRule({
      workspaceId,
      data: parsedInput,
    })
    revalidateRuIntegrationPaths(workspaceId)
    return rule
  })

export const deleteRuIntegrationRuleAction = ruIntegrationsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(deleteRuIntegrationRuleRequest)
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    await ruIntegrationService.deleteRule({
      workspaceId,
      id: parsedInput.id,
    })
    revalidateRuIntegrationPaths(workspaceId)
    return { ok: true }
  })

export const runRuIntegrationTestAction = ruIntegrationsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(runRuIntegrationTestRequest)
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    try {
      const result = await ruIntegrationService.runTestEvent({
        workspaceId,
        ruleId: parsedInput.ruleId,
      })
      revalidateRuIntegrationPaths(workspaceId)
      return result
    } catch (error) {
      revalidateRuIntegrationPaths(workspaceId)
      throw error
    }
  })
