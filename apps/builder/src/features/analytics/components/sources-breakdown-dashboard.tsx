"use client"

import {
  DateRangePresetFilter,
  type DateRangeResult,
} from "@chatbotx.io/analytics-nextjs/components/date-range-preset-filter"
import type { ChannelType } from "@chatbotx.io/database/partials"
import BarChart from "@chatbotx.io/ui/components/charts/bar-chart"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@chatbotx.io/ui/components/ui/table"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { endOfDay, startOfDay, subDays } from "date-fns"
import { ArrowUpRightIcon, CheckIcon, FilterIcon } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import { InboxIcon } from "@/features/inboxes/components/inbox-icon"
import { client } from "@/lib/orpc/orpc"
import { formatEffectiveChannelLabel } from "../lib/channel-display"
import type {
  AnalyticsBreakdownResponse,
  EntrySourceKind,
} from "../schema/breakdown"
import { useAnalyticsScopeStore } from "../stores/analytics-scope-store"
import { AnalyticsScopeFilterBar } from "./analytics-scope-filter-bar"

type ChartMode = "bots" | "channels" | "sources" | "messages"
type AttributionTab = "sources" | "landings" | "utm"

const SOURCE_KIND_LABELS: Record<EntrySourceKind, string> = {
  mini_landing: "Мини-лендинг",
  lead_form: "Лид-форма",
  reflink: "Реф-ссылка",
  magic_link: "Редирект",
  ads: "Реклама",
  referral: "Метка",
  deeplink: "Диплинк /start",
  command: "Команда бота",
  import: "Импорт",
  webchat: "Виджет",
  direct: "Прямой вход",
}

const CHART_TITLES: Record<ChartMode, string> = {
  bots: "Новые подписчики в разрезе ботов",
  channels: "Новые подписчики в разрезе каналов",
  sources: "Новые подписчики по точкам входа",
  messages: "Сообщения в разрезе ботов",
}

function formatBotsNoun(count: number): string {
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) {
    return "ботов"
  }
  if (mod10 === 1) {
    return "бот"
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return "бота"
  }
  return "ботов"
}

function selectRawSeries(data: AnalyticsBreakdownResponse, mode: ChartMode) {
  switch (mode) {
    case "bots":
      return data.timeseries.newContactsByBot
    case "channels":
      return data.timeseries.newContactsByChannel
    case "sources":
      return data.timeseries.newContactsBySource
    default:
      return data.timeseries.messagesByBot
  }
}

const PROVIDER_LABELS: Record<string, string> = {
  yookassa: "ЮKassa",
  prodamus: "Prodamus",
  robokassa: "Robokassa",
  getcourse: "GetCourse",
  tbank: "Т-Касса",
  bitrix24: "Битрикс24",
  amocrm: "amoCRM",
}

function formatBucketLabel(iso: string, granularity: "day" | "month"): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  if (granularity === "month") {
    return date.toLocaleDateString("ru-RU", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    })
  }
  return date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })
}

