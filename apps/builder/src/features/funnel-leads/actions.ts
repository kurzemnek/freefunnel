"use server"

import {
  createFunnelLeadFormRequest,
  funnelLeadService,
  updateFunnelLeadFormRequest,
} from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { workspaceIdrequestParams } from "@/features/common/schema"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { workspaceActionClient } from "@/lib/safe-action"

const funnelLeadsActionClient = workspaceActionClient.use(({ ctx, next }) => {
  if (!hasWorkspacePermission(ctx.workspaceMemberPermissions, "flows")) {
    throw new ChatbotXException(
      "Недостаточно прав для управления формами и мини-лендингами",
      "forbidden",
      403,
    )
  }
  return next()
})

function revalidateFunnelPaths(workspaceId: string, slug?: string) {
  revalidatePath(`/space/${workspaceId}/lead-forms`)
  revalidatePath(`/space/${workspaceId}/mini-landings`)
  if (slug) {
    revalidatePath(`/p/${slug}`)
  }
}

export const createFunnelLeadFormAction = funnelLeadsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(createFunnelLeadFormRequest)
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput, ctx }) => {
    const created = await funnelLeadService.createForm({
      workspaceId,
      data: parsedInput,
      canEditCustomCode: hasWorkspacePermission(
        ctx.workspaceMemberPermissions,
        "superAdmin",
      ),
    })
    revalidateFunnelPaths(workspaceId, created.slug)
    return created
  })

export const updateFunnelLeadFormAction = funnelLeadsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(updateFunnelLeadFormRequest)
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput, ctx }) => {
    const updated = await funnelLeadService.updateForm({
      workspaceId,
      data: parsedInput,
      canEditCustomCode: hasWorkspacePermission(
        ctx.workspaceMemberPermissions,
        "superAdmin",
      ),
    })
    revalidateFunnelPaths(workspaceId, updated.slug)
    return updated
  })

export const duplicateFunnelLeadFormAction = funnelLeadsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(
    z.object({
      id: zodBigintAsString(),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    const duplicated = await funnelLeadService.duplicateForm({
      workspaceId,
      id: parsedInput.id,
    })
    revalidateFunnelPaths(workspaceId, duplicated.slug)
    return duplicated
  })

export const deleteFunnelLeadFormAction = funnelLeadsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(
    z.object({
      id: zodBigintAsString(),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    await funnelLeadService.deleteForm({
      workspaceId,
      id: parsedInput.id,
    })
    revalidateFunnelPaths(workspaceId)
    return { ok: true }
  })

export const listFunnelSubmissionsAction = funnelLeadsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(
    z.object({
      workspaceId: zodBigintAsString().optional(),
      formId: zodBigintAsString().optional(),
      slug: z.string().trim().max(80).optional(),
      limit: z.number().int().min(1).max(500).optional(),
    }),
  )
  .action(
    async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) =>
      await funnelLeadService.listRecentSubmissions({
        workspaceId,
        formId: parsedInput.formId,
        slug: parsedInput.slug,
        limit: parsedInput.limit,
      }),
  )

export const promoteAbWinnerAction = funnelLeadsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(
    z.object({
      id: zodBigintAsString(),
      winner: z.enum(["a", "b"]),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput, ctx }) => {
    const updated = await funnelLeadService.promoteAbWinner({
      workspaceId,
      id: parsedInput.id,
      winner: parsedInput.winner,
      canEditCustomCode: hasWorkspacePermission(
        ctx.workspaceMemberPermissions,
        "superAdmin",
      ),
    })
    revalidateFunnelPaths(workspaceId, updated.slug)
    return updated
  })

export const listWorkspaceTestContactsAction = funnelLeadsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(
    z.object({
      search: z.string().trim().max(120).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }),
  )
  .action(
    async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) =>
      await funnelLeadService.listWorkspaceTestContacts({
        workspaceId,
        search: parsedInput.search,
        limit: parsedInput.limit,
      }),
  )

export const resetContactAndTestFunnelAction = funnelLeadsActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(
    z.object({
      contactId: zodBigintAsString(),
      contactInboxId: zodBigintAsString().optional(),
      flowId: zodBigintAsString().optional(),
      formId: zodBigintAsString().optional(),
      clearTags: z.boolean().optional(),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    const result = await funnelLeadService.resetContactAndTestFunnel({
      workspaceId,
      contactId: parsedInput.contactId,
      contactInboxId: parsedInput.contactInboxId,
      flowId: parsedInput.flowId,
      formId: parsedInput.formId,
      clearTags: parsedInput.clearTags,
    })
    revalidateFunnelPaths(workspaceId)
    return result
  })
