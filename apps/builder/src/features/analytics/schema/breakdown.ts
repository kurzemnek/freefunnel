import { z } from "zod"

export const entrySourceKindSchema = z.enum([
  "mini_landing",
  "lead_form",
  "reflink",
  "magic_link",
  "ads",
  "referral",
  "deeplink",
  "command",
  "import",
  "webchat",
  "direct",
])
export type EntrySourceKind = z.infer<typeof entrySourceKindSchema>

export const analyticsBreakdownRequestSchema = z.object({
  workspaceId: z.string().min(1),
  from: z.string(),
  to: z.string(),
  timezone: z.string().default("UTC"),
  inboxId: z.string().min(1).optional(),
  channelGroup: z.string().min(1).optional(),
  entrySource: z.string().min(1).optional(),
})
export type AnalyticsBreakdownRequest = z.infer<
  typeof analyticsBreakdownRequestSchema
>

export const channelOptionSchema = z.object({
  channel: z.string(),
  label: z.string(),
  botsCount: z.number(),
  totalContacts: z.number(),
})

export const botOptionSchema = z.object({
  inboxId: z.string(),
  name: z.string(),
  rawChannel: z.string(),
  effectiveChannel: z.string(),
  totalContacts: z.number(),
})

export const sourceOptionSchema = z.object({
  sourceKey: z.string(),
  label: z.string(),
  kind: entrySourceKindSchema,
  rawTrigger: z.string().nullable(),
  totalContacts: z.number(),
})

export const breakdownSummarySchema = z.object({
  workspaceTotalContacts: z.number(),
  totalContacts: z.number(),
  newContacts: z.number(),
  activeContacts: z.number(),
  blockedContactsTotal: z.number(),
  blockedContactsInRange: z.number(),
  incomingMessagesInRange: z.number(),
  botMessagesInRange: z.number(),
  incomingMessagesTotal: z.number(),
  botMessagesTotal: z.number(),
  leadSubmissionsInRange: z.number(),
  claimedLeadsInRange: z.number(),
  paidOrdersInRange: z.number(),
  paidRevenueRubInRange: z.number(),
})

export const botBreakdownRowSchema = z.object({
  inboxId: z.string(),
  name: z.string(),
  rawChannel: z.string(),
  effectiveChannel: z.string(),
  totalContacts: z.number(),
  sharePercent: z.number(),
  newContacts: z.number(),
  activeContacts: z.number(),
  blockedContacts: z.number(),
  incomingMessagesInRange: z.number(),
  botMessagesInRange: z.number(),
  incomingMessagesTotal: z.number(),
  botMessagesTotal: z.number(),
  topSourceLabel: z.string().nullable(),
})
export type BotBreakdownRow = z.infer<typeof botBreakdownRowSchema>

export const channelBreakdownRowSchema = z.object({
  channel: z.string(),
  label: z.string(),
  botsCount: z.number(),
  totalContacts: z.number(),
  sharePercent: z.number(),
  newContacts: z.number(),
  activeContacts: z.number(),
  blockedContacts: z.number(),
  incomingMessagesInRange: z.number(),
  botMessagesInRange: z.number(),
  incomingMessagesTotal: z.number(),
  botMessagesTotal: z.number(),
})
export type ChannelBreakdownRow = z.infer<typeof channelBreakdownRowSchema>

export const sourceBreakdownRowSchema = z.object({
  sourceKey: z.string(),
  label: z.string(),
  kind: entrySourceKindSchema,
  rawTrigger: z.string().nullable(),
  flowName: z.string().nullable(),
  channels: z.array(z.string()),
  botNames: z.array(z.string()),
  totalContacts: z.number(),
  sharePercent: z.number(),
  newContacts: z.number(),
  activeContacts: z.number(),
  deliveredFlowContacts: z.number(),
})
export type SourceBreakdownRow = z.infer<typeof sourceBreakdownRowSchema>

export const stackedSeriesPointSchema = z.object({
  bucket: z.string(),
  values: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      value: z.number(),
    }),
  ),
})
export type StackedSeriesPoint = z.infer<typeof stackedSeriesPointSchema>

export const miniLandingFunnelRowSchema = z.object({
  formId: z.string(),
  name: z.string(),
  slug: z.string(),
  kind: z.string(),
  viewsVariantA: z.number(),
  viewsVariantB: z.number(),
  totalViews: z.number(),
  submissionsTotal: z.number(),
  submissionsInRange: z.number(),
  claimedTelegram: z.number(),
  claimedMax: z.number(),
  claimedTotal: z.number(),
  leadCrPercent: z.number(),
  botClaimCrPercent: z.number(),
})
export type MiniLandingFunnelRow = z.infer<typeof miniLandingFunnelRowSchema>

export const utmBreakdownRowSchema = z.object({
  utmSource: z.string(),
  utmMedium: z.string(),
  utmCampaign: z.string(),
  leads: z.number(),
  claimedInBot: z.number(),
  conversionPercent: z.number(),
})
export type UtmBreakdownRow = z.infer<typeof utmBreakdownRowSchema>

export const topFlowBreakdownRowSchema = z.object({
  flowId: z.string(),
  flowName: z.string(),
  deliveredContacts: z.number(),
  clickedContacts: z.number(),
  failedContacts: z.number(),
})
export type TopFlowBreakdownRow = z.infer<typeof topFlowBreakdownRowSchema>

export const ruPaymentBreakdownRowSchema = z.object({
  ruleId: z.string(),
  name: z.string(),
  provider: z.string(),
  kind: z.string(),
  processedCount: z.number(),
  matchedContactsCount: z.number(),
  revenueRub: z.number(),
})
export type RuPaymentBreakdownRow = z.infer<typeof ruPaymentBreakdownRowSchema>

export const analyticsBreakdownResponseSchema = z.object({
  granularity: z.enum(["day", "month"]),
  options: z.object({
    channels: z.array(channelOptionSchema),
    bots: z.array(botOptionSchema),
    sources: z.array(sourceOptionSchema),
  }),
  summary: breakdownSummarySchema,
  byChannel: z.array(channelBreakdownRowSchema),
  byBot: z.array(botBreakdownRowSchema),
  bySource: z.array(sourceBreakdownRowSchema),
  timeseries: z.object({
    newContactsByBot: z.array(stackedSeriesPointSchema),
    newContactsByChannel: z.array(stackedSeriesPointSchema),
    newContactsBySource: z.array(stackedSeriesPointSchema),
    messagesByBot: z.array(stackedSeriesPointSchema),
  }),
  miniLandings: z.array(miniLandingFunnelRowSchema),
  utmBreakdown: z.array(utmBreakdownRowSchema),
  topFlows: z.array(topFlowBreakdownRowSchema),
  ruPayments: z.array(ruPaymentBreakdownRowSchema),
})
export type AnalyticsBreakdownResponse = z.infer<
  typeof analyticsBreakdownResponseSchema
>
