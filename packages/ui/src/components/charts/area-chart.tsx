"use client"

import { Card, CardContent } from "@chatbotx.io/ui/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@chatbotx.io/ui/components/ui/chart"
import { AreaChart as AC, Area, XAxis, YAxis } from "recharts"
import ChartHeader from "./chart-header"

type AreaChartProps = {
  title: string
  valueLabel: string
  data: Array<{ label: string; value: number }>
  helpText?: string
  noDataLabel?: string
}

export default function AreaChart({
  title,
  valueLabel,
  data,
  helpText,
  noDataLabel = "Нет данных за выбранный период",
}: AreaChartProps) {
  const isEmpty = data.length === 0

  return (
    <Card>
      <ChartHeader helpText={helpText} title={title} />

      <CardContent>
        {isEmpty ? (
          <div className="flex h-52 items-center justify-center rounded-lg border border-border/60 border-dashed bg-muted/15 px-4 text-center text-muted-foreground text-sm">
            {noDataLabel}
          </div>
        ) : (
          <ChartContainer
            config={{
              value: { label: valueLabel },
            }}
          >
            <AC data={data}>
              <XAxis dataKey="label" />
              <YAxis allowDecimals={false} width="auto" />
              <Area
                dataKey="value"
                fill="var(--color-chart-1)"
                fillOpacity={0.2}
                stroke="var(--color-chart-1)"
                type="monotone"
              />
              <ChartTooltip content={<ChartTooltipContent />} />
            </AC>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
