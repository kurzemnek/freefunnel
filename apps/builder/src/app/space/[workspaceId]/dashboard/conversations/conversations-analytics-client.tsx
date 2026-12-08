"use client"

import { ConversationsDashboard } from "@chatbotx.io/analytics-nextjs/components/conversations-dashboard"
import type { ReactNode } from "react"
import { AnalyticsScopeFilterBar } from "@/features/analytics/components/analytics-scope-filter-bar"
import { useAnalyticsScopeStore } from "@/features/analytics/stores/analytics-scope-store"

export function ConversationsAnalyticsClient({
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
    <div className="flex flex-col gap-4">
      <ConversationsDashboard
        defaultSearchParams={
          searchParams as { workspaceId: string; timezone?: string }
        }
        filterBarSlot={<AnalyticsScopeFilterBar workspaceId={workspaceId} />}
        nav={nav}
        workspaceCreatedAt={workspaceCreatedAt}
      />
    </div>
  )
}
