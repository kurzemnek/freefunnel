"use server"

import { communityBundleService } from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { workspaceActionClient } from "@/lib/safe-action"

const MAX_SOURCE_CHARS = 3 * 1024 * 1024

const flowsGuardedClient = workspaceActionClient.use(({ ctx, next }) => {
  if (!hasWorkspacePermission(ctx.workspaceMemberPermissions, "flows")) {
    throw new ChatbotXException(
      "Недостаточно прав для импорта и экспорта связок сценариев",
      "forbidden",
      403,
    )
  }
  return next()
})

export const exportCommunityBundleAction = flowsGuardedClient
  .bindArgsSchemas([zodBigintAsString()])
  .inputSchema(
    z.object({
      name: z.string().trim().min(1, "Укажите название связки").max(160),
      description: z.string().trim().max(2000).optional(),
      authorName: z.string().trim().max(120).optional(),
      flowIds: z.array(zodBigintAsString()).max(50).default([]),
      miniLandingIds: z.array(zodBigintAsString()).max(20).default([]),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    const result = await communityBundleService.exportWorkspaceBundle({
      workspaceId,
      name: parsedInput.name,
      description: parsedInput.description,
      authorName: parsedInput.authorName,
      flowIds: parsedInput.flowIds,
      miniLandingIds: parsedInput.miniLandingIds,
    })

    return {
      code: result.code,
      jsonString: result.jsonString,
      summary: result.summary,
    }
  })

export const exportSavedTemplateCodeAction = flowsGuardedClient
  .bindArgsSchemas([zodBigintAsString()])
  .inputSchema(
    z.object({
      templateId: zodBigintAsString(),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    const result = await communityBundleService.exportFromSavedTemplate({
      workspaceId,
      templateId: parsedInput.templateId,
    })

    return {
      code: result.code,
      jsonString: result.jsonString,
      summary: result.summary,
    }
  })

export const previewCommunityBundleAction = flowsGuardedClient
  .bindArgsSchemas([zodBigintAsString()])
  .inputSchema(
    z.object({
      source: z.string().trim().min(1).max(MAX_SOURCE_CHARS),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { summary } = await communityBundleService.resolveSource(
      parsedInput.source,
    )
    return { summary }
  })

export const importCommunityBundleAction = flowsGuardedClient
  .bindArgsSchemas([zodBigintAsString()])
  .inputSchema(
    z.object({
      source: z.string().trim().min(1).max(MAX_SOURCE_CHARS),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput, ctx }) => {
    const result = await communityBundleService.importBundle({
      workspaceId,
      installedBy: ctx.user.id,
      rawCodeOrJsonOrUrl: parsedInput.source,
    })

    revalidatePath(`/space/${workspaceId}/flows`)
    revalidatePath(`/space/${workspaceId}/templates`)
    revalidatePath(`/space/${workspaceId}/mini-landings`)
    revalidatePath(`/space/${workspaceId}/lead-forms`)

    return result
  })
