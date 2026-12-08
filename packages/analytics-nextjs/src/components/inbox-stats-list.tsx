"use client"

import { useAnalysisStore } from "@chatbotx.io/analytics-nextjs/provider/analysis-store-context"
import { Card, CardContent } from "@chatbotx.io/ui/components/ui/card"
import { useTranslations } from "next-intl"

export default function InboxStatsList() {
  const t = useTranslations()
  const loading = useAnalysisStore((s) => s.loading)
  const totalContacts = useAnalysisStore((s) => s.inboxTotalContacts)
  const newContacts = useAnalysisStore((s) => s.inboxNewContacts)
  const activeContacts = useAnalysisStore((s) => s.inboxActiveContacts)
  const blockedContacts = useAnalysisStore((s) => s.inboxBlockedContacts)

  const cards = [
    { label: t("analytics.contacts"), value: totalContacts ?? 0 },
    { label: t("analytics.newContacts"), value: newContacts ?? 0 },
    { label: t("analytics.activeContacts"), value: activeContacts ?? 0 },
    { label: t("analytics.blockedContacts"), value: blockedContacts ?? 0 },
  ]

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {cards.map((card) => (
        <Card className="py-4" key={card.label}>
          <CardContent className="flex flex-col items-start justify-center gap-1.5 px-4">
            <h3 className="font-medium text-muted-foreground text-xs">
              {card.label}
            </h3>
            {loading ? (
              <span
                aria-hidden="true"
                className="inline-block h-7 w-16 animate-pulse rounded bg-muted"
              />
            ) : (
              <p className="font-semibold text-2xl tabular-nums tracking-tight">
                {card.value.toLocaleString()}
              </p>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
