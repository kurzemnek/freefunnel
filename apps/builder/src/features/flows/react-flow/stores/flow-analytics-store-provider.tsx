"use client"

import { createContext, useContext } from "react"

type FlowAnalyticsContextValue = {
  isAnalytics: boolean
  buttonStats: Record<string, number> // buttonId -> clicks
  totalRecipients: number
}

const FlowAnalyticsContext = createContext<FlowAnalyticsContextValue>({
  isAnalytics: false,
  buttonStats: {},
  totalRecipients: 0,
})

export const FlowAnalyticsStoreProvider = ({
  children,
  buttonStats,
  totalRecipients,
}: {
  children: React.ReactNode
  buttonStats: Record<string, number>
  totalRecipients: number
}) => (
  <FlowAnalyticsContext.Provider
    value={{ isAnalytics: true, buttonStats, totalRecipients }}
  >
    {children}
  </FlowAnalyticsContext.Provider>
)

export const useFlowAnalyticsStore = () => useContext(FlowAnalyticsContext)
