"use client"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@chatbotx.io/ui/components/ui/tooltip"
import Link from "next/link"

type AppTabProps = {
  tabs: {
    label: string
    href: string
    isActive: boolean
    disabled?: boolean
    disabledPresentation?: "muted" | "normal"
    disabledTooltip?: string
  }[]
}

function getTabClassName(tab: AppTabProps["tabs"][number]) {
  // `shrink-0` + `whitespace-nowrap` keep each tab at its natural width so
  // the strip overflows (and scrolls) instead of squeezing labels.
  const base =
    "shrink-0 whitespace-nowrap border-b-2 py-2.5 text-sm transition-colors duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]"
  if (tab.disabled) {
    const disabledPresentation =
      tab.disabledPresentation === "normal"
        ? "text-muted-foreground"
        : "text-muted-foreground/60"
    return `${base} cursor-not-allowed border-transparent font-medium ${disabledPresentation}`
  }
  if (tab.isActive) {
    return `${base} border-neutral-700 font-semibold text-foreground dark:border-white`
  }
  return `${base} border-transparent font-medium text-muted-foreground hover:border-border hover:text-foreground`
}

export function AppTab({ tabs }: AppTabProps) {
  return (
    <div className="min-w-0 max-w-full rounded-xl border border-border/75 bg-card">
      {/*
        Several surfaces render 5-6 tabs, which cannot fit a phone. Scrolling
        the strip keeps every tab reachable without pushing the page itself
        into horizontal overflow.
      */}
      <nav className="scrollbar-hide -mb-px flex flex-nowrap items-center gap-4 overflow-x-auto px-4 md:gap-8 md:px-8">
        {tabs.map((tab) =>
          tab.disabled ? (
            <Tooltip key={tab.href}>
              <TooltipTrigger
                render={
                  <span
                    aria-disabled="true"
                    className={getTabClassName(tab)}
                    title={tab.disabledTooltip}
                  >
                    {tab.label}
                  </span>
                }
              />
              {tab.disabledTooltip ? (
                <TooltipContent>{tab.disabledTooltip}</TooltipContent>
              ) : null}
            </Tooltip>
          ) : (
            <Link
              className={getTabClassName(tab)}
              href={tab.href}
              key={tab.href}
            >
              {tab.label}
            </Link>
          ),
        )}
      </nav>
    </div>
  )
}
