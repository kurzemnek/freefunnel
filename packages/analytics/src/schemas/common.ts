import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

const FROM_FLOOR = new Date("2020-01-01T00:00:00.000Z")

export const timeRangeQuerySchema = z.object({
  from: z
    .string()
    .transform((val) => {
      const d = new Date(val)
      return d < FROM_FLOOR ? FROM_FLOOR : d
    })
    .describe(
      "ISO 8601 start of the time range (inclusive). Clamped to 2020-01-01 at the earliest.",
    ),
  to: z
    .string()
    .transform((val) => new Date(val))
    .describe("ISO 8601 end of the time range (exclusive)."),
  timezone: z
    .string()
    .default("UTC")
    .describe("IANA timezone used to bucket results, e.g. `America/New_York`."),
  workspaceId: zodBigintAsString(),
  inboxId: zodBigintAsString()
    .optional()
    .describe("Optional inbox/channel connection ID to scope analytics to a single bot."),
  channelGroup: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .optional()
    .describe("Optional channel group filter (e.g. `telegram`, `max`, `instagram`, `webchat`)."),
  entrySource: z
    .string()
    .trim()
    .min(1)
    .max(256)
    .optional()
    .describe("Optional entry source or UTM campaign filter."),
})
export type TimeRangeQuery = z.infer<typeof timeRangeQuerySchema>

export const granularityDayHourMinuteSchema = z.enum(["minute", "hour", "day"])
export const granularityDayMonthSchema = z.enum(["day", "month"])

export const timeRangeQueryWithGranularityMHDSchema =
  timeRangeQuerySchema.extend({
    granularity: granularityDayHourMinuteSchema
      .default("day")
      .describe("Bucket size for the returned time series."),
  })

export const timeRangeQueryWithGranularityDMSchema =
  timeRangeQuerySchema.extend({
    granularity: granularityDayMonthSchema
      .default("day")
      .describe("Bucket size for the returned time series."),
  })

export const contactInfoSchema = z.object({
  id: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  avatar: z.string().nullable(),
})
export type ContactInfo = z.infer<typeof contactInfoSchema>

export const contactEventData = z.object({
  contactId: z.string(),
  contactInboxId: z.string(),
  occurredAt: z.string(),
  sourceId: z.string().optional(),
  channel: z.string().optional(),
  conversationId: z.string().optional(),
  errorContent: z.string().nullable().optional(),
})

export type ContactEventData = z.infer<typeof contactEventData>
