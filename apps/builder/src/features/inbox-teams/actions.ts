"use server"

import { inboxTeamService } from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { workspaceIdrequestParams } from "@/features/common/schema"
import {
  hasWorkspacePermission,
  type PermissionsInput,
} from "@/lib/auth/permission-routes"
import { workspaceActionClient } from "@/lib/safe-action"

function assertSuperAdmin(permissions: PermissionsInput) {
  if (!hasWorkspacePermission(permissions, "superAdmin")) {
    throw new ChatbotXException(
      "Недостаточно прав для управления командами диалогов.",
      "forbidden",
      403,
    )
  }
}

const createInboxTeamSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Укажите название команды")
    .max(120, "Название слишком длинное"),
  userIds: z.array(zodBigintAsString()).default([]),
})

const updateInboxTeamSchema = z.object({
  inboxTeamId: zodBigintAsString(),
  name: z
    .string()
    .trim()
    .min(1, "Укажите название команды")
    .max(120, "Название слишком длинное"),
  userIds: z.array(zodBigintAsString()).default([]),
})

const deleteInboxTeamSchema = z.object({
  inboxTeamId: zodBigintAsString(),
})

export const createInboxTeamAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(createInboxTeamSchema)
  .action(async ({ ctx, parsedInput, bindArgsParsedInputs: [workspaceId] }) => {
    assertSuperAdmin(ctx.workspaceMemberPermissions)

    const uniqueUserIds = Array.from(new Set(parsedInput.userIds))
    const created = await inboxTeamService.create({
      workspaceId,
      data: {
        name: parsedInput.name,
        userIds: uniqueUserIds,
      },
    })

    revalidatePath(`/space/${workspaceId}/settings/inbox-teams`)
    return { id: created.id }
  })

export const updateInboxTeamAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(updateInboxTeamSchema)
  .action(async ({ ctx, parsedInput, bindArgsParsedInputs: [workspaceId] }) => {
    assertSuperAdmin(ctx.workspaceMemberPermissions)

    const { inboxTeamId, name } = parsedInput
    const desiredUserIds = Array.from(new Set(parsedInput.userIds))

    await inboxTeamService.update({ workspaceId, inboxTeamId }, { name })

    const currentUserIds = await inboxTeamService.listUserIdsByTeamId({
      workspaceId,
      inboxTeamId,
    })
    const currentSet = new Set(currentUserIds)
    const desiredSet = new Set(desiredUserIds)

    const userIdsToAdd = desiredUserIds.filter((id) => !currentSet.has(id))
    const userIdsToRemove = currentUserIds.filter((id) => !desiredSet.has(id))

    if (userIdsToAdd.length > 0) {
      await inboxTeamService.addMembers(
        { workspaceId, inboxTeamId },
        userIdsToAdd,
      )
    }

    if (userIdsToRemove.length > 0) {
      await inboxTeamService.removeMembersByUserIds(
        { workspaceId, inboxTeamId },
        userIdsToRemove,
      )
    }

    revalidatePath(`/space/${workspaceId}/settings/inbox-teams`)
    return { id: inboxTeamId }
  })

export const deleteInboxTeamAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(deleteInboxTeamSchema)
  .action(async ({ ctx, parsedInput, bindArgsParsedInputs: [workspaceId] }) => {
    assertSuperAdmin(ctx.workspaceMemberPermissions)

    await inboxTeamService.delete({
      workspaceId,
      ids: [parsedInput.inboxTeamId],
    })

    revalidatePath(`/space/${workspaceId}/settings/inbox-teams`)
    return { success: true as const }
  })
