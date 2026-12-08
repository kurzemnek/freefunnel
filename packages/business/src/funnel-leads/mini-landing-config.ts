import { z } from "zod"

const SAFE_PROTOCOL_SET = new Set(["http:", "https:"])

/**
 * Validates that a URL is either an explicit `http://` / `https://` web URL or a
 * site-relative `/path` (single leading slash, never protocol-relative `//`),
 * rejecting `javascript:`, `data:`, `vbscript:`, `file:`, and malformed schemes.
 */
export function isSafeWebOrRelativeUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) {
    return false
  }
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//")
  }
  try {
    const parsed = new URL(trimmed)
    return SAFE_PROTOCOL_SET.has(parsed.protocol)
  } catch {
    return false
  }
}

export const safeWebOrRelativeUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine(isSafeWebOrRelativeUrl, {
    message:
      "URL must start with https://, http://, or a relative /path (javascript: and data: URLs are not allowed)",
  })

export const safeOptionalImageUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((val) => val === "" || isSafeWebOrRelativeUrl(val), {
    message:
      "Image URL must start with https://, http://, or a relative /path (javascript: and data: URLs are not allowed)",
  })

export const miniLandingThemeSchema = z
  .enum(["editorial_light", "midnight_contrast", "warm_expert"])
  .describe("Visual theme preset for the hosted mini-landing page (/p/{slug}).")

export type MiniLandingTheme = z.infer<typeof miniLandingThemeSchema>

export const miniLandingAccentColorSchema = z
  .enum(["indigo", "emerald", "amber", "obsidian", "terracotta"])
  .describe("Primary CTA and accent palette color for the mini-landing page.")

export type MiniLandingAccentColor = z.infer<
  typeof miniLandingAccentColorSchema
>

export const miniLandingRenderModeSchema = z
  .enum(["blocks", "custom_html"])
  .describe(
    "Layout rendering mode: 'blocks' uses the structured editorial layout; 'custom_html' renders full custom HTML markup with the FreeFunnel JS bridge.",
  )

export type MiniLandingRenderMode = z.infer<typeof miniLandingRenderModeSchema>

export const miniLandingFaqItemSchema = z
  .object({
    question: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .describe("Short visitor question displayed in the FAQ accordion."),
    answer: z
      .string()
      .trim()
      .min(1)
      .max(600)
      .describe("Concise answer shown beneath the question."),
  })
  .describe("One FAQ question-and-answer item on a mini-landing.")

