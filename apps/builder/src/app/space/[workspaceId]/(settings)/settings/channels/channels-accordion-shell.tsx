"use client"

import type { ChannelType } from "@chatbotx.io/database/partials"
import { ChevronDownIcon, GlobeIcon } from "lucide-react"
import { useParams, useSelectedLayoutSegment } from "next/navigation"
import { type ReactNode, useEffect, useMemo, useState } from "react"
import { RouteAccordionShell } from "@/components/route-accordion-shell"
import { InboxIcon } from "@/features/inboxes/components/inbox-icon"

const PRIMARY_CHANNELS = new Set<ChannelType>([
  "telegram",
  "max",
  "webchat",
  "api",
  "smtp",
])

type ChannelsAccordionShellProps = {
  readonly children?: ReactNode
  /**
   * Channels to render an accordion row for. Already filtered to what the
   * workspace's platform admin / white-label owner allows to be *managed*
   * here, unioned with channels the workspace already has connected inboxes
   * for (grandfathering) — computed server-side in `layout.tsx` via
   * `resolveVisibleChannels`.
   */
  readonly visibleChannels: ChannelType[]
}

/** Channels settings list — see `RouteAccordionShell` for navigation shape. */
export function ChannelsAccordionShell({
  children,
  visibleChannels,
}: ChannelsAccordionShellProps) {
  const params = useParams<{ workspaceId: string }>()
  const activeSegment = useSelectedLayoutSegment()
  const basePath = `/space/${params.workspaceId}/settings/channels`

  const primaryChannels = useMemo(
    () => visibleChannels.filter((channel) => PRIMARY_CHANNELS.has(channel)),
    [visibleChannels],
  )
  const secondaryChannels = useMemo(
    () => visibleChannels.filter((channel) => !PRIMARY_CHANNELS.has(channel)),
    [visibleChannels],
  )

  const isSecondaryActive = Boolean(
    activeSegment &&
      secondaryChannels.some((channel) => channel === activeSegment),
  )

  const [secondaryOpen, setSecondaryOpen] = useState(isSecondaryActive)

  useEffect(() => {
    if (isSecondaryActive) {
      setSecondaryOpen(true)
    }
  }, [isSecondaryActive])

  return (
    <div className="space-y-4">
      {primaryChannels.length > 0 && (
        <RouteAccordionShell
          basePath={basePath}
          items={primaryChannels.map((channel) => ({
            value: channel,
            label: <InboxIcon channel={channel} />,
          }))}
        >
          {children}
        </RouteAccordionShell>
      )}

      {secondaryChannels.length > 0 && (
        <details
          className="group overflow-hidden rounded-xl border bg-card"
          onToggle={(event) => {
            setSecondaryOpen(event.currentTarget.open)
          }}
          open={secondaryOpen || isSecondaryActive}
        >
          <summary className="flex w-full cursor-pointer select-none list-none items-center justify-between gap-3 px-4 py-3.5 text-start font-medium text-sm transition-colors hover:bg-muted/60 [&::-webkit-details-marker]:hidden">
            <div className="flex items-center gap-2.5 text-muted-foreground">
              <GlobeIcon className="size-4 shrink-0" />
              <span>
                Международные каналы (Instagram, WhatsApp, Messenger, TikTok)
              </span>
            </div>
            <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="border-t p-3">
            <RouteAccordionShell
              basePath={basePath}
              items={secondaryChannels.map((channel) => ({
                value: channel,
                label: <InboxIcon channel={channel} />,
              }))}
            >
              {children}
            </RouteAccordionShell>
          </div>
        </details>
      )}
    </div>
  )
}
