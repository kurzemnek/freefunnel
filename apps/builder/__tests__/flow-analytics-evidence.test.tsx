import type { NodeResponse } from "@chatbotx.io/analytics/schemas"
import { NextIntlClientProvider } from "next-intl"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test, vi } from "vitest"
import ru from "../messages/ru.json"

vi.mock("@/components/base-handle", () => ({ BaseHandle: () => null }))
vi.mock("@/features/flows/react-flow/steps", () => ({
  DynamicStepViewer: () => null,
}))
vi.mock("@/features/flows/react-flow/nodes/node-config", () => ({
  allNodesConfig: { sendMessage: () => ({}) },
}))
const { NodeAnalyticsViewer } = await import(
  "@/features/flows/react-flow/nodes/analytics-viewer"
)

const measurement: NonNullable<NodeResponse["measurement"]> = {
  source: "telegram_bot_api",
  delivery: "unknown",
  read: "unknown",
  telegramAccepted: 4,
  legacyTelegramAccepted: 2,
  telegramFailed: 0,
  sessionId: "s1",
  sessionStartedAt: null,
  asOf: "2026-10-18T19:00:00.000Z",
}

const analytics: NodeResponse = {
  node: {
    "message:sent": 4,
    "message:delivered": 0,
    "message:seen": 0,
    "message:failed": 0,
    "flow:clicked": { clicked: 1, totalUsers: 2 },
  },
  buttons: { b1: { buttonId: "b1", clicks: 1 } },
  measurement,
}
const show = (stats: NodeResponse | null, channel = "telegram") =>
  render(
    <NextIntlClientProvider locale="ru" messages={ru}>
      <NodeAnalyticsViewer
        data={
          {
            name: "QA",
            details: {
              beforeStep: { channel, stepType: "chooseChannel" },
              steps: [],
              quickReplies: [{ id: "b1", label: "Дальше", buttonType: null }],
            },
            analytics: stats,
          } as never
        }
        id="n1"
        type="sendMessage"
      />
    </NextIntlClientProvider>,
  )

let container: HTMLDivElement
const render = (element: React.ReactElement) => {
  container = document.createElement("div")
  container.innerHTML = renderToStaticMarkup(element)
}
const labels = (text: string) =>
  Array.from(container.querySelectorAll("span")).filter(
    (el) => el.textContent === text,
  )

test("shows acceptance, unknown receipts, and recipient-based node and button click rates", () => {
  show(analytics)
  expect(labels("Принято API")[0]?.parentElement?.textContent).toBe(
    "4Принято API",
  )
  expect(labels("Неизвестно")).toHaveLength(2)
  expect(labels("50%")).toHaveLength(2)
  expect(labels("0%")).toHaveLength(0)
})

test("does not manufacture receipts for a configured node before analytics loads", () => {
  show(null)
  expect(labels("Неизвестно")).toHaveLength(2)
})

test("retains the legacy non-Telegram delivery/read presentation", () => {
  show(
    {
      ...analytics,
      measurement: undefined,
      node: { ...analytics.node, "message:delivered": 4, "message:seen": 2 },
    },
    "messenger",
  )
  expect(labels("Неизвестно")).toHaveLength(0)
  expect(labels("100%")).toHaveLength(1)
  expect(labels("50%")).toHaveLength(3)
})

test("does not present a mixed-channel total as Telegram-only acceptance", () => {
  show(
    {
      ...analytics,
      measurement: {
        ...measurement,
        delivery: "partial",
        read: "partial",
      },
    },
    "messenger",
  )
  expect(labels("Принято API")).toHaveLength(0)
  expect(labels("Неизвестно")).toHaveLength(2)
})
