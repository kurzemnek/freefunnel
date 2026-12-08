"use client"

import type { ListInboxesResponse } from "@chatbotx.io/business"
import { buildInboxLink } from "@chatbotx.io/business/utils"
import type { ChannelType } from "@chatbotx.io/database/partials"
import type { InboxWithIntegrations } from "@chatbotx.io/database/types"
import { Card, CardContent } from "@chatbotx.io/ui/components/ui/card"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { useTranslations } from "next-intl"
import { memo } from "react"
import { useAnalyticsScopeStore } from "@/features/analytics/stores/analytics-scope-store"
import { ScanQRCodeDialog } from "@/features/qr-codes/scan-qrcode"
import { useTenantSettings } from "@/features/tenant"
import { InboxIcon } from "./inbox-icon"
import InboxNewCard from "./inbox-new-card"

type InboxCardListProps = {
  workspaceId: string
  allowAddNew?: boolean
  blocked?: boolean
  /** Why creation is blocked; picks the create-card copy. Defaults to the plan/trial message. */
  reason?: "status" | "mac" | null
  inboxes: ListInboxesResponse["data"]
}

export function InboxCardList({
  workspaceId,
  allowAddNew = true,
  blocked = false,
  reason,
  inboxes,
}: InboxCardListProps) {
  const selectedInboxId = useAnalyticsScopeStore((s) => s.inboxId)
  const toggleInboxId = useAnalyticsScopeStore((s) => s.toggleInboxId)
  const botCountsByInbox = useAnalyticsScopeStore((s) => s.botCountsByInbox)

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
      {inboxes.map((inbox) => (
        <BaseInboxCard
          contactCount={botCountsByInbox[inbox.id]}
          inbox={inbox}
          isSelected={selectedInboxId === inbox.id}
          key={inbox.id}
          onToggleSelect={() => toggleInboxId(inbox.id)}
        />
      ))}

      {allowAddNew && (
        <InboxNewCard
          blocked={blocked}
          reason={reason}
          workspaceId={workspaceId}
        />
      )}
    </div>
  )
}

const BaseInboxCard = memo(function BaseInboxCard({
  inbox,
  isSelected,
  contactCount,
  onToggleSelect,
}: {
  inbox: ListInboxesResponse["data"][number]
  isSelected: boolean
  contactCount?: number
  onToggleSelect: () => void
}) {
  const t = useTranslations()
  const { appUrl } = useTenantSettings()
  // Channels with no public chat link (threads, api) still get a card — only
  // the QR/test action needs a link, so hiding the whole card dropped a
  // connected inbox from the dashboard entirely.
  const link = buildInboxLink(appUrl, inbox as InboxWithIntegrations)

  return (
    <Card
      className={cn(
        "py-3 transition-colors hover:border-foreground/30",
        isSelected && "border-foreground bg-accent/40",
      )}
    >
      <CardContent className="flex items-start justify-between gap-2 px-4">
        <button
          aria-pressed={isSelected}
          className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 text-left"
          onClick={onToggleSelect}
          type="button"
        >
          <InboxIcon
            channel={inbox.channel as ChannelType}
            label={inbox.name}
            labelClassName={cn(isSelected && "font-medium")}
          />

          {typeof contactCount === "number" ? (
            <div className="flex flex-wrap items-center gap-2 pl-7 text-xs">
              <span className="text-muted-foreground tabular-nums">
                {contactCount.toLocaleString("ru-RU")} подписчиков
              </span>
              {isSelected ? (
                <span className="font-medium text-foreground">
                  · Срез активен
                </span>
              ) : null}
            </div>
          ) : null}
        </button>

        {link ? (
          <ScanQRCodeDialog
            link={link}
            title={t("actions.connectFeature", {
              feature: inbox.name,
            })}
            triggerName={t("actions.testNow")}
          />
        ) : null}
      </CardContent>
    </Card>
  )
})
