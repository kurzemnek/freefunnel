"use client"

import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import { useMemo } from "react"
import { AppTab } from "@/components/app-tab"
import { useInboxList } from "@/features/inboxes/provider/inbox-hook"
import { useWorkspaceId } from "@/hooks/routing"

const META_PAGE_CHANNELS = new Set([
  "messenger",
  "instagram",
  "whatsapp",
  "threads",
])

export function KeywordsTab() {
  const t = useTranslations()
  const pathname = usePathname()
  const workspaceId = useWorkspaceId()
  const inboxes = useInboxList()

  const activeTab = useMemo(() => {
    const segments = pathname.split("/")
    return segments.at(-1)
  }, [pathname])

  const hasMetaChannel = useMemo(
    () => inboxes.some((inbox) => META_PAGE_CHANNELS.has(inbox.channel)),
    [inboxes],
  )

  const tabs = useMemo(
    () => [
      {
        label: t("keywords.tabs.contact"),
        value: "automated-responses",
      },
      {
        label: t("keywords.tabs.page"),
        value: "page-automated-responses",
      },
    ],
    [t],
  )

  if (!hasMetaChannel && activeTab !== "page-automated-responses") {
    return null
  }

  return (
    <AppTab
      tabs={tabs.map((tab) => ({
        label: tab.label,
        href: `/space/${workspaceId}/${tab.value}`,
        isActive: activeTab === tab.value,
      }))}
    />
  )
}
