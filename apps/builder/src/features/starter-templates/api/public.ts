import {
  DEFAULT_MINI_LANDING_CONFIG,
  DEFAULT_WEBINAR_LATE_POLICY,
  DEFAULT_WEBINAR_REMINDERS,
  DEFAULT_WEBINAR_WARMUP,
  flowService,
  funnelLeadService,
  inboxService,
  webinarCalendarService,
} from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import type { FlowSpec, FlowStepSpec } from "@chatbotx.io/flow-config"
import { z } from "zod"
import {
  compileAndValidateSpec,
  compileSpecToGraph,
} from "@/features/flows/lib/compile-spec-to-graph"
import { mcpSpec } from "@/lib/orpc/mcp-annotations"
import {
  possibleErrorsOnListingResource,
  possibleErrorsOnMutatingResource,
} from "@/lib/orpc/orpc-error-helper"
import { workspaceTokenAuthAPIForScope } from "@/orpc"
import {
  RUSSIAN_STARTER_TEMPLATES,
  starterTemplateKeySchema,
} from "../starter-pack"

const workspaceTokenAuthAPI = workspaceTokenAuthAPIForScope("automation")

function customizeTemplateSteps(
  steps: readonly FlowStepSpec[],
  overrides: {
    telegramChannelId?: string
    maxChannelId?: string
  },
): FlowStepSpec[] {
  return steps.map((step): FlowStepSpec => {
    switch (step.type) {
      case "send":
        return {
          ...step,
          text:
            step.text && overrides.telegramChannelId?.startsWith("@")
              ? step.text.replaceAll("@your_channel", overrides.telegramChannelId)
              : step.text,
          buttons: step.buttons?.map((btn) => ({
            ...btn,
            ...(btn.then
              ? { then: customizeTemplateSteps(btn.then, overrides) }
              : {}),
          })),
        }
      case "branch":
        return {
          ...step,
          cases: step.cases.map((c) => ({
            ...c,
            then: customizeTemplateSteps(c.then, overrides),
          })),
          ...(step.otherwise
            ? { otherwise: customizeTemplateSteps(step.otherwise, overrides) }
            : {}),
        }
      case "checkSubscription":
        return {
          ...step,
          telegramChannelId:
            overrides.telegramChannelId ?? step.telegramChannelId,
          maxChannelId: overrides.maxChannelId ?? step.maxChannelId,
          onSubscribed: customizeTemplateSteps(step.onSubscribed, overrides),
          ...(step.onNotSubscribed
            ? {
                onNotSubscribed: customizeTemplateSteps(
                  step.onNotSubscribed,
                  overrides,
                ),
              }
            : {}),
          ...(step.onError
            ? { onError: customizeTemplateSteps(step.onError, overrides) }
            : {}),
        }
      case "collectInput":
        return {
          ...step,
          ...(step.onReply
            ? { onReply: customizeTemplateSteps(step.onReply, overrides) }
            : {}),
          ...(step.onSkip
            ? { onSkip: customizeTemplateSteps(step.onSkip, overrides) }
            : {}),
        }
      case "httpRequest":
        return {
          ...step,
          ...(step.onSuccess
            ? { onSuccess: customizeTemplateSteps(step.onSuccess, overrides) }
            : {}),
          ...(step.onError
            ? { onError: customizeTemplateSteps(step.onError, overrides) }
            : {}),
        }
      default:
        return step
    }
  })
}

const starterTemplateItemSchema = z.object({
  key: starterTemplateKeySchema,
  category: z.enum([
    "lead_magnets",
    "webinars_courses",
    "sales_diagnostics",
    "retention_nps",
  ]),
  title: z.string(),
  subtitle: z.string(),
  badges: z.array(z.string()),
  createsWebinarAndLeadForm: z.boolean(),
  flowSpec: z.looseObject({
    formatVersion: z.literal(1),
    name: z.string(),
    steps: z.array(z.looseObject({ type: z.string() })),
  }),
})

