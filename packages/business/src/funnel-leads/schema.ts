import {
  createSelectSchema,
  funnelLeadFormModel,
  funnelLeadSubmissionModel,
} from "@chatbotx.io/database/schema"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"
import {
  isSafeWebOrRelativeUrl,
  miniLandingConfigSchema,
  safeOptionalImageUrlSchema,
} from "./mini-landing-config"

export {
  DEFAULT_MINI_LANDING_CONFIG,
  isSafeWebOrRelativeUrl,
  type MiniLandingAccentColor,
  type MiniLandingConfig,
  type MiniLandingTheme,
  miniLandingAccentColorSchema,
  miniLandingConfigSchema,
  miniLandingFaqItemSchema,
  miniLandingThemeSchema,
  type PublicMiniLandingDto,
  resolveMiniLandingVariantConfig,
  safeOptionalImageUrlSchema,
  safeWebOrRelativeUrlSchema,
} from "./mini-landing-config"

export const funnelLeadFormKindSchema = z
  .enum(["embed_form", "mini_landing"])
  .describe(
    "Capture mode: 'mini_landing' hosts a mobile landing page at /p/{slug}; 'embed_form' accepts CORS form submissions via embed.js.",
  )
export type FunnelLeadFormKind = z.infer<typeof funnelLeadFormKindSchema>

const allowedOriginItemSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .describe("Allowed website origin such as https://landing.example.ru.")

export const createFunnelLeadFormRequest = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe("Internal display name for this lead form or mini-landing."),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/)
    .describe(
      "Unique lowercase URL slug (latin letters, digits, hyphens) used in /p/{slug} and embed.js.",
    ),
  kind: funnelLeadFormKindSchema
    .default("embed_form")
    .describe(
      "Choose 'mini_landing' to publish a hosted page at /p/{slug}, or 'embed_form' for external websites.",
    ),
  allowedOrigins: z
    .array(allowedOriginItemSchema)
    .default([])
    .describe(
      "Optional CORS origin allowlist for external embed forms (leave empty to allow any origin).",
    ),
  miniLandingConfig: miniLandingConfigSchema
    .nullish()
    .describe(
      "Visual theme, copy, timer, cover image, FAQ, and button labels when kind is 'mini_landing'.",
    ),
  vkPixelId: z
    .string()
    .trim()
    .max(64)
    .nullish()
    .describe("Optional VK Ads Pixel ID (e.g. VK-RTRG-123456-abcde)."),
  telegramInboxId: zodBigintAsString()
    .nullish()
    .describe(
      "Connected Telegram inbox ID in this workspace for generating t.me deep-links.",
    ),
  maxInboxId: zodBigintAsString()
    .nullish()
    .describe(
      "Connected MAX inbox ID in this workspace for generating max.ru deep-links.",
    ),
  webinarEventId: zodBigintAsString()
    .nullish()
    .describe(
      "Optional webinar event ID to auto-enroll contacts when they claim the deep-link in the bot.",
    ),
  welcomeFlowTelegramId: zodBigintAsString()
    .nullish()
    .describe(
      "Optional flow ID triggered immediately when a visitor enters via the Telegram deep-link.",
    ),
  welcomeFlowMaxId: zodBigintAsString()
    .nullish()
    .describe(
      "Optional flow ID triggered immediately when a visitor enters via the MAX deep-link.",
    ),
  metrikaCounterId: z
    .string()
    .trim()
    .max(64)
    .nullish()
    .describe("Optional numeric Yandex Metrika counter ID."),
  metrikaOauthToken: z
    .string()
    .trim()
    .max(512)
    .nullish()
    .describe(
      "Optional Yandex Metrika OAuth token (stored encrypted at rest) for offline conversion uploads.",
    ),
  metrikaGoalLead: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default("ff_site_lead")
    .describe(
      "Yandex Metrika goal identifier fired when a visitor submits or clicks on the landing page.",
    ),
  metrikaGoalBot: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .default("ff_bot_registered")
    .describe(
      "Yandex Metrika offline goal identifier uploaded when the visitor starts the bot.",
    ),
  googleSpreadsheetId: z
    .string()
    .trim()
    .max(160)
    .nullish()
    .describe("Optional Google Spreadsheet ID for appending captured leads."),
  googleSheetTab: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .default("Лиды")
    .describe("Worksheet tab name inside the Google Spreadsheet."),
  googleServiceAccountJson: z
    .string()
    .trim()
    .max(10_000)
    .nullish()
    .describe(
      "Optional Google Service Account credentials JSON (stored encrypted at rest).",
    ),
  notifyTelegramChatId: z
    .string()
    .trim()
    .max(64)
    .nullish()
    .describe("Optional Telegram chat ID for instant lead notifications."),
})

