"use client"

import { DonutChart } from "@chatbotx.io/ui/components/charts/donut-chart"
import { useTranslations } from "next-intl"
import { useMemo } from "react"
import { useAnalysisStore } from "../../provider/analysis-store-context"
import { formatAnalyticsChannelName } from "../../utils/channel-label"

export function MessagesBySenderChart() {
  const t = useTranslations()
  const messagesBySender = useAnalysisStore((state) => state.messagesBySender)

  const data = useMemo(() => {
    const totals = new Map<string, number>()

    for (const item of messagesBySender) {
      const channelLabel = formatAnalyticsChannelName(
        item.channel,
        t("analytics.unknown"),
      )
      const senderLabel =
        item.senderType === "bot" ? t("analytics.bot") : t("analytics.human")

      const key = `${channelLabel} — ${senderLabel}`
      totals.set(key, (totals.get(key) || 0) + item.count)
    }

    return Array.from(totals.entries()).map(([name, value]) => ({
      name,
      value,
    }))
  }, [messagesBySender, t])

  return (
    <DonutChart
      data={data}
      noDataLabel={t("analytics.noData")}
      title={t("analytics.messagesSentByHumanOrBot")}
      valueLabel={t("analytics.messages")}
    />
  )
}