export const miniLandingConfigSchema = z
  .object({
    theme: miniLandingThemeSchema
      .default("editorial_light")
      .describe(
        "Visual theme preset: editorial_light, midnight_contrast, or warm_expert.",
      ),
    accentColor: miniLandingAccentColorSchema
      .default("indigo")
      .describe(
        "Accent palette for primary messenger buttons and badges (indigo, emerald, amber, obsidian, terracotta).",
      ),
    badgeText: z
      .string()
      .trim()
      .max(120)
      .default("Доступ открывается сразу в мессенджере")
      .describe("Top eyebrow pill text above the main headline."),
    authorName: z
      .string()
      .trim()
      .max(120)
      .default("")
      .describe("Optional expert, speaker, or brand name shown in the header."),
    avatarUrl: safeOptionalImageUrlSchema
      .nullish()
      .describe(
        "Optional avatar image URL (https://, http://, or /path) shown beside authorName.",
      ),
    coverImageUrl: safeOptionalImageUrlSchema
      .nullish()
      .describe(
        "Optional hero cover image URL (https://, http://, or /path) displayed above the headline.",
      ),
    headline: z
      .string()
      .trim()
      .min(1)
      .max(240)
      .default("Заберите пошаговый материал в удобном мессенджере")
      .describe("Primary offer headline on the mini-landing."),
    subtitle: z
      .string()
      .trim()
      .max(500)
      .default(
        "Выберите Telegram или MAX ниже — бот мгновенно пришлёт материалы без спама и лишних анкет.",
      )
      .describe("Supporting subtitle explaining what happens after clicking."),
    socialProofText: z
      .string()
      .trim()
      .max(160)
      .default("")
      .describe(
        "Optional trust or social-proof line (e.g. 'Уже получили 2 400+ предпринимателей').",
      ),
    bullets: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(220)
          .describe("Single value-proposition bullet item."),
      )
      .max(6)
      .default([
        "Пошаговая инструкция без воды на 10 минут чтения",
        "Рабочие примеры и готовые шаблоны внедрения",
        "Доступ остаётся у вас в переписке навсегда",
      ])
      .describe("Up to 6 concise value-proposition bullet points."),
    giftText: z
      .string()
      .trim()
      .max(240)
      .default("")
      .describe("Optional bonus callout text highlighted before the CTA."),
    faqItems: z
      .array(miniLandingFaqItemSchema)
      .max(4)
      .default([])
      .describe("Optional FAQ items (up to 4) displayed below the CTA."),
    timerMinutes: z
      .number()
      .int()
      .min(0)
      .max(1440)
      .default(0)
      .describe(
        "Countdown timer duration in minutes (set 0 to hide the countdown).",
      ),
    collectPhoneBeforeRedirect: z
      .boolean()
      .default(false)
      .describe(
        "When true, asks the visitor for name and phone number before redirecting to Telegram or MAX.",
      ),
    telegramButtonLabel: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .default("Забрать в Telegram")
      .describe("Label shown on the Telegram deep-link button."),
    maxButtonLabel: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .default("Забрать в MAX")
      .describe("Label shown on the MAX messenger deep-link button."),
    legalFooterText: z
      .string()
      .trim()
      .max(300)
      .default(
        "Нажимая кнопку перехода в мессенджер, вы соглашаетесь на получение материалов. Отписаться можно в 1 клик.",
      )
      .describe("Consent and unsubscribe notice displayed in the footer."),
    showPoweredByBadge: z
      .boolean()
      .default(true)
      .describe(
        "Whether to display the subtle clickable attribution badge ('Создано по «Машиночитаемому маркетингу» Валерий Курземнек' -> https://kurzemnek.ru/method) below the mini-landing card.",
      ),
    renderMode: miniLandingRenderModeSchema
      .default("blocks")
      .describe(
        "Rendering mode: 'blocks' (structured editorial page) or 'custom_html' (full custom HTML markup).",
      ),
    customCss: z
      .string()
      .max(50_000)
      .default("")
      .describe(
        "Optional custom CSS stylesheet injected on the public /p/{slug} page.",
      ),
    customHeadHtml: z
      .string()
      .max(50_000)
      .default("")
      .describe(
        "Optional custom HTML/scripts injected into <head> on /p/{slug} (pixels, GTM, Roistat, verification meta).",
      ),
    customBodyHtml: z
      .string()
      .max(50_000)
      .default("")
      .describe(
        "Optional custom HTML/scripts injected before </body> on /p/{slug} (calltracking, widgets, callbacks).",
      ),
    customHtml: z
      .string()
      .max(150_000)
      .default("")
      .describe(
        "Full custom HTML markup rendered when renderMode is 'custom_html'.",
      ),
    abTest: z
      .object({
        enabled: z.boolean().default(false),
        trafficSplitPercentB: z.number().int().min(10).max(90).default(50),
        variantBLabel: z.string().trim().max(80).default("Вариант Б"),
        variantB: z
          .object({
            theme: miniLandingThemeSchema.optional(),
            accentColor: miniLandingAccentColorSchema.optional(),
            badgeText: z.string().trim().max(120).optional(),
            headline: z.string().trim().max(240).optional(),
            subtitle: z.string().trim().max(500).optional(),
            bullets: z
              .array(z.string().trim().min(1).max(220))
              .max(6)
              .optional(),
            giftText: z.string().trim().max(240).optional(),
            telegramButtonLabel: z.string().trim().max(80).optional(),
            maxButtonLabel: z.string().trim().max(80).optional(),
            renderMode: miniLandingRenderModeSchema.optional(),
            customHtml: z.string().max(150_000).optional(),
          })
          .default({}),
      })
      .default({
        enabled: false,
        trafficSplitPercentB: 50,
        variantBLabel: "Вариант Б",
        variantB: {},
      })
      .describe("Optional 50/50 A/B split test configuration on /p/{slug}."),
  })
  .describe(
    "Visual and copy configuration for a hosted /p/{slug} mini-landing.",
  )

const SCRIPT_BLOCK_RE = /<script\b[\s\S]*?(?:<\/script\s*>|$)/gi
const IFRAME_OBJECT_EMBED_RE =
  /<(?:iframe|object|embed|applet|base|meta)\b[\s\S]*?(?:<\/(?:iframe|object|embed|applet)\s*>|>)/gi
const INLINE_EVENT_ATTR_RE =
  /\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi
