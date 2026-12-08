"use client"

import { Card, CardContent } from "@chatbotx.io/ui/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@chatbotx.io/ui/components/ui/chart"
import { useMemo } from "react"
import { Cell, PieChart as PC, Pie } from "recharts"
import ChartHeader from "./chart-header"
import { COLORS } from "./constants"

export interface DonutChartProps {
  data: Array<{ name: string; value: number; color?: string }>
  helpText?: string
  noDataLabel?: string
  title: string
  valueLabel: string
}

const MAX_SLICES = 5

export function DonutChart({
  title,
  valueLabel,
  data,
  helpText,
  noDataLabel = "Нет данных",
}: DonutChartProps) {
  const normalized = useMemo(() => {
    const positive = data
      .filter((entry) => Number(entry.value) > 0)
      .sort((a, b) => b.value - a.value)

    if (positive.length <= MAX_SLICES + 1) {
      return positive
    }

    const head = positive.slice(0, MAX_SLICES)
    const restSum = positive
      .slice(MAX_SLICES)
      .reduce((sum, item) => sum + item.value, 0)

    return [
      ...head,
      {
        name: `Прочие (${positive.length - MAX_SLICES})`,
        value: restSum,
      },
    ]
  }, [data])

  const total = useMemo(
    () => normalized.reduce((sum, item) => sum + item.value, 0),
    [normalized],
  )

  const isEmpty = normalized.length === 0 || total <= 0

  return (
    <Card className="flex-1">
      <ChartHeader helpText={helpText} title={title} />
      <CardContent>
        {isEmpty ? (
          <div className="flex h-52 items-center justify-center rounded-lg border border-border/60 border-dashed bg-muted/15 px-4 text-center text-muted-foreground text-sm">
            {noDataLabel}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <ChartContainer
              className="mx-auto aspect-auto h-48 w-full max-w-[260px]"
              config={{ value: { label: valueLabel } }}
            >
              <PC>
                <Pie
                  cx="50%"
                  cy="50%"
                  data={normalized}
                  dataKey="value"
                  innerRadius={52}
                  isAnimationActive={false}
                  nameKey="name"
                  outerRadius={82}
                >
                  {normalized.map((entry, index) => (
                    <Cell
                      fill={entry.color || COLORS[index % COLORS.length]}
                      key={entry.name}
                    />
                  ))}
                </Pie>
                <ChartTooltip content={<ChartTooltipContent />} />
              </PC>
            </ChartContainer>

            <ul className="flex flex-col gap-1.5 border-border/60 border-t pt-3 text-xs">
              {normalized.map((entry, index) => {
                const pct =
                  total > 0 ? Math.round((entry.value / total) * 1000) / 10 : 0
                return (
                  <li
                    className="flex min-w-0 items-center justify-between gap-2"
                    key={entry.name}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-2.5 shrink-0 rounded-xs"
                        style={{
                          backgroundColor:
                            entry.color || COLORS[index % COLORS.length],
                        }}
                      />
                      <span className="truncate text-foreground/90">
                        {entry.name}
                      </span>
                    </span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      <strong className="font-medium text-foreground">
                        {entry.value.toLocaleString("ru-RU")}
                      </strong>{" "}
                      ({pct}%)
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
