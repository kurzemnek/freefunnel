import {
  createFunnelLeadFormRequest,
  funnelLeadFormKindSchema,
  funnelLeadFormPublicResource,
  funnelLeadService,
  funnelLeadSubmissionPublicResource,
  updateFunnelLeadFormRequest,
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

const formWithStatsSchema = funnelLeadFormPublicResource.extend({
  hasMetrikaToken: z.boolean(),
  hasGoogleCredentials: z.boolean(),
  stats: z.object({
    viewsCount: z.number(),
    totalSubmissions: z.number(),
    claimedInBot: z.number(),
    metrikaUploaded: z.number(),
  }),
})

const formDetailSchema = funnelLeadFormPublicResource.extend({
  hasMetrikaToken: z.boolean(),
  hasGoogleCredentials: z.boolean(),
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

export const funnelLeadsPublicRouter = {
  listForms: workspaceTokenAuthAPI
    .route({
      method: "GET",
      path: "/v1/funnel-leads/forms",
      summary: "List mini-landings and site lead capture forms",
      description:
        "Use this to discover hosted mini-landings (/p/{slug}) and website lead forms with view and bot-claim counters before inspecting one via `funnelLeads.getForm`, creating one with `funnelLeads.createForm`, or updating settings via `funnelLeads.updateForm`.",
      tags: ["Funnel Leads"],
      spec: mcpSpec({ visibility: "default" }),
    })
    .input(
      z.object({
        kind: funnelLeadFormKindSchema
          .optional()
          .describe(
            "Optional filter by capture mode: 'mini_landing' or 'embed_form'.",
          ),
      }),
    )
    .output(z.object({ data: z.array(formWithStatsSchema) }))
    .errors(possibleErrorsOnListingResource)
    .handler(async ({ context, input }) => ({
      data: await funnelLeadService.listForms(context.workspace.id, input.kind),
    })),

  getForm: workspaceTokenAuthAPI
    .route({
      method: "GET",
      path: "/v1/funnel-leads/forms/{id}",
      summary: "Get mini-landing or site lead form",
      description:
        "Fetches full configuration, mini-landing visual settings, pixel IDs, and credential status flags for one form after finding its ID with `funnelLeads.listForms`.",
      tags: ["Funnel Leads"],
    })
    .input(
      z.object({
        id: zodBigintAsString().describe(
          "Funnel lead form or mini-landing ID from `funnelLeads.listForms`.",
        ),
      }),
    )
    .output(formDetailSchema)
    .errors(possibleErrorsOnFindingResource)
    .handler(
      async ({ context, input }) =>
        await funnelLeadService.getForm({
          workspaceId: context.workspace.id,
          id: input.id,
        }),
    ),

  listSubmissions: workspaceTokenAuthAPI
    .route({
      method: "GET",
      path: "/v1/funnel-leads/submissions",
      summary: "List recent site lead submissions",
      description:
        "Fetches captured website and mini-landing leads with UTM parameters, yclid, Metrika ClientID, and Telegram/MAX claim status. Filter by `formId` or `slug` from `funnelLeads.listForms`.",
      tags: ["Funnel Leads"],
    })
    .input(
      z.object({
        formId: zodBigintAsString()
          .optional()
          .describe(
            "Optional form or mini-landing ID filter from `funnelLeads.listForms`.",
          ),
        slug: z
          .string()
          .trim()
          .min(1)
          .max(80)
          .optional()
          .describe("Optional form or mini-landing URL slug filter."),
        limit: z.coerce
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe(
            "Maximum number of submissions returned (default 50, max 200).",
          ),
      }),
    )
    .output(z.object({ data: z.array(funnelLeadSubmissionPublicResource) }))
    .errors(possibleErrorsOnListingResource)
    .handler(async ({ context, input }) => ({
      data: await funnelLeadService.listRecentSubmissions({
        workspaceId: context.workspace.id,
        formId: input.formId,
        slug: input.slug,
        limit: input.limit,
      }),
    })),

  createForm: workspaceTokenAuthAPI
    .route({
      method: "POST",
      path: "/v1/funnel-leads/forms",
      summary: "Create traffic mini-landing or site lead form",
      description:
        'Publishes hosted mobile traffic mini-landings (`kind: "mini_landing"`, served at `/p/{slug}`) or external website CORS lead forms (`kind: "embed_form"`) linked to Telegram/MAX deep-links, Yandex Metrika, VK Pixel, Google Sheets, and Webinars. Check existing slugs via `funnelLeads.listForms` or refine copy later with `funnelLeads.updateForm`.',
      successStatus: 201,
      tags: ["Funnel Leads"],
      spec: mcpSpec({ visibility: "default" }),
    })
    .input(createFunnelLeadFormRequest)
    .output(funnelLeadFormPublicResource)
    .errors({
      ...possibleErrorsOnCreatingResource,
      ...slugAndRefErrors,
    })
    .handler(
      async ({ context, input }) =>
        await funnelLeadService.createForm({
          workspaceId: context.workspace.id,
          data: input,
        }),
    ),

  updateForm: workspaceTokenAuthAPI
    .route({
      method: "PATCH",
      path: "/v1/funnel-leads/forms/{id}",
      summary: "Update mini-landing or site lead form",
      description:
        "Partially updates copy, theme, accent color, cover image, FAQ items, pixels, or welcome flows on an existing mini-landing or lead form while preserving stored OAuth/Service Account credentials unless cleared. Locate IDs with `funnelLeads.listForms` or `funnelLeads.getForm`.",
      tags: ["Funnel Leads"],
      spec: mcpSpec({ visibility: "default" }),
    })
    .input(updateFunnelLeadFormRequest)
    .output(funnelLeadFormPublicResource)
    .errors({
      ...possibleErrorsOnMutatingResource,
      ...slugAndRefErrors,
    })
    .handler(
      async ({ context, input }) =>
        await funnelLeadService.updateForm({
          workspaceId: context.workspace.id,
          data: input,
        }),
    ),

  deleteForm: workspaceTokenAuthAPI
    .route({
      method: "DELETE",
      path: "/v1/funnel-leads/forms/{id}",
      summary: "Delete site lead capture form",
      description:
        "Permanently removes one mini-landing or site lead capture form and its captured submissions. Confirm its ID via `funnelLeads.listForms` first.",
      tags: ["Funnel Leads"],
    })
    .input(
      z.object({
        id: zodBigintAsString().describe(
          "Funnel lead form or mini-landing ID from `funnelLeads.listForms`.",
        ),
      }),
    )
    .output(z.object({ ok: z.boolean() }))
    .errors(possibleErrorsOnDeletingResource)
    .handler(async ({ context, input }) => {
      await funnelLeadService.deleteForm({
        workspaceId: context.workspace.id,
        id: input.id,
      })
      return { ok: true }
    }),
}
