"use client"

import { createContext, type ReactNode, useContext } from "react"
import type { DataTablePaginationLabels } from "./data-table/data-table-pagination"

export type UiLabels = {
  close?: string
  sidebar?: { title?: string; description?: string; toggle?: string }
  numberInput?: { increase?: string; decrease?: string }
  table?: DataTablePaginationLabels & {
    noResults?: string
    sortAscending?: string
    sortDescending?: string
    hideColumn?: string
    view?: string
    columns?: string
    searchColumns?: string
    noColumns?: string
    resetFilters?: string
    reset?: string
    selectedCount?: (count: number) => string
    clearFilter?: (filter: string) => string
  }
}

const UiLabelsContext = createContext<UiLabels>({})

export function UiLabelsProvider({
  labels,
  children,
}: {
  labels: UiLabels
  children: ReactNode
}) {
  return (
    <UiLabelsContext.Provider value={labels}>
      {children}
    </UiLabelsContext.Provider>
  )
}

export const useUiLabels = () => useContext(UiLabelsContext)
