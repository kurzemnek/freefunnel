import {
  createFunnelLeadFormRequest,
  funnelLeadFormKindSchema,
  funnelLeadFormResource,
  funnelLeadService,
  funnelLeadSubmissionResource,
  updateFunnelLeadFormRequest,
} from "@chatbotx.io/business"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"
import { workspaceAuthorizedMidddleware } from "@/middlewares/auth"
import { authorizedAPI } from "@/orpc"

const formWithStatsSchema = funnelLeadFormResource.extend({
  hasMetrikaToken: z.boolean(),
  hasGoogleCredentials: z.boolean(),
  stats: z.object({
    viewsCount: z.number(),
    totalSubmissions: z.number(),
    claimedInBot: z.number(),
    metrikaUploaded: z.number(),
  }),
})

const formDetailSchema = funnelLeadFormResource.extend({
  hasMetrikaToken: z.boolean(),
  hasGoogleCredentials: z.boolean(),
})

export const funnelLeadsAuthenticatedAPI = {
  listFormsAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/funnel-leads/forms",
      summary: "List funnel lead forms",
      tags: ["Funnel Leads"],
    })
    .input(
      z.object({
        workspaceId: zodBigintAsString(),
        kind: funnelLeadFormKindSchema.optional(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(z.object({ data: z.array(formWithStatsSchema) }))
    .handler(async ({ input }) => ({
      data: await funnelLeadService.listForms(input.workspaceId, input.kind),
    })),

  getFormAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/funnel-leads/forms/{id}",
      summary: "Get funnel lead form",
      tags: ["Funnel Leads"],
    })
    .input(
      z.object({
        workspaceId: zodBigintAsString(),
        id: zodBigintAsString(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(formDetailSchema)
    .handler(async ({ input }) => await funnelLeadService.getForm(input)),

  listSubmissionsAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/funnel-leads/submissions",
      summary: "List recent funnel lead submissions",
      tags: ["Funnel Leads"],
    })
    .input(
      z.object({
        workspaceId: zodBigintAsString(),
        formId: zodBigintAsString().optional(),
        slug: z.string().trim().min(1).max(80).optional(),
        limit: z.coerce.number().int().min(1).max(200).optional(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(z.object({ data: z.array(funnelLeadSubmissionResource) }))
    .handler(async ({ input }) => ({
      data: await funnelLeadService.listRecentSubmissions(input),
    })),

  createFormAuthenticatedAPI: authorizedAPI
    .route({
      method: "POST",
      path: "/workspaces/{workspaceId}/funnel-leads/forms",
      summary: "Create funnel lead form",
      tags: ["Funnel Leads"],
    })
    .input(
      createFunnelLeadFormRequest.extend({
        workspaceId: zodBigintAsString(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(funnelLeadFormResource)
    .handler(async ({ input }) => {
      const { workspaceId, ...data } = input
      return await funnelLeadService.createForm({
        workspaceId,
        data,
      })
    }),

  updateFormAuthenticatedAPI: authorizedAPI
    .route({
      method: "PATCH",
      path: "/workspaces/{workspaceId}/funnel-leads/forms/{id}",
      summary: "Update funnel lead form",
      tags: ["Funnel Leads"],
    })
    .input(
      updateFunnelLeadFormRequest.extend({
        workspaceId: zodBigintAsString(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(funnelLeadFormResource)
    .handler(async ({ input }) => {
      const { workspaceId, ...data } = input
      return await funnelLeadService.updateForm({
        workspaceId,
        data,
      })
    }),

  duplicateFormAuthenticatedAPI: authorizedAPI
    .route({
      method: "POST",
      path: "/workspaces/{workspaceId}/funnel-leads/forms/{id}/duplicate",
      summary: "Duplicate funnel lead form",
      tags: ["Funnel Leads"],
    })
    .input(
      z.object({
        workspaceId: zodBigintAsString(),
        id: zodBigintAsString(),
      }),
    )
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .output(funnelLeadFormResource)
    .handler(async ({ input }) => await funnelLeadService.duplicateForm(input)),

  deleteFormAuthenticatedAPI: authorizedAPI
    .route({
      method: "DELETE",
      path: "/workspaces/{workspaceId}/funnel-leads/forms/{id}",
      summary: "Delete funnel lead form",
      tags: ["Funnel Leads"],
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
      await funnelLeadService.deleteForm(input)
      return { ok: true }
    }),
}
