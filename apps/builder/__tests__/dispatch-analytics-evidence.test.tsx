import { NextIntlClientProvider } from "next-intl"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { normalizeDispatchStats } from "../../../packages/analytics/src/lib/dispatch-measurement"
import ru from "../messages/ru.json"

const state = vi.hoisted(() => ({
  stats: {} as Record<string, unknown>,
  loading: false,
  fetch: vi.fn(),
  dialog: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useParams: () => ({ workspaceId: "w1" }) }))
vi.mock("@/features/broadcasts/provider/broadcast-stats-store-context", () => ({
  useBroadcastStatsStore: (select: (s: unknown) => unknown) =>
    select({ stats: state.stats, isLoading: state.loading }),
}))
vi.mock("@/lib/orpc/orpc", () => ({
  client: { sequencesAPI: { privateGetSequenceStepStatsAPI: state.fetch } },
}))
vi.mock("@/features/broadcasts/components/broadcast-contacts-dialog", () => ({
  BroadcastContactsDialog: () => null,
}))
vi.mock(
  "@/features/sequences/components/sequence-step-contacts-dialog",
  () => ({
    SequenceStepContactsDialog: (props: unknown) => {
      state.dialog(props)
      return null
    },
  }),
)
const { BroadcastStatsCell } = await import(
  "@/features/broadcasts/components/broadcast-stats-cell"
)
const { SequenceStepStats } = await import(
  "@/features/sequences/components/sequence-step-stats"
)
let container: HTMLDivElement
let root: Root
const stats = (channel = "telegram") =>
  normalizeDispatchStats(
    [
      {
        channel,
        recipients: 3,
        accepted: 2,
        failed: 1,
        seen: 2,
        clicked: 1,
        earliestEventAt: null,
      },
    ],
    "dispatch",
    new Date("2026-10-18T20:00:00.000Z"),
  )
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
  state.loading = false
  state.stats = { b1: stats() }
  state.fetch.mockResolvedValue(stats())
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})
const show = async (element: React.ReactElement) => {
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="ru" messages={ru} timeZone="UTC">
        {element}
      </NextIntlClientProvider>,
    )
    await Promise.resolve()
  })
}

test("broadcast receipt cells show unknown and cannot open unsupported receipt lists", async () => {
  await show(
    <>
      <BroadcastStatsCell broadcastId="b1" field="message:sent" />
      <BroadcastStatsCell broadcastId="b1" field="message:delivered" />
      <BroadcastStatsCell broadcastId="b1" field="message:seen" />
      <BroadcastStatsCell broadcastId="b1" field="message:failed" />
    </>,
  )
  expect(container.textContent).toContain("Принято API")
  expect(container.textContent?.match(/Неизвестно/g)).toHaveLength(2)
  expect(container.querySelectorAll("button")).toHaveLength(2)
  expect(container.textContent).not.toContain("100.0%")
  expect(container.textContent).not.toContain("50.0%")
})
test("sequence hides fake delivery/read and uses accepted dispatches for click rate", async () => {
  await show(<SequenceStepStats sequenceId="s1" stepId="step1" />)
  expect(container.textContent?.match(/Неизвестно/g)).toHaveLength(2)
  expect(container.textContent).toContain("Принято API")
  expect(container.textContent).toContain("50.0%")
  expect(container.textContent).not.toContain("100.0%")
  const buttons = Array.from(container.querySelectorAll("button"))
  expect(buttons.filter((b) => b.disabled)).toHaveLength(2)
  const clicked = buttons.find((b) =>
    b.textContent?.includes(ru.sequences.stats.clicked),
  )
  expect(clicked).toBeTruthy()
  act(() => clicked?.click())
  expect(state.dialog).toHaveBeenLastCalledWith(
    expect.objectContaining({
      eventType: "flow:clicked",
      open: true,
      total: 1,
    }),
  )
})
test("non-Telegram retains numeric receipt cells and receipt drill-down", async () => {
  state.fetch.mockResolvedValue(stats("messenger"))
  await show(<SequenceStepStats sequenceId="s1" stepId="step1" />)
  expect(container.textContent).not.toContain("Неизвестно")
  const button = Array.from(container.querySelectorAll("button")).find((b) =>
    b.textContent?.includes(ru.sequences.stats.delivered),
  )
  act(() => button?.click())
  expect(state.dialog).toHaveBeenLastCalledWith(
    expect.objectContaining({
      eventType: "message:delivered",
      open: true,
      total: 2,
    }),
  )
})
