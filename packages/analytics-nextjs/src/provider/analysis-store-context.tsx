"use client"

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
} from "react"
import { useStore } from "zustand"
import type {
  AnalysisDashboardType,
  AnalysisState,
  AnalysisStore,
} from "./analysis-store"
import { createAnalysisStore } from "./analysis-store"
import { useAnalyticsApi } from "./analytics-api-context"

export type AnalysisStoreApi = ReturnType<typeof createAnalysisStore>

export const AnalysisStoreContext = createContext<AnalysisStoreApi | undefined>(
  undefined,
)

export type AnalysisStoreProviderProps = {
  type?: AnalysisDashboardType
  defaultSearchParams: AnalysisState["defaultSearchParams"]
  children: ReactNode
  autoInitialize?: boolean
}

function serializeSearchParams(
  params: AnalysisState["defaultSearchParams"],
): string {
  return JSON.stringify(
    Object.keys(params)
      .sort()
      .reduce<Record<string, string | undefined>>((acc, key) => {
        if (params[key] !== undefined && params[key] !== "") {
          acc[key] = params[key]
        }
        return acc
      }, {}),
  )
}

export const AnalysisStoreProvider = ({
  children,
  autoInitialize = true,
  type = "dashboard",
  defaultSearchParams,
}: AnalysisStoreProviderProps) => {
  const api = useAnalyticsApi()
  const storeRef = useRef<AnalysisStoreApi>(null)
  const serializedParams = serializeSearchParams(defaultSearchParams)
  const prevParamsRef = useRef<string>(serializedParams)

  if (!storeRef.current) {
    storeRef.current = createAnalysisStore({ type, defaultSearchParams, api })
  }

  useEffect(() => {
    if (storeRef.current && autoInitialize) {
      storeRef.current.getState().initialize()
    }
  }, [autoInitialize])

  useEffect(() => {
    if (prevParamsRef.current === serializedParams) {
      return
    }
    prevParamsRef.current = serializedParams
    if (storeRef.current && autoInitialize) {
      storeRef.current.getState().setSearchParams(defaultSearchParams)
    }
  }, [autoInitialize, defaultSearchParams, serializedParams])

  return (
    <AnalysisStoreContext.Provider value={storeRef.current}>
      {children}
    </AnalysisStoreContext.Provider>
  )
}

export const useAnalysisStore = <T,>(
  selector: (store: AnalysisStore) => T,
): T => {
  const analysisStoreContext = useContext(AnalysisStoreContext)

  if (!analysisStoreContext) {
    throw new Error(
      "useAnalysisStore must be used within AnalysisStoreProvider",
    )
  }

  return useStore(analysisStoreContext, selector)
}
