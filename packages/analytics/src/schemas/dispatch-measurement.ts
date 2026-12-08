import { z } from "zod"

export const dispatchMeasurement = z
  .object({
    source: z.literal("telegram_bot_api"),
    storage: z.literal("legacy_delivered_at"),
    unit: z.enum(["recipient", "dispatch"]),
    delivery: z.enum(["unknown", "partial"]),
    read: z.enum(["unknown", "partial"]),
    telegramAccepted: z.number(),
    telegramFailed: z.number(),
    period: z.object({
      kind: z.literal("retained_row_snapshot"),
      earliestEventAt: z.string().nullable(),
      asOf: z.string(),
    }),
  })
  .describe(
    "Telegram acceptance is stored in the legacy deliveredAt column, not a delivery receipt. Counts are retained recipient/dispatch rows, not messages or a complete event history. Unknown/partial delivery and read counters must not be interpreted as zero reach. earliestEventAt is the earliest retained event, not a requested reporting window; asOf may be cached for 120 seconds.",
  )

export const dispatchStatsResponse = z.object({
  "message:sent": z.number(),
  "message:delivered": z.number(),
  "message:seen": z.number(),
  "flow:clicked": z.number(),
  "message:failed": z.number(),
  measurement: dispatchMeasurement.optional(),
})

export type DispatchStats = z.infer<typeof dispatchStatsResponse>
export type DispatchStatKey = Exclude<keyof DispatchStats, "measurement">

/** Raw channel groups; only services return the normalized public schema. */
export type DispatchStatsRow = {
  channel: string | null
  recipients: number | string
  accepted: number | string
  seen: number | string
  clicked: number | string
  failed: number | string
  earliestEventAt: Date | string | null
}
