"use client"

import {
  type UiLabels,
  UiLabelsProvider,
} from "@chatbotx.io/ui/components/ui-labels-provider"
import { useLocale, useTranslations } from "next-intl"
import { type ReactNode, useEffect, useMemo } from "react"
import { z } from "zod"
import { getZodLocaleConfig } from "@/i18n/zod"

export function LocalizedUiProvider({ children }: { children: ReactNode }) {
  const t = useTranslations()
  const locale = useLocale()

  // The effect changes browser-side validation only. Server requests retain
  // their own validation configuration and cannot change another user's locale.
  useEffect(() => {
    z.config({
      ...getZodLocaleConfig(locale),
      customError: (issue) => {
        if (issue.code !== "custom") {
          return
        }
        switch (issue.params?.validation) {
          case "passwordMismatch":
            return t("ui.passwordMismatch")
          case "passwordUnchanged":
            return t("ui.passwordUnchanged")
          default:
            return
        }
      },
    })
  }, [locale, t])
  const labels = useMemo<UiLabels>(
    () => ({
      close: t("ui.close"),
      sidebar: {
        title: t("ui.sidebarTitle"),
        description: t("ui.sidebarDescription"),
        toggle: t("ui.toggleSidebar"),
      },
      numberInput: {
        increase: t("ui.increaseValue"),
        decrease: t("ui.decreaseValue"),
      },
      table: {
        noResults: t("messages.noResults"),
        selectedRows: (selected, total) =>
          t("analytics.pagination.selectedRows", { selected, total }),
        rowsPerPage: t("analytics.pagination.rowsPerPage"),
        pageOf: (page, pageCount) =>
          t("analytics.pagination.pageOf", { page, pageCount }),
        firstPage: t("analytics.pagination.firstPage"),
        previousPage: t("analytics.pagination.previousPage"),
        nextPage: t("analytics.pagination.nextPage"),
        lastPage: t("analytics.pagination.lastPage"),
        sortAscending: t("ui.sortAscending"),
        sortDescending: t("ui.sortDescending"),
        hideColumn: t("ui.hideColumn"),
        view: t("actions.view"),
        columns: t("ui.columns"),
        searchColumns: t("ui.searchColumns"),
        noColumns: t("ui.noColumns"),
        resetFilters: t("ui.resetFilters"),
        reset: t("actions.reset"),
        selectedCount: (count) => t("ui.selectedCount", { count }),
        clearFilter: (filter) => t("ui.clearFilter", { filter }),
      },
    }),
    [t],
  )

  return <UiLabelsProvider labels={labels}>{children}</UiLabelsProvider>
}
