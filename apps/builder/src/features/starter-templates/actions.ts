"use server"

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
import type { FlowSpec } from "@chatbotx.io/flow-config"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { compileSpecToGraph } from "@/features/flows/lib/compile-spec-to-graph"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { workspaceActionClient } from "@/lib/safe-action"
import {
  RUSSIAN_STARTER_TEMPLATES,
  starterTemplateKeySchema,
} from "./starter-pack"

type StepItem = FlowSpec["steps"][number]

function applyTelegramChannelOverride(
  steps: StepItem[],
  channelId: string,
): StepItem[] {
  return steps.map((step): StepItem => {
    if (step.type === "checkSubscription") {
      return {
        ...step,
        telegramChannelId:
          !step.telegramChannelId || step.telegramChannelId === "@your_channel"
            ? channelId
            : step.telegramChannelId,
        onSubscribed: applyTelegramChannelOverride(
          step.onSubscribed,
          channelId,
        ),
        ...(step.onNotSubscribed
          ? {
              onNotSubscribed: applyTelegramChannelOverride(
                step.onNotSubscribed,
                channelId,
              ),
            }
          : {}),
        ...(step.onError
          ? { onError: applyTelegramChannelOverride(step.onError, channelId) }
          : {}),
      }
    }

    if (step.type === "send" && step.buttons) {
      return {
        ...step,
        buttons: step.buttons.map((btn) => ({
          ...btn,
          ...(btn.then
            ? {
                // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
                then: applyTelegramChannelOverride(btn.then, channelId),
              }
            : {}),
        })),
      }
    }

    if (step.type === "branch") {
      return {
        ...step,
        cases: step.cases.map((c) => ({
          ...c,
          // biome-ignore lint/suspicious/noThenProperty: FlowSpec DSL property
          then: applyTelegramChannelOverride(c.then, channelId),
        })),
        ...(step.otherwise
          ? {
              otherwise: applyTelegramChannelOverride(
                step.otherwise,
                channelId,
              ),
            }
          : {}),
      }
    }

    return step
  })
}

export const installStarterTemplateAction = workspaceActionClient
  .bindArgsSchemas([zodBigintAsString()])
  .inputSchema(
    z.object({
      templateKey: starterTemplateKeySchema,
      telegramChannelId: z.string().trim().max(128).optional(),
    }),
  )
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput, ctx }) => {
    if (!hasWorkspacePermission(ctx.workspaceMemberPermissions, "flows")) {
      throw new ChatbotXException(
        "Недостаточно прав для установки шаблонов сценариев",
        "forbidden",
        403,
      )
    }

    const { templateKey, telegramChannelId } = parsedInput
    const descriptor = RUSSIAN_STARTER_TEMPLATES.find(
      (item) => item.key === templateKey,
    )
    if (!descriptor) {
      throw new ChatbotXException("Starter template not found", "notFound", 404)
    }

    const cleanedChannel = telegramChannelId?.trim()
    const flowSpec: FlowSpec = cleanedChannel
      ? {
          ...descriptor.flowSpec,
          steps: applyTelegramChannelOverride(
            descriptor.flowSpec.steps,
            cleanedChannel,
          ),
        }
      : descriptor.flowSpec

    const graph = await compileSpecToGraph(flowSpec, workspaceId)
    const createdFlow = await flowService.createDraft({
      workspaceId,
      data: { name: flowSpec.name },
      graph,
    })

    let createdWebinarId: string | null = null
    let createdLandingSlug: string | null = null

    if (descriptor.createsWebinarAndLeadForm) {
      const inboxesRes = await inboxService.listAllConnectedByWorkspace({
        workspaceId,
      })
      const tgInbox = inboxesRes.data.find((i) => i.channel === "telegram")
      const maxInbox = inboxesRes.data.find((i) => i.channel === "max")

      const suffix = Date.now().toString(36).slice(-4)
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
      createdWebinarId = webinar.id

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
          welcomeFlowTelegramId: createdFlow.id,
          welcomeFlowMaxId: createdFlow.id,
          metrikaGoalLead: "ff_site_lead",
          metrikaGoalBot: "ff_bot_registered",
          googleSheetTab: "Лиды",
        },
      })
      createdLandingSlug = form.slug
    }

    revalidatePath(`/space/${workspaceId}/flows`)
    revalidatePath(`/space/${workspaceId}/templates`)
    revalidatePath(`/space/${workspaceId}/webinars`)
    revalidatePath(`/space/${workspaceId}/mini-landings`)
    revalidatePath(`/space/${workspaceId}/lead-forms`)

    return {
      flowId: createdFlow.id,
      webinarEventId: createdWebinarId ?? null,
      miniLandingSlug: createdLandingSlug ?? null,
    }
  })
