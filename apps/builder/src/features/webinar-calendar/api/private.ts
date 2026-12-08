import {
  createWebinarEventRequest,
  rescheduleWebinarEventRequest,
  updateWebinarEventRequest,
  webinarCalendarService,
  webinarEventResource,
} from "@chatbotx.io/business"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"
import { workspaceAuthorizedMidddleware } from "@/middlewares/auth"
import { authorizedAPI } from "@/orpc"

const webinarEventWithStatsSchema = webinarEventResource.extend({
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

export const webinarCalendarAuthenticatedAPI = {
  listEventsAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/webinars",
      summary: "List webinar events",
      tags: ["Webinars"],
    })
    .input(z.object({ workspaceId: zodBigintAsString() }))
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(z.object({ data: z.array(webinarEventWithStatsSchema) }))
    .handler(async ({ input }) => ({
      data: await webinarCalendarService.listEvents(input.workspaceId),
    })),

  getEventAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/webinars/{id}",
      summary: "Get webinar event",
      tags: ["Webinars"],
    })
    .input(
      z.object({
        workspaceId: zodBigintAsString(),
        id: zodBigintAsString(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(webinarEventResource)
    .handler(async ({ input }) => await webinarCalendarService.getEvent(input)),

  createEventAuthenticatedAPI: authorizedAPI
    .route({
      method: "POST",
      path: "/workspaces/{workspaceId}/webinars",
      summary: "Create webinar event",
      tags: ["Webinars"],
    })
    .input(
      createWebinarEventRequest.extend({
        workspaceId: zodBigintAsString(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(webinarEventResource)
    .handler(async ({ input }) => {
      const { workspaceId, ...data } = input
      return await webinarCalendarService.createEvent({
        workspaceId,
        data,
      })
    }),

  updateEventAuthenticatedAPI: authorizedAPI
    .route({
      method: "PATCH",
      path: "/workspaces/{workspaceId}/webinars/{id}",
      summary: "Update webinar event",
      tags: ["Webinars"],
    })
    .input(
      updateWebinarEventRequest.extend({
        workspaceId: zodBigintAsString(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(webinarEventResource)
    .handler(async ({ input }) => {
      const { workspaceId, ...data } = input
      return await webinarCalendarService.updateEvent({
        workspaceId,
        data,
      })
    }),

  rescheduleEventAuthenticatedAPI: authorizedAPI
    .route({
      method: "PATCH",
      path: "/workspaces/{workspaceId}/webinars/{id}/reschedule",
      summary: "Reschedule webinar event and recompute pending enrollments",
      tags: ["Webinars"],
    })
    .input(
      rescheduleWebinarEventRequest.extend({
        workspaceId: zodBigintAsString(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(
      z.object({
        event: webinarEventResource,
        updatedEnrollments: z.number(),
      }),
    )
    .handler(async ({ input }) => {
      const { workspaceId, ...data } = input
      return await webinarCalendarService.rescheduleEvent({
        workspaceId,
        data,
      })
    }),

  listEnrollmentsAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/webinars/{id}/enrollments",
      summary: "List webinar enrollments",
      tags: ["Webinars"],
    })
    .input(
      z.object({
        workspaceId: zodBigintAsString(),
        id: zodBigintAsString(),
        limit: z.coerce.number().int().min(1).max(500).optional(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(z.object({ data: z.array(webinarEnrollmentSummarySchema) }))
    .handler(async ({ input }) => ({
      data: await webinarCalendarService.listEnrollments({
        workspaceId: input.workspaceId,
        eventId: input.id,
        limit: input.limit,
      }),
    })),

  deleteEventAuthenticatedAPI: authorizedAPI
    .route({
      method: "DELETE",
      path: "/workspaces/{workspaceId}/webinars/{id}",
      summary: "Delete webinar event",
      tags: ["Webinars"],
    })
    .input(
      z.object({
        workspaceId: zodBigintAsString(),
        id: zodBigintAsString(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(z.object({ ok: z.boolean() }))
    .handler(async ({ input }) => {
      await webinarCalendarService.deleteEvent(input)
      return { ok: true }
    }),
}
