"use client"

import { DonutChart } from "@chatbotx.io/ui/components/charts/donut-chart"
import { useTranslations } from "next-intl"
import { useMemo } from "react"
import { useAnalysisStore } from "../../provider/analysis-store-context"
import { formatAnalyticsChannelName } from "../../utils/channel-label"

export function ContactsByChannelChart() {
  const t = useTranslations()
  const contactsByChannel = useAnalysisStore((state) => state.contactsByChannel)

  const data = useMemo(
    () =>
      contactsByChannel.map((item) => ({
        name: formatAnalyticsChannelName(
          item.dimension,
          t("analytics.unknown"),
        ),
        value: item.uniqueContacts,
      })),
    [contactsByChannel, t],
  )

  return (
    <DonutChart
      data={data}
      noDataLabel={t("analytics.noData")}
      title={t("analytics.newContactsByChannel")}
      valueLabel={t("analytics.contacts")}
    />
  )
}
