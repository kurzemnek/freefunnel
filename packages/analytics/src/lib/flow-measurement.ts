import type {
  FlowNodeStatsResponse,
  RawFlowNodeStatsResponse,
} from "../schemas/flow-stats"

/** Preserve historical rows while giving Telegram counters their real meaning. */
export function normalizeFlowMeasurements(
  raw: RawFlowNodeStatsResponse,
  asOf = new Date(),
): FlowNodeStatsResponse {
  return Object.fromEntries(
    Object.entries(raw).map(([id, value]) => {
      const { telegramCounts, session, ...stats } = value
      const { configured, sent, legacyDelivered, failed, otherChannelEvents } =
        telegramCounts
      if (!(configured || sent || legacyDelivered || failed)) {
        return [id, stats]
      }

      const availability = otherChannelEvents > 0 ? "partial" : "unknown"
      return [
        id,
        {
          ...stats,
          node: {
            ...stats.node,
            // The legacy aggregate includes failed attempts in sent and
            // Telegram API acceptance in delivered. Neither is a receipt.
            "message:sent": stats.node["message:sent"] - failed,
            "message:delivered":
              stats.node["message:delivered"] - legacyDelivered,
          },
          measurement: {
            source: "telegram_bot_api",
            delivery: availability,
            read: availability,
            telegramAccepted: sent + legacyDelivered,
            legacyTelegramAccepted: legacyDelivered,
            telegramFailed: failed,
            sessionId: session.id,
            sessionStartedAt: session.startedAt,
            asOf: asOf.toISOString(),
          },
        },
      ]
    }),
  )
}