export function SourcesBreakdownDashboard({
  workspaceId,
  timezone,
  workspaceCreatedAt,
  nav,
}: {
  workspaceId: string
  timezone: string
  workspaceCreatedAt?: Date
  nav?: ReactNode
}) {
  const inboxId = useAnalyticsScopeStore((s) => s.inboxId)
  const channelGroup = useAnalyticsScopeStore((s) => s.channelGroup)
  const entrySource = useAnalyticsScopeStore((s) => s.entrySource)
  const setInboxId = useAnalyticsScopeStore((s) => s.setInboxId)
  const setChannelGroup = useAnalyticsScopeStore((s) => s.setChannelGroup)
  const setEntrySource = useAnalyticsScopeStore((s) => s.setEntrySource)
  const setOptions = useAnalyticsScopeStore((s) => s.setOptions)

  const [range, setRange] = useState<DateRangeResult>(() => {
    const today = new Date()
    return {
      from: startOfDay(subDays(today, 29)),
      to: endOfDay(today),
    }
  })

  const [data, setData] = useState<AnalyticsBreakdownResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [chartMode, setChartMode] = useState<ChartMode>("bots")
  const [attributionTab, setAttributionTab] =
    useState<AttributionTab>("sources")

  const fetchBreakdown = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res =
        await client.funnelAnalyticsAPI.getSourcesBreakdownAuthenticatedAPI({
          workspaceId,
          from: range.from.toISOString(),
          to: range.to.toISOString(),
          timezone,
          inboxId,
          channelGroup,
          entrySource,
        })
      setData(res)
      setOptions(workspaceId, res.options)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Не удалось загрузить аналитику по источникам и ботам",
      )
    } finally {
      setLoading(false)
    }
  }, [
    channelGroup,
    entrySource,
    inboxId,
    range.from,
    range.to,
    setOptions,
    timezone,
    workspaceId,
  ])

  useEffect(() => {
    fetchBreakdown()
  }, [fetchBreakdown])

  const isFiltered = Boolean(inboxId || channelGroup || entrySource)

  const chartData = useMemo(() => {
    if (!data) {
      return []
    }
    const granularity = data.granularity
    const rawSeries = selectRawSeries(data, chartMode)

    return rawSeries.map((pt) => ({
      name: formatBucketLabel(pt.bucket, granularity),
      value: pt.values.map((v) => ({
        label: v.label,
        value: v.value,
      })),
    }))
  }, [chartMode, data])

  const chartTitle = CHART_TITLES[chartMode]

  const summary = data?.summary
  const showPaymentsKpi =
    (summary?.paidOrdersInRange ?? 0) > 0 || (data?.ruPayments.length ?? 0) > 0

  const totalMessagesInRange =
    (summary?.incomingMessagesInRange ?? 0) + (summary?.botMessagesInRange ?? 0)
  const totalMessagesLifetime =
    (summary?.incomingMessagesTotal ?? 0) + (summary?.botMessagesTotal ?? 0)

  return (
    <div className="flex flex-col gap-4">
      {/* Панель срезов и дат */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <AnalyticsScopeFilterBar skipAutoFetch workspaceId={workspaceId} />
        </div>
        <DateRangePresetFilter
          defaultPreset="last30"
          onChange={setRange}
          workspaceCreatedAt={workspaceCreatedAt}
        />
      </div>

      <div className="flex flex-col gap-4 md:flex-row md:gap-6">
        {nav}

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {error ? (
            <Card className="border-destructive/40">
              <CardContent className="flex items-center justify-between gap-3 py-4 text-sm">
                <span className="text-destructive">{error}</span>
                <Button
                  onClick={fetchBreakdown}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Повторить
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {/* Верхние KPI выбранного среза */}
          <div
            className={cn(
              "grid grid-cols-2 gap-3",
              showPaymentsKpi ? "xl:grid-cols-5" : "lg:grid-cols-4",
            )}
          >
            <Card className="py-4">
              <CardContent className="flex flex-col gap-1 px-4">
                <span className="font-medium text-muted-foreground text-xs">
                  {isFiltered ? "Подписчики в срезе" : "Всего подписчиков"}
                </span>
                {loading && !data ? (
                  <span className="h-7 w-20 animate-pulse rounded bg-muted" />
                ) : (
                  <>
                    <span className="font-semibold text-2xl tabular-nums tracking-tight">
                      {(summary?.totalContacts ?? 0).toLocaleString("ru-RU")}
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {isFiltered && (summary?.workspaceTotalContacts ?? 0) > 0
                        ? `из ${(summary?.workspaceTotalContacts ?? 0).toLocaleString("ru-RU")} (${Math.round(((summary?.totalContacts ?? 0) / (summary?.workspaceTotalContacts ?? 1)) * 1000) / 10}%)`
                        : `ботов подключено: ${data?.options.bots.length ?? 0}`}
                    </span>
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="py-4">
              <CardContent className="flex flex-col gap-1 px-4">
                <span className="font-medium text-muted-foreground text-xs">
                  Новые за период
                </span>
                {loading && !data ? (
                  <span className="h-7 w-16 animate-pulse rounded bg-muted" />
                ) : (
                  <>
                    <span className="font-semibold text-2xl tabular-nums tracking-tight">
                      +{(summary?.newContacts ?? 0).toLocaleString("ru-RU")}
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      отписок/блоков:{" "}
                      {(summary?.blockedContactsInRange ?? 0).toLocaleString(
                        "ru-RU",
                      )}{" "}
                      (всего{" "}
                      {(summary?.blockedContactsTotal ?? 0).toLocaleString(
                        "ru-RU",
                      )}
                      )
                    </span>
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="py-4">
              <CardContent className="flex flex-col gap-1 px-4">
                <span className="font-medium text-muted-foreground text-xs">
                  Активные за период
                </span>
                {loading && !data ? (
                  <span className="h-7 w-16 animate-pulse rounded bg-muted" />
                ) : (
                  <>
                    <span className="font-semibold text-2xl tabular-nums tracking-tight">
                      {(summary?.activeContacts ?? 0).toLocaleString("ru-RU")}
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {(summary?.totalContacts ?? 0) > 0
                        ? `${Math.round(((summary?.activeContacts ?? 0) / (summary?.totalContacts ?? 1)) * 1000) / 10}% выбранной базы`
                        : "вовлечённая аудитория"}
                    </span>
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="py-4">
              <CardContent className="flex flex-col gap-1 px-4">
                <span className="font-medium text-muted-foreground text-xs">
                  Сообщения за период
                </span>
                {loading && !data ? (
                  <span className="h-7 w-20 animate-pulse rounded bg-muted" />
                ) : (
                  <>
                    <span className="font-semibold text-2xl tabular-nums tracking-tight">
                      {totalMessagesInRange.toLocaleString("ru-RU")}
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {totalMessagesInRange > 0
                        ? `вх. ${(summary?.incomingMessagesInRange ?? 0).toLocaleString("ru-RU")} · бот ${(summary?.botMessagesInRange ?? 0).toLocaleString("ru-RU")}`
                        : `за всё время: ${totalMessagesLifetime.toLocaleString("ru-RU")}`}
                    </span>
                  </>
                )}
              </CardContent>
            </Card>

            {showPaymentsKpi ? (
              <Card className="py-4">
                <CardContent className="flex flex-col gap-1 px-4">
                  <span className="font-medium text-muted-foreground text-xs">
                    Оплаты РФ за период
                  </span>
                  {loading && !data ? (
                    <span className="h-7 w-20 animate-pulse rounded bg-muted" />
                  ) : (
                    <>
                      <span className="font-semibold text-2xl tabular-nums tracking-tight">
                        {(summary?.paidRevenueRubInRange ?? 0).toLocaleString(
                          "ru-RU",
                        )}{" "}
                        ₽
                      </span>
                      <span className="text-muted-foreground text-xs tabular-nums">
                        оплат:{" "}
                        {(summary?.paidOrdersInRange ?? 0).toLocaleString(
                          "ru-RU",
                        )}
                      </span>
                    </>
                  )}
                </CardContent>
              </Card>
            ) : null}
          </div>

          {/* Каналы (мессенджеры) + Многосерийная динамика */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <Card className="xl:col-span-5">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  По каналам и мессенджерам
                </CardTitle>
                <CardDescription className="text-xs">
                  Нажмите на канал, чтобы отфильтровать всю аналитику
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {(data?.byChannel.length ?? 0) === 0 ? (
                  <div className="flex h-44 items-center justify-center rounded-lg border border-border/60 border-dashed bg-muted/15 px-4 text-center text-muted-foreground text-sm">
                    Подключите бота, чтобы увидеть распределение по каналам
                  </div>
                ) : (
                  data?.byChannel.map((ch) => {
                    const selected = channelGroup === ch.channel
                    return (
                      <button
                        className={cn(
                          "flex w-full flex-col gap-2 rounded-lg border p-3 text-left transition-colors hover:border-foreground/30",
                          selected && "border-foreground bg-accent/40",
                        )}
                        key={ch.channel}
                        onClick={() =>
                          setChannelGroup(selected ? undefined : ch.channel)
                        }
                        type="button"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <InboxIcon
                              channel={ch.channel as ChannelType}
                              label={ch.label}
                              labelClassName="font-medium"
                              size="medium"
                            />
                            <span className="shrink-0 text-muted-foreground text-xs">
                              {ch.botsCount} {formatBotsNoun(ch.botsCount)}
                            </span>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <span className="font-semibold text-sm">
                              {ch.totalContacts.toLocaleString("ru-RU")}
                            </span>
                            <span className="ml-1.5 text-muted-foreground text-xs">
                              {ch.sharePercent}%
                            </span>
                          </div>
                        </div>

                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-foreground/75 transition-all"
                            style={{
                              width: `${Math.min(100, Math.max(ch.totalContacts > 0 ? 2 : 0, ch.sharePercent))}%`,
                            }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-muted-foreground text-xs tabular-nums">
                          <span>
                            Новые: +{ch.newContacts.toLocaleString("ru-RU")} ·
                            Активные:{" "}
                            {ch.activeContacts.toLocaleString("ru-RU")}
                          </span>
                          <span>
                            Сообщений:{" "}
                            {(ch.incomingMessagesInRange +
                              ch.botMessagesInRange >
                            0
                              ? ch.incomingMessagesInRange +
                                ch.botMessagesInRange
                              : ch.incomingMessagesTotal + ch.botMessagesTotal
                            ).toLocaleString("ru-RU")}
                          </span>
                        </div>
                      </button>
                    )
                  })
                )}
              </CardContent>
            </Card>

            <div className="flex min-w-0 flex-col gap-2 xl:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-muted-foreground text-xs">
                  Разрез графика динамики
                </span>
                <div className="inline-flex flex-wrap rounded-lg bg-muted/60 p-0.5">
                  {(
                    [
                      { id: "bots", label: "По ботам" },
                      { id: "channels", label: "По каналам" },
                      { id: "sources", label: "По источникам" },
                      { id: "messages", label: "Сообщения" },
                    ] as const
                  ).map((item) => (
                    <button
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs transition-colors",
                        chartMode === item.id
                          ? "bg-background font-medium text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                      key={item.id}
                      onClick={() => setChartMode(item.id)}
                      type="button"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <BarChart
                data={chartData}
                noDataLabel="За выбранный период новых событий в этом срезе не было — выберите «За всё время» или другой интервал"
                stacked
                title={chartTitle}
              />
            </div>
          </div>

          {/* Сравнение подключённых ботов */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Сравнение подключённых ботов
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Подписчики, активность за выбранный период, объём диалогов и
                    основная точка входа каждого бота
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="px-0 sm:px-6">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4 sm:pl-2">
                        Бот и основной источник
                      </TableHead>
                      <TableHead className="text-right">Подписчики</TableHead>
                      <TableHead className="text-right">Новые</TableHead>
                      <TableHead className="text-right">Активные</TableHead>
                      <TableHead className="text-right">
                        Сообщения (вх. / бот)
                      </TableHead>
                      <TableHead className="pr-4 text-right sm:pr-2">
                        Срез
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(data?.byBot.length ?? 0) === 0 ? (
                      <TableRow>
                        <TableCell
                          className="py-8 text-center text-muted-foreground text-sm"
                          colSpan={6}
                        >
                          Нет подключённых ботов в выбранном срезе.
                        </TableCell>
                      </TableRow>
                    ) : (
                      data?.byBot.map((bot) => {
                        const selected = inboxId === bot.inboxId
                        const hasRangeMsgs =
                          bot.incomingMessagesInRange + bot.botMessagesInRange >
                          0
                        return (
                          <TableRow
                            className={cn(selected && "bg-accent/40")}
                            key={bot.inboxId}
                          >
                            <TableCell className="max-w-[300px] pl-4 sm:pl-2">
                              <InboxIcon
                                channel={bot.rawChannel as ChannelType}
                                label={bot.name}
                                labelClassName="font-medium"
                                size="small"
                              />
                              <div className="mt-0.5 truncate pl-6 text-muted-foreground text-xs">
                                {formatEffectiveChannelLabel(
                                  bot.effectiveChannel,
                                )}
                                {bot.topSourceLabel
                                  ? ` · ${bot.topSourceLabel}`
                                  : ""}
                                {bot.blockedContacts > 0
                                  ? ` · блоков: ${bot.blockedContacts}`
                                  : ""}
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums">
                              <span className="font-semibold">
                                {bot.totalContacts.toLocaleString("ru-RU")}
                              </span>
                              <span className="ml-1.5 text-muted-foreground text-xs">
                                {bot.sharePercent}%
                              </span>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums">
                              +{bot.newContacts.toLocaleString("ru-RU")}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums">
                              {bot.activeContacts.toLocaleString("ru-RU")}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right text-xs tabular-nums">
                              {hasRangeMsgs ? (
                                <span>
                                  {bot.incomingMessagesInRange.toLocaleString(
                                    "ru-RU",
                                  )}{" "}
                                  /{" "}
                                  {bot.botMessagesInRange.toLocaleString(
                                    "ru-RU",
                                  )}
                                </span>
                              ) : (
                                <span
                                  className="text-muted-foreground"
                                  title="Показан объём за всё время (за выбранный период сообщений не было)"
                                >
                                  {bot.incomingMessagesTotal.toLocaleString(
                                    "ru-RU",
                                  )}{" "}
                                  /{" "}
                                  {bot.botMessagesTotal.toLocaleString("ru-RU")}{" "}
                                  (всего)
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="pr-4 text-right sm:pr-2">
                              <Button
                                className="h-7 gap-1 px-2.5 text-xs"
                                onClick={() =>
                                  setInboxId(selected ? undefined : bot.inboxId)
                                }
                                size="sm"
                                type="button"
                                variant={selected ? "default" : "outline"}
                              >
                                {selected ? (
                                  <>
                                    <CheckIcon className="size-3" />
                                    Выбран
                                  </>
                                ) : (
                                  <>
                                    <FilterIcon className="size-3" />
                                    Срез
                                  </>
                                )}
                              </Button>
                            </TableCell>
                          </TableRow>
                        )
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          {/* Источники трафика, мини-лендинги и UTM */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">
                    Источники трафика, точки входа и UTM-метки
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Откуда приходят подписчики: стартовые команды воронок,
                    диплинки, мини-лендинги, лид-формы и UTM-кампании
                  </CardDescription>
                </div>

                <div className="inline-flex flex-wrap rounded-lg bg-muted/60 p-0.5">
                  <button
                    className={cn(
                      "rounded-md px-3 py-1 text-xs transition-colors",
                      attributionTab === "sources"
                        ? "bg-background font-medium text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => setAttributionTab("sources")}
                    type="button"
                  >
                    Точки входа ({data?.bySource.length ?? 0})
                  </button>
                  <button
                    className={cn(
                      "rounded-md px-3 py-1 text-xs transition-colors",
                      attributionTab === "landings"
                        ? "bg-background font-medium text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => setAttributionTab("landings")}
                    type="button"
                  >
                    Мини-лендинги и формы ({data?.miniLandings.length ?? 0})
                  </button>
                  <button
                    className={cn(
                      "rounded-md px-3 py-1 text-xs transition-colors",
                      attributionTab === "utm"
                        ? "bg-background font-medium text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => setAttributionTab("utm")}
                    type="button"
                  >
                    UTM-разрез ({data?.utmBreakdown.length ?? 0})
                  </button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="px-0 sm:px-6">
              {attributionTab === "sources" ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-4 sm:pl-2">
                          Источник и бот
                        </TableHead>
                        <TableHead className="text-right">
                          Подписчики и доля
                        </TableHead>
                        <TableHead className="text-right">Новые</TableHead>
                        <TableHead className="text-right">Активные</TableHead>
                        <TableHead className="text-right">Доставлено</TableHead>
                        <TableHead className="pr-4 text-right sm:pr-2">
                          Срез
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(data?.bySource.length ?? 0) === 0 ? (
                        <TableRow>
                          <TableCell
                            className="py-8 text-center text-muted-foreground text-sm"
                            colSpan={6}
                          >
                            Источники входа для выбранного среза пока не
                            зафиксированы.
                          </TableCell>
                        </TableRow>
                      ) : (
                        data?.bySource.map((src) => {
                          const selected = entrySource === src.sourceKey
                          return (
                            <TableRow
                              className={cn(selected && "bg-accent/40")}
                              key={src.sourceKey}
                            >
                              <TableCell className="max-w-[340px] pl-4 sm:pl-2">
                                <div className="truncate font-medium text-sm">
                                  {src.flowName ?? src.label}
                                </div>
                                <div className="truncate text-muted-foreground text-xs">
                                  {[
                                    src.rawTrigger,
                                    SOURCE_KIND_LABELS[src.kind] ?? src.kind,
                                    src.botNames.join(", "),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </div>
                              </TableCell>
                              <TableCell className="min-w-[130px] text-right tabular-nums">
                                <div className="flex items-center justify-end gap-1.5">
                                  <span className="font-semibold">
                                    {src.totalContacts.toLocaleString("ru-RU")}
                                  </span>
                                  <span className="text-muted-foreground text-xs">
                                    {src.sharePercent}%
                                  </span>
                                </div>
                                <div className="mt-1 ml-auto h-1 w-20 overflow-hidden rounded-full bg-muted">
                                  <div
                                    className="h-full rounded-full bg-foreground/70"
                                    style={{
                                      width: `${Math.min(100, Math.max(2, src.sharePercent))}%`,
                                    }}
                                  />
                                </div>
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right tabular-nums">
                                +{src.newContacts.toLocaleString("ru-RU")}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right tabular-nums">
                                {src.activeContacts.toLocaleString("ru-RU")}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right tabular-nums">
                                {src.deliveredFlowContacts.toLocaleString(
                                  "ru-RU",
                                )}
                              </TableCell>
                              <TableCell className="pr-4 text-right sm:pr-2">
                                <Button
                                  className="h-7 gap-1 px-2.5 text-xs"
                                  onClick={() =>
                                    setEntrySource(
                                      selected ? undefined : src.sourceKey,
                                    )
                                  }
                                  size="sm"
                                  type="button"
                                  variant={selected ? "default" : "outline"}
                                >
                                  {selected ? (
                                    <>
                                      <CheckIcon className="size-3" />
                                      Выбран
                                    </>
                                  ) : (
                                    <>
                                      <FilterIcon className="size-3" />
                                      Срез
                                    </>
                                  )}
                                </Button>
                              </TableCell>
                            </TableRow>
                          )
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              ) : null}

              {attributionTab === "landings" &&
                (data?.miniLandings.length ?? 0) === 0 && (
                  <div className="mx-4 flex flex-col items-center justify-center gap-2 rounded-lg border border-border/60 border-dashed bg-muted/15 px-4 py-8 text-center sm:mx-0">
                    <p className="text-muted-foreground text-sm">
                      В этом пространстве пока нет мини-лендингов или лид-форм.
                    </p>
                    <Link
                      className="inline-flex items-center gap-1 font-medium text-foreground text-xs underline underline-offset-4"
                      href={`/space/${workspaceId}/mini-landings`}
                    >
                      Перейти в Мини-лендинги
                      <ArrowUpRightIcon className="size-3.5" />
                    </Link>
                  </div>
                )}

              {attributionTab === "landings" &&
                (data?.miniLandings.length ?? 0) > 0 && (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-4 sm:pl-2">
                            Страница / форма
                          </TableHead>
                          <TableHead className="text-right">
                            Просмотры (A / B)
                          </TableHead>
                          <TableHead className="text-right">
                            Заявки (всего / период)
                          </TableHead>
                          <TableHead className="text-right">
                            В Telegram
                          </TableHead>
                          <TableHead className="text-right">В MAX</TableHead>
                          <TableHead className="text-right">
                            CR в заявку
                          </TableHead>
                          <TableHead className="text-right">
                            Доходимость в бота
                          </TableHead>
                          <TableHead className="pr-4 text-right sm:pr-2">
                            Срез
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data?.miniLandings.map((ml) => {
                          const sKey = `form:${ml.formId}`
                          const selected = entrySource === sKey
                          return (
                            <TableRow
                              className={cn(selected && "bg-accent/40")}
                              key={ml.formId}
                            >
                              <TableCell className="max-w-[240px] pl-4 sm:pl-2">
                                <div className="truncate font-medium text-sm">
                                  {ml.name}
                                </div>
                                <div className="truncate text-muted-foreground text-xs">
                                  /{ml.kind === "mini_landing" ? "p" : "f"}/
                                  {ml.slug}
                                </div>
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right tabular-nums">
                                {ml.totalViews.toLocaleString("ru-RU")}
                                {ml.viewsVariantB > 0 ? (
                                  <span className="ml-1 text-muted-foreground text-xs">
                                    ({ml.viewsVariantA}/{ml.viewsVariantB})
                                  </span>
                                ) : null}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right tabular-nums">
                                <span className="font-semibold">
                                  {ml.submissionsTotal.toLocaleString("ru-RU")}
                                </span>
                                <span className="ml-1 text-muted-foreground text-xs">
                                  (+
                                  {ml.submissionsInRange.toLocaleString(
                                    "ru-RU",
                                  )}
                                  )
                                </span>
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right tabular-nums">
                                {ml.claimedTelegram.toLocaleString("ru-RU")}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right tabular-nums">
                                {ml.claimedMax.toLocaleString("ru-RU")}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right tabular-nums">
                                {ml.leadCrPercent}%
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right tabular-nums">
                                {ml.botClaimCrPercent}%
                              </TableCell>
                              <TableCell className="pr-4 text-right sm:pr-2">
                                <Button
                                  className="h-7 px-2.5 text-xs"
                                  onClick={() =>
                                    setEntrySource(selected ? undefined : sKey)
                                  }
                                  size="sm"
                                  type="button"
                                  variant={selected ? "default" : "outline"}
                                >
                                  {selected ? "Выбран" : "Срез"}
                                </Button>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}

              {attributionTab === "utm" &&
                (data?.utmBreakdown.length ?? 0) === 0 && (
                  <div className="mx-4 flex items-center justify-center rounded-lg border border-border/60 border-dashed bg-muted/15 px-4 py-8 text-center text-muted-foreground text-sm sm:mx-0">
                    За выбранный период заявок с UTM-метками не поступало.
                    Передавайте ?utm_source=...&utm_medium=...&utm_campaign=...
                    на мини-лендинги и лид-формы — раскладка появится здесь
                    автоматически.
                  </div>
                )}

              {attributionTab === "utm" &&
                (data?.utmBreakdown.length ?? 0) > 0 && (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-4 sm:pl-2">
                            utm_source
                          </TableHead>
                          <TableHead>utm_medium</TableHead>
                          <TableHead>utm_campaign</TableHead>
                          <TableHead className="text-right">Заявки</TableHead>
                          <TableHead className="text-right">
                            Перешли в бота
                          </TableHead>
                          <TableHead className="pr-4 text-right sm:pr-2">
                            Конверсия в бота
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data?.utmBreakdown.map((u) => (
                          <TableRow
                            key={`${u.utmSource}::${u.utmMedium}::${u.utmCampaign}`}
                          >
                            <TableCell className="pl-4 font-medium sm:pl-2">
                              {u.utmSource}
                            </TableCell>
                            <TableCell className="text-muted-foreground text-xs">
                              {u.utmMedium}
                            </TableCell>
                            <TableCell className="text-muted-foreground text-xs">
                              {u.utmCampaign}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {u.leads.toLocaleString("ru-RU")}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {u.claimedInBot.toLocaleString("ru-RU")}
                            </TableCell>
                            <TableCell className="pr-4 text-right font-medium tabular-nums sm:pr-2">
                              {u.conversionPercent}%
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
            </CardContent>
          </Card>

          {/* Сценарии в выбранном срезе + Оплаты РФ */}
          <div
            className={cn(
              "grid grid-cols-1 gap-4",
              (data?.ruPayments.length ?? 0) > 0 && "xl:grid-cols-12",
            )}
          >
            <Card
              className={cn(
                (data?.ruPayments.length ?? 0) > 0 && "xl:col-span-7",
              )}
            >
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Сценарии (воронки) за выбранный период
                </CardTitle>
                <CardDescription className="text-xs">
                  Уникальные получатели, клики по кнопкам и ошибки доставки с
                  учётом активного среза
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0 sm:px-6">
                {(data?.topFlows.length ?? 0) === 0 ? (
                  <div className="mx-4 flex items-center justify-center rounded-lg border border-border/60 border-dashed bg-muted/15 px-4 py-8 text-center text-muted-foreground text-sm sm:mx-0">
                    За выбранный период отправки по сценариям в этом срезе не
                    зафиксированы.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-4 sm:pl-2">
                            Сценарий
                          </TableHead>
                          <TableHead className="text-right">
                            Доставлено
                          </TableHead>
                          <TableHead className="text-right">Клики</TableHead>
                          <TableHead className="text-right">
                            Ошибки отправки
                          </TableHead>
                          <TableHead className="pr-4 text-right sm:pr-2">
                            Детали
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data?.topFlows.map((flow) => (
                          <TableRow key={flow.flowId}>
                            <TableCell className="max-w-[320px] truncate pl-4 font-medium sm:pl-2">
                              {flow.flowName}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums">
                              {flow.deliveredContacts.toLocaleString("ru-RU")}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums">
                              {flow.clickedContacts.toLocaleString("ru-RU")}
                            </TableCell>
                            <TableCell
                              className={cn(
                                "whitespace-nowrap text-right tabular-nums",
                                flow.failedContacts > 0
                                  ? "font-medium text-amber-600 dark:text-amber-400"
                                  : "text-muted-foreground",
                              )}
                            >
                              {flow.failedContacts.toLocaleString("ru-RU")}
                            </TableCell>
                            <TableCell className="pr-4 text-right sm:pr-2">
                              <Link
                                className="inline-flex items-center gap-1 text-muted-foreground text-xs hover:text-foreground"
                                href={`/space/${workspaceId}/flows/${flow.flowId}/analytics`}
                              >
                                Узлы
                                <ArrowUpRightIcon className="size-3.5" />
                              </Link>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>

            {(data?.ruPayments.length ?? 0) > 0 ? (
              <Card className="xl:col-span-5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Оплаты и CRM РФ</CardTitle>
                  <CardDescription className="text-xs">
                    Успешные вебхуки и выручка за период в активном срезе
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-0 sm:px-6">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-4 sm:pl-2">
                            Интеграция
                          </TableHead>
                          <TableHead className="text-right">События</TableHead>
                          <TableHead className="pr-4 text-right sm:pr-2">
                            Сумма
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data?.ruPayments.map((rule) => (
                          <TableRow key={rule.ruleId}>
                            <TableCell className="pl-4 sm:pl-2">
                              <div className="font-medium text-sm">
                                {rule.name}
                              </div>
                              <div className="text-muted-foreground text-xs">
                                {PROVIDER_LABELS[rule.provider] ??
                                  rule.provider}
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums">
                              {rule.processedCount.toLocaleString("ru-RU")}
                            </TableCell>
                            <TableCell className="whitespace-nowrap pr-4 text-right font-medium tabular-nums sm:pr-2">
                              {rule.revenueRub > 0
                                ? `${rule.revenueRub.toLocaleString("ru-RU")} ₽`
                                : "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
