"use client"

import type {
  GetSequenceStepStatsResponse,
  SequenceStepEventType,
} from "@chatbotx.io/analytics/schemas"
import { Skeleton } from "@chatbotx.io/ui/components/ui/skeleton"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { useParams } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { memo, useEffect, useState } from "react"
import { client } from "@/lib/orpc/orpc"
import { SequenceStepContactsDialog } from "./sequence-step-contacts-dialog"

type Props = {
  sequenceId: string
  stepId?: string
}

export const SequenceStepStats = memo(function SequenceStepStats({
  sequenceId,
  stepId,
}: Props) {
  const { workspaceId } = useParams<{ workspaceId: string }>()
  const t = useTranslations()
  const formatter = useFormatter()
  const [stats, setStats] = useState<GetSequenceStepStatsResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedEventType, setSelectedEventType] =
    useState<SequenceStepEventType>("message:sent")
  const [selectedTotal, setSelectedTotal] = useState(0)

  useEffect(() => {
    if (!stepId) {
      setIsLoading(false)
      return
    }

    let isMounted = true

    async function fetchStats(currentStepId: string) {
      try {
        const result: GetSequenceStepStatsResponse =
          await client.sequencesAPI.privateGetSequenceStepStatsAPI({
            workspaceId,
            sequenceId,
            stepId: currentStepId,
          })

        if (isMounted) {
          setStats(result)
          setError(null)
        }
      } catch (fetchError) {
        console.error("Failed to fetch sequence step stats:", fetchError)
        if (isMounted) {
          setError(
            fetchError instanceof Error
              ? fetchError.message
              : "Failed to load stats",
          )
        }
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    fetchStats(stepId)

    return () => {
      isMounted = false
    }
  }, [workspaceId, sequenceId, stepId])

  const formatValue = (value: number) =>
    stats === null ? "----" : formatter.number(value)

  const handleStatClick = (eventType: SequenceStepEventType, total: number) => {
    if (total > 0 && stepId) {
      setSelectedEventType(eventType)
      setSelectedTotal(total)
      setDialogOpen(true)
    }
  }

  const getPercentage = (value: number, total: number) => {
    if (!(value && total)) {
      return null
    }
    const percentage = (value / total) * 100
    return percentage.toFixed(1)
  }

  if (isLoading) {
    return (
      <div className="flex @6xl:w-100 w-full items-center justify-between gap-4">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-4 w-12" />
      </div>
    )
  }

  const sent = stats?.["message:sent"] ?? 0
  const delivered = stats?.["message:delivered"] ?? 0
  const seen = stats?.["message:seen"] ?? 0
  const clicked = stats?.["flow:clicked"] ?? 0
  const failed = stats?.["message:failed"] ?? 0

  const statItems: Array<{
    eventType: SequenceStepEventType
    label: string
    value: number
    percentage: string | null
    unavailable?: boolean
  }> = [
    {
      eventType: "message:sent",
      label:
        stats?.measurement?.delivery === "unknown"
          ? t("flowAnalytics.stats.accepted")
          : t("sequences.stats.sent"),
      value: sent,
      percentage: null,
    },
    {
      eventType: "message:delivered",
      label: t("sequences.stats.delivered"),
      value: delivered,
      percentage: stats?.measurement ? null : getPercentage(delivered, sent),
      unavailable: !!stats?.measurement,
    },
    {
      eventType: "message:seen",
      label: t("sequences.stats.seen"),
      value: seen,
      percentage: stats?.measurement ? null : getPercentage(seen, delivered),
      unavailable: !!stats?.measurement,
    },
    {
      eventType: "flow:clicked",
      label: t("sequences.stats.clicked"),
      value: clicked,
      percentage: getPercentage(clicked, stats?.measurement ? sent : delivered),
    },
    {
      eventType: "message:failed",
      label: t("sequences.stats.failed"),
      value: failed,
      percentage: stats?.measurement ? null : getPercentage(failed, sent),
    },
  ]

  return (
    <>
      <div
        className="grid @6xl:w-100 w-full @6xl:grid-cols-3 grid-cols-2 items-center gap-3 text-xs"
        title={error ?? undefined}
      >
        {statItems.map((statItem) => (
          <button
            className={cn(
              "flex min-w-0 flex-col items-center text-center tabular-nums transition-colors disabled:cursor-default disabled:hover:text-current",
              statItem.value > 0 && "cursor-pointer hover:text-primary",
            )}
            disabled={statItem.value === 0 || statItem.unavailable}
            key={statItem.eventType}
            onClick={() => handleStatClick(statItem.eventType, statItem.value)}
            type="button"
          >
            <span className="text-muted-foreground">{statItem.label}</span>
            <span>
              {statItem.unavailable
                ? t("analytics.unknown")
                : formatValue(statItem.value)}
              {statItem.percentage && (
                <span className="ms-0.5 text-muted-foreground">
                  ({statItem.percentage}%)
                </span>
              )}
            </span>
          </button>
        ))}
      </div>

      {stepId && (
        <SequenceStepContactsDialog
          eventType={selectedEventType}
          onOpenChange={setDialogOpen}
          open={dialogOpen}
          sequenceId={sequenceId}
          stepId={stepId}
          total={selectedTotal}
          workspaceId={workspaceId}
        />
      )}
    </>
  )
})
