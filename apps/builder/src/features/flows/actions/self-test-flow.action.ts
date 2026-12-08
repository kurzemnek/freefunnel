"use server"

import { funnelLeadService } from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { and, db, desc, eq, inArray } from "@chatbotx.io/database/client"
import { flowModel, inboxModel } from "@chatbotx.io/database/schema"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"
import { workspaceIdrequestParams } from "@/features/common/schema"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { workspaceActionClient } from "@/lib/safe-action"

const flowsSelfTestActionClient = workspaceActionClient.use(({ ctx, next }) => {
  if (!hasWorkspacePermission(ctx.workspaceMemberPermissions, "flows")) {
    throw new ChatbotXException(
      "Недостаточно прав для тестирования сценариев",
      "forbidden",
      403,
    )
  }
  return next()
})

const LEADING_AT_RE = /^@/

export const listFlowSelfTestTargetsAction = flowsSelfTestActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(
    z.object({
      search: z.string().trim().max(120).optional(),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    const [flows, contacts, inboxes] = await Promise.all([
      db
        .select({
          id: flowModel.id,
          name: flowModel.name,
          active: flowModel.active,
          currentVersionId: flowModel.currentVersionId,
        })
        .from(flowModel)
        .where(eq(flowModel.workspaceId, workspaceId))
        .orderBy(desc(flowModel.updatedAt), desc(flowModel.createdAt))
        .limit(200),
      funnelLeadService.listWorkspaceTestContacts({
        workspaceId,
        search: parsedInput.search,
        limit: 30,
      }),
      db
        .select({
          id: inboxModel.id,
          name: inboxModel.name,
          channel: inboxModel.channel,
        })
        .from(inboxModel)
        .where(
          and(
            eq(inboxModel.workspaceId, workspaceId),
            inArray(inboxModel.channel, ["telegram", "max"]),
          ),
        ),
    ])

    return {
      flows: flows.map((flow) => ({
        id: flow.id,
        name: flow.name,
        active: flow.active,
        isPublished: Boolean(flow.currentVersionId),
      })),
      contacts,
      bots: inboxes
        .filter((i) => Boolean(i.name))
        .map((i) => {
          const clean = (i.name ?? "").replace(LEADING_AT_RE, "")
          return {
            id: i.id,
            channel: i.channel as "telegram" | "max",
            label:
              i.channel === "max" ? `MAX · ${clean}` : `Telegram · @${clean}`,
            url:
              i.channel === "max"
                ? `https://max.ru/${clean}?start=selftest`
                : `https://t.me/${clean}?start=selftest`,
          }
        }),
    }
  })

export const runSelfTestFlowAction = flowsSelfTestActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(
    z.object({
      flowId: zodBigintAsString(),
      contactId: zodBigintAsString(),
      contactInboxId: zodBigintAsString().optional(),
      clearTags: z.boolean().default(true),
    }),
  )
  .action(
    async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) =>
      await funnelLeadService.resetContactAndTestFunnel({
        workspaceId,
        flowId: parsedInput.flowId,
        contactId: parsedInput.contactId,
        contactInboxId: parsedInput.contactInboxId,
        clearTags: parsedInput.clearTags,
      }),
  )
