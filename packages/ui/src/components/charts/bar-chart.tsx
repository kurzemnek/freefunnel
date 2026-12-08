"use client"

import { Card, CardContent } from "@chatbotx.io/ui/components/ui/card"
import {
  ChartContainer,
  ChartLegend,
  ChartTooltip,
  ChartTooltipContent,
} from "@chatbotx.io/ui/components/ui/chart"
import { Bar, BarChart as BC, CartesianGrid, XAxis, YAxis } from "recharts"
import ChartHeader from "./chart-header"
import { COLORS } from "./constants"

type BarValue = {
  label: string
  value: number
}

type DataItem = {
  name: string
  value: BarValue[]
}

type BarChartProps = {
  title: string
  data: DataItem[]
  helpText?: string
  noDataLabel?: string
  stacked?: boolean
}

export default function BarChart({
  title,
  data,
  helpText,
  noDataLabel = "Нет данных за выбранный период",
  stacked = false,
}: BarChartProps) {
  const barLabels = Array.from(
    new Set(data.flatMap((item) => item.value.map((v) => v.label))),
  )
  const keyByLabel = new Map(barLabels.map((label, idx) => [label, `s_${idx}`]))

  const chartData = data.map((item) => {
    const obj: Record<string, number | string> = { name: item.name }
    for (const v of item.value) {
      const safeKey = keyByLabel.get(v.label)
      if (safeKey) {
        obj[safeKey] = v.value
      }
    }
    return obj
  })
  const hasPositive = data.some((item) =>
    item.value.some((v) => Number(v.value) > 0),
  )
  const isEmpty = data.length === 0 || barLabels.length === 0 || !hasPositive

  return (
    <Card className="flex-1">
      <ChartHeader helpText={helpText} title={title} />

      <CardContent>
        {isEmpty ? (
          <div className="flex h-52 items-center justify-center rounded-lg border border-border/60 border-dashed bg-muted/15 px-4 text-center text-muted-foreground text-sm">
            {noDataLabel}
          </div>
        ) : (
          <ChartContainer
            config={Object.fromEntries(
              barLabels.map((label, idx) => [`s_${idx}`, { label }]),
            )}
          >
            <BC data={chartData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis allowDecimals={false} width="auto" />
              {barLabels.map((label, index) => (
                <Bar
                  dataKey={`s_${index}`}
                  fill={COLORS[index % COLORS.length]}
                  isAnimationActive={false}
                  key={label}
                  name={label}
                  stackId={stacked ? "stack" : undefined}
                />
              ))}
              <ChartTooltip content={<ChartTooltipContent />} />
              {barLabels.length > 1 && <ChartLegend />}
            </BC>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
