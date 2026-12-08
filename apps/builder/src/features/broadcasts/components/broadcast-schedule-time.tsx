"use client"

import { useFormatter } from "next-intl"

export function BroadcastScheduleTime({ value }: { value: Date | string }) {
  const formatter = useFormatter()
  const date = new Date(value)
  return (
    <time dateTime={date.toISOString()}>
      {formatter.dateTime(date, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })}
    </time>
  )
}