export type CreateFunnelLeadFormRequest = z.infer<
  typeof createFunnelLeadFormRequest
>

export const updateFunnelLeadFormRequest = createFunnelLeadFormRequest
  .partial()
  .extend({
    id: zodBigintAsString().describe("Funnel lead form or mini-landing ID"),
    kind: funnelLeadFormKindSchema
      .optional()
      .describe(
        "Capture mode: 'mini_landing' (/p/{slug}) or 'embed_form' (external site).",
      ),
    allowedOrigins: z
      .array(allowedOriginItemSchema)
      .optional()
      .describe("Optional updated CORS origin allowlist for external forms."),
    metrikaGoalLead: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .describe("Yandex Metrika goal identifier for landing submissions."),
    metrikaGoalBot: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .describe("Yandex Metrika goal identifier for bot activation."),
    googleSheetTab: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .optional()
      .describe("Worksheet tab name inside the Google Spreadsheet."),
    active: z
      .boolean()
      .optional()
      .describe("Whether the form or mini-landing accepts public traffic"),
    clearMetrikaToken: z
      .boolean()
      .optional()
      .describe("Set true to clear stored Yandex Metrika OAuth token"),
    clearGoogleCredentials: z
      .boolean()
      .optional()
      .describe("Set true to clear stored Google Service Account JSON"),
  })

export type UpdateFunnelLeadFormRequest = z.infer<
  typeof updateFunnelLeadFormRequest
>

const safeOptionalLeadUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((val) => val === "" || isSafeWebOrRelativeUrl(val), {
    message:
      "URL must start with https://, http://, or a relative /path (javascript: and data: URLs are not allowed)",
  })

export const submitPublicLeadRequest = z.object({
  name: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(64).optional(),
  email: z.string().trim().max(160).optional(),
  chosenChannel: z.enum(["telegram", "max"]).optional(),
  abVariant: z.enum(["a", "b"]).optional(),
  consentPolicyUrl: z
    .string()
    .trim()
    .max(500)
    .refine((val) => val === "" || isSafeWebOrRelativeUrl(val), {
      message:
        "Consent policy URL must start with https://, http://, or a relative /path",
    })
    .optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
  utmSource: z.string().trim().max(255).optional(),
  utmMedium: z.string().trim().max(255).optional(),
  utmCampaign: z.string().trim().max(255).optional(),
  utmContent: z.string().trim().max(255).optional(),
  utmTerm: z.string().trim().max(255).optional(),
  yclid: z.string().trim().max(255).optional(),
  metrikaClientId: z.string().trim().max(255).optional(),
  landingUrl: safeOptionalLeadUrlSchema.optional(),
  referrerUrl: safeOptionalLeadUrlSchema.optional(),
  avatarUrl: safeOptionalImageUrlSchema.optional(),
})

export type SubmitPublicLeadRequest = z.infer<typeof submitPublicLeadRequest>

export const funnelLeadFormResource = createSelectSchema(funnelLeadFormModel, {
  id: zodBigintAsString(),
  workspaceId: zodBigintAsString(),
  telegramInboxId: zodBigintAsString().nullable(),
  maxInboxId: zodBigintAsString().nullable(),
  webinarEventId: zodBigintAsString().nullable(),
  welcomeFlowTelegramId: zodBigintAsString().nullable(),
  welcomeFlowMaxId: zodBigintAsString().nullable(),
}).omit({
  metrikaOauthTokenEncrypted: true,
  googleServiceAccountEncrypted: true,
})

export const funnelLeadSubmissionResource = createSelectSchema(
  funnelLeadSubmissionModel,
  {
    id: zodBigintAsString(),
    workspaceId: zodBigintAsString(),
    formId: zodBigintAsString(),
    contactId: zodBigintAsString().nullable(),
    contactInboxId: zodBigintAsString().nullable(),
  },
)

export const funnelLeadFormPublicResource = funnelLeadFormResource.omit({
  workspaceId: true,
})

export const funnelLeadSubmissionPublicResource =
  funnelLeadSubmissionResource.omit({
    workspaceId: true,
  })