const DANGEROUS_HREF_SRC_RE =
  /\s+(?:href|src|action|formaction|xlink:href)\s*=\s*(?:"\s*(?:javascript|vbscript|data):[^"]*"|'\s*(?:javascript|vbscript|data):[^']*'|(?:\s*(?:javascript|vbscript|data):[^\s>]*))/gi
const STYLE_CLOSE_TAG_RE = /<\/style/gi

/**
 * Escapes closing `</style` sequences so user CSS cannot break out into raw HTML.
 */
export function sanitizeMiniLandingCss(css: string): string {
  return css.replace(STYLE_CLOSE_TAG_RE, "<\\/style")
}

function stripDangerousHtml(raw: string): string {
  return raw
    .replace(SCRIPT_BLOCK_RE, "")
    .replace(IFRAME_OBJECT_EMBED_RE, "")
    .replace(INLINE_EVENT_ATTR_RE, "")
    .replace(DANGEROUS_HREF_SRC_RE, "")
}

/**
 * Strips executable scripts and event handlers when importing a mini-landing
 * from an untrusted community bundle so a shared template code can never plant XSS.
 */
export function sanitizeMiniLandingForCommunityImport(
  input: MiniLandingConfig,
): { config: MiniLandingConfig; strippedExecutableCode: boolean } {
  const cleanedHtml = stripDangerousHtml(input.customHtml || "")
  const rawVariantBHtml = input.abTest?.variantB?.customHtml
  const cleanedVariantBHtml =
    typeof rawVariantBHtml === "string"
      ? stripDangerousHtml(rawVariantBHtml)
      : undefined

  const strippedExecutableCode =
    Boolean(input.customHeadHtml?.trim()) ||
    Boolean(input.customBodyHtml?.trim()) ||
    cleanedHtml !== (input.customHtml || "") ||
    (typeof rawVariantBHtml === "string" &&
      cleanedVariantBHtml !== rawVariantBHtml)

  return {
    config: {
      ...input,
      customCss: sanitizeMiniLandingCss(input.customCss || ""),
      customHeadHtml: "",
      customBodyHtml: "",
      customHtml: cleanedHtml,
      abTest: input.abTest
        ? {
            ...input.abTest,
            variantB: {
              ...input.abTest.variantB,
              ...(cleanedVariantBHtml === undefined
                ? {}
                : { customHtml: cleanedVariantBHtml }),
            },
          }
        : input.abTest,
    },
    strippedExecutableCode,
  }
}

export type MiniLandingConfig = z.infer<typeof miniLandingConfigSchema>

/**
 * Merges Variant B overrides onto Variant A base config when rendering Variant B.
 */
export function resolveMiniLandingVariantConfig(
  base: MiniLandingConfig,
  variant: "a" | "b",
): MiniLandingConfig {
  if (variant !== "b" || !base.abTest?.enabled) {
    return base
  }
  const b = base.abTest.variantB
  return {
    ...base,
    ...(b.theme ? { theme: b.theme } : {}),
    ...(b.accentColor ? { accentColor: b.accentColor } : {}),
    ...(b.badgeText !== undefined && b.badgeText.length > 0
      ? { badgeText: b.badgeText }
      : {}),
    ...(b.headline && b.headline.trim().length > 0
      ? { headline: b.headline }
      : {}),
    ...(b.subtitle !== undefined && b.subtitle.length > 0
      ? { subtitle: b.subtitle }
      : {}),
    ...(b.bullets && b.bullets.length > 0 ? { bullets: b.bullets } : {}),
    ...(b.giftText !== undefined && b.giftText.length > 0
      ? { giftText: b.giftText }
      : {}),
    ...(b.telegramButtonLabel && b.telegramButtonLabel.trim().length > 0
      ? { telegramButtonLabel: b.telegramButtonLabel }
      : {}),
    ...(b.maxButtonLabel && b.maxButtonLabel.trim().length > 0
      ? { maxButtonLabel: b.maxButtonLabel }
      : {}),
    ...(b.renderMode ? { renderMode: b.renderMode } : {}),
    ...(b.customHtml !== undefined && b.customHtml.trim().length > 0
      ? { customHtml: b.customHtml }
      : {}),
  }
}

export const DEFAULT_MINI_LANDING_CONFIG: MiniLandingConfig =
  miniLandingConfigSchema.parse({})

export type PublicMiniLandingDto = {
  slug: string
  name: string
  config: MiniLandingConfig
  abVariant?: "a" | "b"
  hasTelegram: boolean
  hasMax: boolean
  metrikaCounterId: string | null
  metrikaGoalLead: string
  vkPixelId: string | null
}
