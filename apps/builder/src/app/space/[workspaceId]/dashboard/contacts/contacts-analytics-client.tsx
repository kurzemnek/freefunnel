"use client"

import { ContactsDashboard } from "@chatbotx.io/analytics-nextjs/components/contacts-dashboard"
import type { ReactNode } from "react"
import { AnalyticsScopeFilterBar } from "@/features/analytics/components/analytics-scope-filter-bar"
import { useAnalyticsScopeStore } from "@/features/analytics/stores/analytics-scope-store"

export function ContactsAnalyticsClient({
  workspaceId,
  timezone,
  workspaceCreatedAt,
  nav,
}: {
  workspaceId: string
  timezone: string
  workspaceCreatedAt?: Date
  nav: ReactNode
}) {
  const inboxId = useAnalyticsScopeStore((s) => s.inboxId)
  const channelGroup = useAnalyticsScopeStore((s) => s.channelGroup)
  const entrySource = useAnalyticsScopeStore((s) => s.entrySource)

  const searchParams: Record<string, string | undefined> = {
    workspaceId,
    timezone,
  }
  if (inboxId) {
    searchParams.inboxId = inboxId
  }
  if (channelGroup) {
    searchParams.channelGroup = channelGroup
  }
  if (entrySource) {
    searchParams.entrySource = entrySource
  }

  return (
    <ContactsDashboard
      defaultSearchParams={
        searchParams as { workspaceId: string; timezone?: string }
      }
      filterBarSlot={<AnalyticsScopeFilterBar workspaceId={workspaceId} />}
      nav={nav}
      workspaceCreatedAt={workspaceCreatedAt}
    />
  )
}
