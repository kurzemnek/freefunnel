import {
  createWebinarEventRequest,
  rescheduleWebinarEventRequest,
  updateWebinarEventRequest,
  webinarCalendarService,
  webinarEventPublicResource,
} from "@chatbotx.io/business"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"
import { mcpSpec } from "@/lib/orpc/mcp-annotations"
import {
  possibleErrorsOnCreatingResource,
  possibleErrorsOnDeletingResource,
  possibleErrorsOnFindingResource,
  possibleErrorsOnListingResource,
  possibleErrorsOnMutatingResource,
} from "@/lib/orpc/orpc-error-helper"
import { workspaceTokenAuthAPIForScope } from "@/orpc"

const workspaceTokenAuthAPI = workspaceTokenAuthAPIForScope("automation")

const webinarEventWithStatsSchema = webinarEventPublicResource.extend({
  stats: z.object({
    totalEnrollments: z.number(),
    pendingEnrollments: z.number(),
    sentMessages: z.number(),
    heldBlockedMessages: z.number(),
  }),
})

const webinarEnrollmentSummarySchema = z.object({
  id: zodBigintAsString(),
  eventId: zodBigintAsString(),
  contactId: zodBigintAsString(),
  contactName: z.string().nullable(),
  contactPhone: z.string().nullable(),
  channel: z.string(),
  status: z.string(),
  effectiveStartsAt: z.date(),
  nextDueAt: z.date().nullable(),
  sentCount: z.number(),
  totalSlots: z.number(),
  createdAt: z.date(),
})

const slugAndRefErrors = {
  conflict: {
    message: "Slug already exists",
    status: 409,
  },
  badRequest: {
    message: "Invalid workspace reference",
    status: 400,
  },
} as const

export const webinarsPublicRouter = {
  list: workspaceTokenAuthAPI
    .route({
      method: "GET",
      path: "/v1/webinars",
      summary: "List webinar events",
      description:
        "Use this to inspect scheduled live and evergreen autowebinar events with enrollment and delivery counters before fetching details via `webinars.get`, creating new events with `webinars.create`, or updating schedules via `webinars.update`.",
      tags: ["Webinars"],
      spec: mcpSpec({ visibility: "default" }),
    })
    .input(z.object({}))
    .output(z.object({ data: z.array(webinarEventWithStatsSchema) }))
    .errors(possibleErrorsOnListingResource)
    .handler(async ({ context }) => ({
      data: await webinarCalendarService.listEvents(context.workspace.id),
    })),

  get: workspaceTokenAuthAPI
    .route({
      method: "GET",
      path: "/v1/webinars/{id}",
      summary: "Get webinar event",
      description:
        "Fetches full warmup steps, chronological service reminders, late-registrant policy, and room URLs for one webinar event. Find its ID via `webinars.list`.",
      tags: ["Webinars"],
    })
    .input(
      z.object({
        id: zodBigintAsString().describe(
          "Webinar event ID from `webinars.list`.",
        ),
      }),
    )
    .output(webinarEventPublicResource)
    .errors(possibleErrorsOnFindingResource)
    .handler(
      async ({ context, input }) =>
        await webinarCalendarService.getEvent({
          workspaceId: context.workspace.id,
          id: input.id,
        }),
    ),

  create: workspaceTokenAuthAPI
    .route({
      method: "POST",
      path: "/v1/webinars",
      summary: "Create webinar event",
      description:
        "Schedules live or daily autowebinar events with dynamic late-registrant warmup compression, quiet-hour clamping, and non-retroactive service reminders. List existing events with `webinars.list` or modify settings later via `webinars.update`.",
      successStatus: 201,
      tags: ["Webinars"],
      spec: mcpSpec({ visibility: "default" }),
    })
    .input(createWebinarEventRequest)
    .output(webinarEventPublicResource)
    .errors({
      ...possibleErrorsOnCreatingResource,
      ...slugAndRefErrors,
    })
    .handler(
      async ({ context, input }) =>
        await webinarCalendarService.createEvent({
          workspaceId: context.workspace.id,
          data: input,
        }),
    ),

  update: workspaceTokenAuthAPI
    .route({
      method: "PATCH",
      path: "/v1/webinars/{id}",
      summary: "Update webinar event",
      description:
        "Partially updates webinar title, status, start timestamp, room URLs, warmup steps, or reminder rules and atomically recomputes pending slots across active enrollments while preserving already-sent messages. Find IDs via `webinars.list` or inspect registrants with `webinars.listEnrollments`.",
      tags: ["Webinars"],
      spec: mcpSpec({ visibility: "default" }),
    })
    .input(updateWebinarEventRequest)
    .output(webinarEventPublicResource)
    .errors({
      ...possibleErrorsOnMutatingResource,
      ...slugAndRefErrors,
    })
    .handler(
      async ({ context, input }) =>
        await webinarCalendarService.updateEvent({
          workspaceId: context.workspace.id,
          data: input,
        }),
    ),

  reschedule: workspaceTokenAuthAPI
    .route({
      method: "PATCH",
      path: "/v1/webinars/{id}/reschedule",
      summary: "Reschedule webinar event",
      description:
        "Moves webinar start date/time or room URL and atomically recomputes pending slots across all active enrollments while preserving already-sent messages. Find event IDs via `webinars.list`.",
      tags: ["Webinars"],
    })
    .input(rescheduleWebinarEventRequest)
    .output(
      z.object({
        event: webinarEventPublicResource,
        updatedEnrollments: z.number(),
      }),
    )
    .errors(possibleErrorsOnMutatingResource)
    .handler(
      async ({ context, input }) =>
        await webinarCalendarService.rescheduleEvent({
          workspaceId: context.workspace.id,
          data: input,
        }),
    ),

  listEnrollments: workspaceTokenAuthAPI
    .route({
      method: "GET",
      path: "/v1/webinars/{id}/enrollments",
      summary: "List webinar enrollments",
      description:
        "Returns contacts enrolled in one webinar event with delivery progress, channel, and next due slot timestamp. Find event IDs via `webinars.list`.",
      tags: ["Webinars"],
    })
    .input(
      z.object({
        id: zodBigintAsString().describe(
          "Webinar event ID from `webinars.list`.",
        ),
        limit: z.coerce
          .number()
          .int()
          .min(1)
          .max(500)
          .optional()
          .describe("Maximum enrollments returned (default 100, max 500)."),
      }),
    )
    .output(z.object({ data: z.array(webinarEnrollmentSummarySchema) }))
    .errors(possibleErrorsOnFindingResource)
    .handler(async ({ context, input }) => ({
      data: await webinarCalendarService.listEnrollments({
        workspaceId: context.workspace.id,
        eventId: input.id,
        limit: input.limit,
      }),
    })),

  delete: workspaceTokenAuthAPI
    .route({
      method: "DELETE",
      path: "/v1/webinars/{id}",
      summary: "Delete webinar event",
      description:
        "Permanently deletes one webinar event and its scheduled enrollments. Confirm its ID via `webinars.list` first.",
      tags: ["Webinars"],
    })
    .input(
      z.object({
        id: zodBigintAsString().describe(
          "Webinar event ID from `webinars.list`.",
        ),
      }),
    )
    .output(z.object({ ok: z.boolean() }))
    .errors(possibleErrorsOnDeletingResource)
    .handler(async ({ context, input }) => {
      await webinarCalendarService.deleteEvent({
        workspaceId: context.workspace.id,
        id: input.id,
      })
      return { ok: true }
    }),
}
