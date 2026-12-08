import { zodBigintAsString } from "@chatbotx.io/utils"
import { ORPCError } from "@orpc/server"
import { z } from "zod"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { workspaceAuthorizedMidddleware } from "@/middlewares/auth"
import { authorizedAPI } from "@/orpc"
import { getSourcesBreakdown } from "../queries/get-sources-breakdown.query"
import { analyticsBreakdownResponseSchema } from "../schema/breakdown"

export const funnelAnalyticsAPI = {
  getSourcesBreakdownAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/analytics/sources-breakdown",
      summary:
        "Get multi-dimensional analytics breakdown by bots, channels, and sources",
      tags: ["Analytics"],
    })
    .input(
      z.object({
        workspaceId: zodBigintAsString(),
        from: z
          .string()
          .describe("ISO 8601 start of the time range (inclusive)."),
        to: z
          .string()
          .describe("ISO 8601 end of the time range (exclusive)."),
        timezone: z
          .string()
          .default("UTC")
          .describe("IANA timezone used to bucket results."),
        inboxId: zodBigintAsString()
          .optional()
          .describe("Optional inbox/channel connection ID to scope breakdown to a single bot."),
        channelGroup: z
          .string()
          .trim()
          .min(1)
          .max(64)
          .optional()
          .describe("Optional channel group filter (e.g. `telegram`, `max`, `instagram`, `webchat`)."),
        entrySource: z
          .string()
          .trim()
          .min(1)
          .max(256)
          .optional()
          .describe("Optional entry source or UTM campaign filter."),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(analyticsBreakdownResponseSchema)
    .handler(async ({ context, input }) => {
      if (
        !hasWorkspacePermission(
          context.workspaceMember.permissions,
          "analytics",
        )
      ) {
        throw new ORPCError("FORBIDDEN", {
          message: "Insufficient permissions to view analytics",
        })
      }

      return await getSourcesBreakdown(input)
    }),
}
