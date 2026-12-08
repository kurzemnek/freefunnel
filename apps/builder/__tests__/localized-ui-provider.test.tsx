import { DataTable } from "@chatbotx.io/ui/components/data-table/data-table"
import {
  SidebarMobileHandle,
  SidebarProvider,
} from "@chatbotx.io/ui/components/ui/sidebar"
import { useUiLabels } from "@chatbotx.io/ui/components/ui-labels-provider"
import { getCoreRowModel, useReactTable } from "@tanstack/react-table"
import { NextIntlClientProvider } from "next-intl"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, test } from "vitest"
import { z } from "zod"
import { en as englishValidation } from "zod/locales"
import en from "../messages/en.json"
import ru from "../messages/ru.json"
import { LocalizedUiProvider } from "../src/components/localized-ui-provider"
import {
  changePasswordRequest,
  emailPasswordSignUpRequest,
  forgotPasswordRequest,
  resetPasswordRequest,
} from "../src/features/auth/schema/action"

const columns = [{ accessorKey: "name", header: "Name" }]
const data: { name: string }[] = []

function CallbackLabels() {
  const labels = useUiLabels().table
  return (
    <button aria-label={labels?.clearFilter?.("Status")} type="button">
      {labels?.selectedCount?.(3)}
    </button>
  )
}

function Harness({ override }: { override?: string }) {
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
  })
  return (
    <>
      <DataTable
        labels={override ? { noResults: override } : undefined}
        table={table}
      />
      <SidebarProvider>
        <SidebarMobileHandle />
      </SidebarProvider>
      <CallbackLabels />
    </>
  )
}

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  z.config({ ...englishValidation(), customError: undefined })
})

function render(locale: "en" | "ru", override?: string) {
  act(() => {
    root.render(
      <NextIntlClientProvider
        locale={locale}
        messages={locale === "ru" ? ru : en}
        timeZone="UTC"
      >
        <LocalizedUiProvider>
          <Harness override={override} />
        </LocalizedUiProvider>
      </NextIntlClientProvider>,
    )
  })
}

test("updates shared table, sidebar and callback labels when the locale changes", () => {
  render("ru")
  expect(container.textContent).toContain(ru.messages.noResults)
  expect(container.textContent).toContain(ru.analytics.pagination.rowsPerPage)
  expect(container.textContent).toContain("Страница 1 из 1")
  expect(container.textContent).toContain(ru.ui.toggleSidebar)
  expect(
    container.querySelector('[aria-label="Очистить фильтр: Status"]'),
  ).not.toBeNull()

  render("en")
  expect(container.textContent).toContain(en.messages.noResults)
  expect(container.textContent).toContain(en.analytics.pagination.rowsPerPage)
  expect(container.textContent).toContain("Page 1 of 1")
  expect(container.textContent).toContain(en.ui.toggleSidebar)
  expect(
    container.querySelector('[aria-label="Clear filter: Status"]'),
  ).not.toBeNull()
  expect(container.textContent).not.toContain(ru.ui.toggleSidebar)
})

test("keeps a per-table empty message override while inheriting translated pagination", () => {
  render("ru", "Импорт ещё не запускали")
  expect(container.querySelector("tbody")?.textContent).toBe(
    "Импорт ещё не запускали",
  )
  expect(container.textContent).toContain(ru.analytics.pagination.rowsPerPage)
  expect(
    Array.from(container.querySelectorAll("button")).some(
      (button) =>
        button.getAttribute("aria-label") === ru.analytics.pagination.firstPage,
    ),
  ).toBe(true)
})

test.each([
  "ru",
  "en",
] as const)("localizes native and custom auth validation for %s", (locale) => {
  render(locale)
  const messages = locale === "ru" ? ru : en
  const mismatchInputs = [
    emailPasswordSignUpRequest.safeParse({
      name: "Test",
      email: "test@example.test",
      password: "password1",
      passwordConfirmation: "password2",
    }),
    resetPasswordRequest.safeParse({
      token: "test",
      newPassword: "password1",
      passwordConfirmation: "password2",
    }),
  ]
  for (const result of mismatchInputs) {
    expect(result.error?.issues[0]?.message).toBe(messages.ui.passwordMismatch)
  }
  const unchanged = changePasswordRequest.safeParse({
    currentPassword: "password1",
    newPassword: "password1",
    passwordConfirmation: "password1",
  })
  expect(unchanged.error?.issues[0]?.message).toBe(
    messages.ui.passwordUnchanged,
  )
  const invalidEmail = forgotPasswordRequest.safeParse({ email: "invalid" })
  expect(invalidEmail.success).toBe(false)
  if (locale === "ru") {
    expect(invalidEmail.error?.issues[0]?.message).not.toContain("Invalid")
  } else {
    expect(invalidEmail.error?.issues[0]?.message).toContain("Invalid")
  }
  const unrelatedCustomError = z
    .string()
    .refine(() => false)
    .safeParse("test")
  expect(unrelatedCustomError.error?.issues[0]?.message).toBeTruthy()
})