export const starterTemplatesPublicRouter = {
  list: workspaceTokenAuthAPI
    .route({
      method: "GET",
      path: "/v1/starter-templates",
      summary: "List starter funnel templates",
      description:
        "Returns ready-to-launch Russian messenger funnel templates with full FlowSpec definitions before installing one via `starterTemplates.install` or customizing steps with `flows.create`.",
      tags: ["Starter Templates"],
      spec: mcpSpec({ visibility: "default" }),
    })
    .input(z.object({}))
    .output(z.object({ data: z.array(starterTemplateItemSchema) }))
    .errors(possibleErrorsOnListingResource)
    .handler(async () => ({
      data: RUSSIAN_STARTER_TEMPLATES.map((item) => ({
        key: item.key,
        category: item.category,
        title: item.title,
        subtitle: item.subtitle,
        badges: item.badges,
        createsWebinarAndLeadForm: Boolean(item.createsWebinarAndLeadForm),
        flowSpec: item.flowSpec as {
          formatVersion: 1
          name: string
          steps: Array<{ type: string; [key: string]: unknown }>
        },
      })),
    })),

  install: workspaceTokenAuthAPI
    .route({
      method: "POST",
      path: "/v1/starter-templates/{key}/install",
      summary: "Install starter funnel template",
      description:
        "Compiles and installs one starter template from `starterTemplates.list` into this workspace, optionally overriding channel IDs, publishing immediately, and creating linked webinar and mini-landing resources.",
      successStatus: 201,
      tags: ["Starter Templates"],
      spec: mcpSpec({ visibility: "default" }),
    })
    .input(
      z.object({
        key: starterTemplateKeySchema.describe(
          "Starter template key from `starterTemplates.list` (such as 'lead_magnet_subscription' or 'webinar_funnel').",
        ),
        name: z
          .string()
          .trim()
          .min(1)
          .max(255)
          .optional()
          .describe("Optional custom flow name overriding template default."),
        telegramChannelId: z
          .string()
          .trim()
          .max(128)
          .optional()
          .describe(
            "Optional Telegram channel username (@channel) or numeric chat ID (-100...) injected into checkSubscription steps.",
          ),
        maxChannelId: z
          .string()
          .trim()
          .max(128)
          .optional()
          .describe(
            "Optional MAX channel/chat ID injected into checkSubscription steps.",
          ),
        publish: z
          .boolean()
          .optional()
          .describe(
            "Set true to validate and publish the compiled flow immediately instead of saving as draft.",
          ),
      }),
    )
    .output(
      z.object({
        flowId: z.string(),
        published: z.boolean(),
        webinarEventId: z.string().nullable(),
        leadFormId: z.string().nullable(),
        leadFormSlug: z.string().nullable(),
      }),
    )
    .errors(possibleErrorsOnMutatingResource)
    .handler(async ({ context, input }) => {
      const workspaceId = context.workspace.id
      const descriptor = RUSSIAN_STARTER_TEMPLATES.find(
        (item) => item.key === input.key,
      )
      if (!descriptor) {
        throw new ChatbotXException(
          "Starter template not found",
          "notFound",
          404,
        )
      }

      const flowName = input.name?.trim() || descriptor.flowSpec.name
      const customizedSpec: FlowSpec = {
        ...descriptor.flowSpec,
        name: flowName,
        steps: customizeTemplateSteps(descriptor.flowSpec.steps, {
          telegramChannelId: input.telegramChannelId,
          maxChannelId: input.maxChannelId,
        }),
      }

      const shouldPublish = input.publish === true
      const graph = shouldPublish
        ? await compileAndValidateSpec(customizedSpec, workspaceId)
        : await compileSpecToGraph(customizedSpec, workspaceId)

      const flow = shouldPublish
        ? await flowService.createPublished({
            workspaceId,
            data: { name: flowName },
            graph,
          })
        : await flowService.createDraft({
            workspaceId,
            data: { name: flowName },
            graph,
          })

      let webinarEventId: string | null = null
      let leadFormId: string | null = null
      let leadFormSlug: string | null = null

      if (descriptor.createsWebinarAndLeadForm) {
        const inboxesRes = await inboxService.listAllConnectedByWorkspace({
          workspaceId,
        })
        const tgInbox = inboxesRes.data.find((i) => i.channel === "telegram")
        const maxInbox = inboxesRes.data.find((i) => i.channel === "max")

        const suffix = crypto
          .getRandomValues(new Uint8Array(3))
          .reduce((acc, b) => acc + (b % 36).toString(36), "")
        const startsAt = new Date(Date.now() + 4 * 24 * 3600 * 1000)
        startsAt.setUTCHours(16, 0, 0, 0)

        const webinar = await webinarCalendarService.createEvent({
          workspaceId,
          data: {
            name: "Прямой эфир: разбор системы продаж",
            slug: `live-${suffix}`,
            mode: "live",
            startsAt,
            timezone: "Europe/Moscow",
            roomUrl: "https://example.ru/live-room",
            telegramInboxId: tgInbox?.id ?? null,
            maxInboxId: maxInbox?.id ?? null,
            warmupSteps: DEFAULT_WEBINAR_WARMUP,
            serviceReminders: DEFAULT_WEBINAR_REMINDERS,
            latePolicy: DEFAULT_WEBINAR_LATE_POLICY,
          },
        })
        webinarEventId = webinar.id

        const form = await funnelLeadService.createForm({
          workspaceId,
          data: {
            name: "Мини-лендинг регистрации на эфир",
            slug: `webinar-reg-${suffix}`,
            kind: "mini_landing",
            allowedOrigins: [],
            miniLandingConfig: {
              ...DEFAULT_MINI_LANDING_CONFIG,
              badgeText: "Бесплатный живой разбор в прямом эфире",
              headline: "Регистрация на прямой эфир по автоворонкам и продажам",
              subtitle:
                "Выберите удобный мессенджер — бот пришлёт ссылку на комнату и чек-лист участника.",
              giftText: "Бонус сразу после входа: PDF-карта окупаемой воронки",
            },
            telegramInboxId: tgInbox?.id ?? null,
            maxInboxId: maxInbox?.id ?? null,
            webinarEventId: webinar.id,
            welcomeFlowTelegramId: flow.id,
            welcomeFlowMaxId: flow.id,
            metrikaGoalLead: "ff_site_lead",
            metrikaGoalBot: "ff_bot_registered",
            googleSheetTab: "Лиды",
          },
        })
        leadFormId = form.id
        leadFormSlug = form.slug
      }

      return {
        flowId: flow.id,
        published: shouldPublish,
        webinarEventId,
        leadFormId,
        leadFormSlug,
      }
    }),
}
