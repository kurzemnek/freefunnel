"use client"

import type { ChannelType } from "@chatbotx.io/database/partials"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@chatbotx.io/ui/components/ui/dropdown-menu"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { endOfDay, startOfDay, subDays } from "date-fns"
import {
  BotIcon,
  CheckIcon,
  ChevronDownIcon,
  FilterXIcon,
  GitBranchIcon,
  LayersIcon,
} from "lucide-react"
import { useEffect } from "react"
import { InboxIcon } from "@/features/inboxes/components/inbox-icon"
import { client } from "@/lib/orpc/orpc"
import { formatEffectiveChannelLabel } from "../lib/channel-display"
import { useAnalyticsScopeStore } from "../stores/analytics-scope-store"

export function AnalyticsScopeFilterBar({
  workspaceId,
  skipAutoFetch = false,
}: {
  workspaceId: string
  /** Set true on SourcesBreakdownDashboard, which already loads and populates options. */
  skipAutoFetch?: boolean
}) {
  const inboxId = useAnalyticsScopeStore((s) => s.inboxId)
  const channelGroup = useAnalyticsScopeStore((s) => s.channelGroup)
  const entrySource = useAnalyticsScopeStore((s) => s.entrySource)
  const options = useAnalyticsScopeStore((s) => s.options)
  const optionsLoadedForWorkspace = useAnalyticsScopeStore(
    (s) => s.optionsLoadedForWorkspace,
  )
  const hydrateFromUrlOnce = useAnalyticsScopeStore((s) => s.hydrateFromUrlOnce)
  const setInboxId = useAnalyticsScopeStore((s) => s.setInboxId)
  const setChannelGroup = useAnalyticsScopeStore((s) => s.setChannelGroup)
  const setEntrySource = useAnalyticsScopeStore((s) => s.setEntrySource)
  const resetFilters = useAnalyticsScopeStore((s) => s.resetFilters)
  const setOptions = useAnalyticsScopeStore((s) => s.setOptions)

  useEffect(() => {
    hydrateFromUrlOnce(workspaceId)
  }, [hydrateFromUrlOnce, workspaceId])

  useEffect(() => {
    if (skipAutoFetch || optionsLoadedForWorkspace === workspaceId) {
      return
    }
    let cancelled = false
    const now = new Date()
    client.funnelAnalyticsAPI
      .getSourcesBreakdownAuthenticatedAPI({
        workspaceId,
        from: startOfDay(subDays(now, 29)).toISOString(),
        to: endOfDay(now).toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
      .then((res) => {
        if (!cancelled) {
          setOptions(workspaceId, res.options)
        }
      })
      .catch(() => {
        // Silent fallback: filter dropdowns stay on default "All"
      })
    return () => {
      cancelled = true
    }
  }, [optionsLoadedForWorkspace, setOptions, skipAutoFetch, workspaceId])

  const filteredBots = channelGroup
    ? options.bots.filter((b) => b.effectiveChannel === channelGroup)
    : options.bots

  const activeChannelLabel = channelGroup
    ? (options.channels.find((c) => c.channel === channelGroup)?.label ??
      formatEffectiveChannelLabel(channelGroup))
    : "Все каналы"

  const activeBotLabel = inboxId
    ? (options.bots.find((b) => b.inboxId === inboxId)?.name ?? "Выбранный бот")
    : "Все боты"

  const activeSourceLabel = entrySource
    ? (options.sources.find((s) => s.sourceKey === entrySource)?.label ??
      entrySource)
    : "Все источники"

  const hasAnyFilter = Boolean(channelGroup || inboxId || entrySource)

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {/* Канал / мессенджер */}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              className={cn(
                "max-w-[200px] justify-between gap-2",
                channelGroup && "border-foreground/50 bg-accent/50 font-medium",
              )}
              size="sm"
              type="button"
              variant="outline"
            >
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <LayersIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{activeChannelLabel}</span>
              </span>
              <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" />
            </Button>
          }
        />
        <DropdownMenuContent align="start" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuItem
              className="flex items-center justify-between gap-2"
              onClick={() => setChannelGroup(undefined)}
            >
              <span>Все каналы</span>
              {channelGroup ? null : <CheckIcon className="size-4 shrink-0" />}
            </DropdownMenuItem>
            {options.channels.map((ch) => (
              <DropdownMenuItem
                className="flex items-center justify-between gap-2"
                key={ch.channel}
                onClick={() => setChannelGroup(ch.channel)}
              >
                <InboxIcon
                  channel={ch.channel as ChannelType}
                  label={ch.label}
                  size="small"
                />
                <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs tabular-nums">
                  {ch.totalContacts.toLocaleString("ru-RU")}
                  {channelGroup === ch.channel ? (
                    <CheckIcon className="size-3.5 text-foreground" />
                  ) : null}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Бот / подключение */}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              className={cn(
                "max-w-[240px] justify-between gap-2",
                inboxId && "border-foreground/50 bg-accent/50 font-medium",
              )}
              size="sm"
              type="button"
              variant="outline"
            >
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <BotIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{activeBotLabel}</span>
              </span>
              <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" />
            </Button>
          }
        />
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuItem
              className="flex items-center justify-between gap-2"
              onClick={() => setInboxId(undefined)}
            >
              <span>Все боты</span>
              {inboxId ? null : <CheckIcon className="size-4 shrink-0" />}
            </DropdownMenuItem>
            {filteredBots.map((bot) => (
              <DropdownMenuItem
                className="flex items-center justify-between gap-2"
                key={bot.inboxId}
                onClick={() => setInboxId(bot.inboxId)}
              >
                <InboxIcon
                  channel={bot.rawChannel as ChannelType}
                  label={bot.name}
                  size="small"
                />
                <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs tabular-nums">
                  {bot.totalContacts.toLocaleString("ru-RU")}
                  {inboxId === bot.inboxId ? (
                    <CheckIcon className="size-3.5 text-foreground" />
                  ) : null}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Источник / точка входа */}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              className={cn(
                "max-w-[260px] justify-between gap-2",
                entrySource && "border-foreground/50 bg-accent/50 font-medium",
              )}
              size="sm"
              type="button"
              variant="outline"
            >
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <GitBranchIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{activeSourceLabel}</span>
              </span>
              <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" />
            </Button>
          }
        />
        <DropdownMenuContent
          align="start"
          className="max-h-80 w-80 overflow-y-auto"
        >
          <DropdownMenuGroup>
            <DropdownMenuItem
              className="flex items-center justify-between gap-2"
              onClick={() => setEntrySource(undefined)}
            >
              <span>Все источники входа</span>
              {entrySource ? null : <CheckIcon className="size-4 shrink-0" />}
            </DropdownMenuItem>
            {options.sources.map((src) => (
              <DropdownMenuItem
                className="flex items-center justify-between gap-2"
                key={src.sourceKey}
                onClick={() => setEntrySource(src.sourceKey)}
              >
                <span className="min-w-0 flex-1 truncate">{src.label}</span>
                <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs tabular-nums">
                  {src.totalContacts.toLocaleString("ru-RU")}
                  {entrySource === src.sourceKey ? (
                    <CheckIcon className="size-3.5 text-foreground" />
                  ) : null}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {hasAnyFilter ? (
        <Button
          className="gap-1.5 text-muted-foreground hover:text-foreground"
          onClick={resetFilters}
          size="sm"
          type="button"
          variant="ghost"
        >
          <FilterXIcon className="size-3.5" />
          Сбросить срез
        </Button>
      ) : null}
    </div>
  )
}
