import {
  DEFAULT_MINI_LANDING_CONFIG,
  miniLandingConfigSchema,
} from "@chatbotx.io/business/funnel-leads/mini-landing-config"
import { createFunnelLeadFormRequest } from "@chatbotx.io/business/funnel-leads/schema"
import { describe, expect, it } from "vitest"
import {
  buildStructuredMasterPrompt,
  MASTER_PROMPT_ROLE_PRESETS,
} from "../src/features/ai-agents/components/master-prompt-assistant"
import {
  ONBOARDING_VIDEO_LESSONS,
  resolveOnboardingChecklist,
} from "../src/features/onboarding/video-catalog"

describe("FreeFunnel v1.1 market expansion modules", () => {
  it("exposes 8 structured Prometheus-ready onboarding video lessons and computes 5-step readiness", () => {
    expect(ONBOARDING_VIDEO_LESSONS).toHaveLength(8)
    const sceneIds = new Set(
      ONBOARDING_VIDEO_LESSONS.map((l) => l.prometheusSceneId),
    )
    expect(sceneIds.size).toBe(8)
    for (const lesson of ONBOARDING_VIDEO_LESSONS) {
      expect(lesson.frames.length).toBeGreaterThanOrEqual(3)
    }

    const checklist = resolveOnboardingChecklist("101", {
      inboxesCount: 1,
      flowsCount: 2,
      miniLandingsOrFormsCount: 0,
      aiAgentsCount: 0,
      workspaceTokensCount: 1,
      contactsCount: 0,
    })
    expect(checklist).toHaveLength(5)
    expect(checklist.map((i) => i.completed)).toEqual([
      true,
      true,
      false,
      true,
      false,
    ])
  })

  it("provides 6 Russian AI Assistant role presets and builds structured master prompts with human handoff", () => {
    expect(MASTER_PROMPT_ROLE_PRESETS).toHaveLength(6)
    for (const preset of MASTER_PROMPT_ROLE_PRESETS) {
      expect(preset.prompt).toContain("connect_user_to_human")
    }

    const built = buildStructuredMasterPrompt({
      businessSummary: "Агентство сквозной аналитики",
      goal: "Квалифицировать по рекламному бюджету",
      forbiddenRules: "Не обещать окупаемость за 3 дня",
      handoffTrigger: "Бюджет выше 300 000 ₽ в месяц",
    })
    expect(built).toContain("Агентство сквозной аналитики")
    expect(built).toContain("Бюджет выше 300 000 ₽ в месяц")
    expect(built).toContain("connect_user_to_human")
  })

  it("validates hosted traffic mini-landing (/p/{slug}) configuration andVK/Metrika fields", () => {
    const cfg = miniLandingConfigSchema.parse({
      ...DEFAULT_MINI_LANDING_CONFIG,
      theme: "midnight_contrast",
      headline: "Чек-лист окупаемой автоворонки",
      timerMinutes: 20,
    })
    expect(cfg.theme).toBe("midnight_contrast")
    expect(cfg.timerMinutes).toBe(20)

    const parsedForm = createFunnelLeadFormRequest.parse({
      name: "Мини-лендинг Reels",
      slug: "reels-guide",
      kind: "mini_landing",
      vkPixelId: "VK-RTRG-998877-abc",
      metrikaCounterId: "99112233",
      miniLandingConfig: cfg,
    })
    expect(parsedForm.kind).toBe("mini_landing")
    expect(parsedForm.vkPixelId).toBe("VK-RTRG-998877-abc")
  })
})
