"use client"

import { DonutChart } from "@chatbotx.io/ui/components/charts/donut-chart"
import { useTranslations } from "next-intl"
import { useMemo } from "react"
import { useAnalysisStore } from "../../provider/analysis-store-context"
import { formatAnalyticsChannelName } from "../../utils/channel-label"

export function AllContactsByChannelChart() {
  const t = useTranslations()
  const allContactsByChannel = useAnalysisStore(
    (state) => state.allContactsByChannel,
  )
  const contactsByChannel = useAnalysisStore((state) => state.contactsByChannel)

  const sourceRows =
    allContactsByChannel.length > 0 ? allContactsByChannel : contactsByChannel

  const data = useMemo(
    () =>
      sourceRows.map((item) => ({
        name: formatAnalyticsChannelName(
          item.dimension,
          t("analytics.unknown"),
        ),
        value: item.uniqueContacts,
      })),
    [sourceRows, t],
  )

  return (
    <DonutChart
      data={data}
      noDataLabel={t("analytics.noData")}
      title={t("analytics.allContactsByChannel")}
      valueLabel={t("analytics.contacts")}
    />
  )
}
