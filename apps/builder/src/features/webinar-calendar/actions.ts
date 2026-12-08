"use server"

import {
  createWebinarEventRequest,
  rescheduleWebinarEventRequest,
  updateWebinarEventRequest,
  webinarCalendarService,
} from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { workspaceIdrequestParams } from "@/features/common/schema"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { workspaceActionClient } from "@/lib/safe-action"

const webinarActionClient = workspaceActionClient.use(({ ctx, next }) => {
  if (!hasWorkspacePermission(ctx.workspaceMemberPermissions, "flows")) {
    throw new ChatbotXException(
      "Недостаточно прав для управления расписанием вебинаров",
      "forbidden",
      403,
    )
  }
  return next()
})

export const createWebinarEventAction = webinarActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(createWebinarEventRequest)
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    const event = await webinarCalendarService.createEvent({
      workspaceId,
      data: parsedInput,
    })
    revalidatePath(`/space/${workspaceId}/webinars`)
    return event
  })

export const updateWebinarEventAction = webinarActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(updateWebinarEventRequest)
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    const event = await webinarCalendarService.updateEvent({
      workspaceId,
      data: parsedInput,
    })
    revalidatePath(`/space/${workspaceId}/webinars`)
    return event
  })

export const rescheduleWebinarEventAction = webinarActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(rescheduleWebinarEventRequest)
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    const result = await webinarCalendarService.rescheduleEvent({
      workspaceId,
      data: parsedInput,
    })
    revalidatePath(`/space/${workspaceId}/webinars`)
    return result
  })

export const deleteWebinarEventAction = webinarActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(
    z.object({
      id: zodBigintAsString(),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    await webinarCalendarService.deleteEvent({
      workspaceId,
      id: parsedInput.id,
    })
    revalidatePath(`/space/${workspaceId}/webinars`)
    return { ok: true }
  })

export const listWebinarEnrollmentsAction = webinarActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(
    z.object({
      workspaceId: zodBigintAsString().optional(),
      eventId: zodBigintAsString(),
      limit: z.number().int().min(1).max(500).optional(),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    return await webinarCalendarService.listEnrollments({
      workspaceId,
      eventId: parsedInput.eventId,
      limit: parsedInput.limit,
    })
  })
