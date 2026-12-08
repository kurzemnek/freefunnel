import type {
  DispatchStats,
  DispatchStatsRow,
} from "../schemas/dispatch-measurement"

export function normalizeDispatchStats(
  rows: DispatchStatsRow[],
  unit: "recipient" | "dispatch",
  asOf = new Date(),
): DispatchStats {
  const stats: DispatchStats = {
    "message:sent": 0,
    "message:delivered": 0,
    "message:seen": 0,
    "flow:clicked": 0,
    "message:failed": 0,
  }
  let telegram = false
  let otherRecipients = 0
  let accepted = 0
  let failed = 0
  let earliest: Date | null = null
  for (const row of rows) {
    const telegramRow = row.channel === "telegram" || row.channel === "max"
    stats["message:sent"] +=
      Number(row.accepted) + (telegramRow ? 0 : Number(row.failed))
    stats["message:failed"] += Number(row.failed)
    stats["flow:clicked"] += Number(row.clicked)
    if (row.earliestEventAt) {
      const date = new Date(row.earliestEventAt)
      if (!earliest || date < earliest) {
        earliest = date
      }
    }
    if (telegramRow) {
      telegram = true
      accepted += Number(row.accepted)
      failed += Number(row.failed)
    } else {
      otherRecipients += Number(row.recipients)
      stats["message:delivered"] += Number(row.accepted)
      stats["message:seen"] += Number(row.seen)
    }
  }
  if (telegram) {
    const availability = otherRecipients > 0 ? "partial" : "unknown"
    stats.measurement = {
      source: "telegram_bot_api",
      storage: "legacy_delivered_at",
      unit,
      delivery: availability,
      read: availability,
      telegramAccepted: accepted,
      telegramFailed: failed,
      period: {
        kind: "retained_row_snapshot",
        earliestEventAt: earliest?.toISOString() ?? null,
        asOf: asOf.toISOString(),
      },
    }
  }
  return stats
}
