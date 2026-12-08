import { expect, test } from "vitest"
import { normalizeDispatchStats } from "../src/lib/dispatch-measurement"
import {
  type DispatchStatsRow,
  dispatchStatsResponse,
} from "../src/schemas/dispatch-measurement"

const asOf = new Date("2026-10-18T20:00:00.000Z")
const row = (overrides: Partial<DispatchStatsRow> = {}): DispatchStatsRow => ({
  channel: "telegram",
  recipients: "3",
  accepted: "2",
  failed: "1",
  seen: "2",
  clicked: "1",
  earliestEventAt: "2026-10-18T18:00:00.000Z",
  ...overrides,
})

test("reports retained Telegram accepted rows, separates failures and hides legacy inferred receipts", () => {
  const raw = [row()]
  const before = structuredClone(raw)
  const stats = normalizeDispatchStats(raw, "recipient", asOf)
  expect(stats).toEqual({
    "message:sent": 2,
    "message:delivered": 0,
    "message:seen": 0,
    "message:failed": 1,
    "flow:clicked": 1,
    measurement: {
      source: "telegram_bot_api",
      storage: "legacy_delivered_at",
      unit: "recipient",
      delivery: "unknown",
      read: "unknown",
      telegramAccepted: 2,
      telegramFailed: 1,
      period: {
        kind: "retained_row_snapshot",
        earliestEventAt: "2026-10-18T18:00:00.000Z",
        asOf: asOf.toISOString(),
      },
    },
  })
  expect(dispatchStatsResponse.parse(stats)).toEqual(stats)
  expect(raw).toEqual(before)
})
test("keeps supported channel values while marking mixed receipt coverage partial", () => {
  const stats = normalizeDispatchStats(
    [
      row(),
      row({
        channel: "messenger",
        accepted: 4,
        failed: 2,
        seen: 3,
        earliestEventAt: "2026-10-17T18:00:00.000Z",
      }),
      row({
        channel: "whatsapp",
        accepted: 1,
        failed: 0,
        seen: 0,
        earliestEventAt: new Date("2026-10-19T00:00:00.000Z"),
      }),
    ],
    "dispatch",
    asOf,
  )
  expect(stats["message:sent"]).toBe(9)
  expect(stats["message:delivered"]).toBe(5)
  expect(stats["message:seen"]).toBe(3)
  expect(stats.measurement).toMatchObject({
    unit: "dispatch",
    delivery: "partial",
    read: "partial",
    period: { earliestEventAt: "2026-10-17T18:00:00.000Z" },
  })
})
test("does not infer acceptance from a pending recipient row or completed dispatch alone", () => {
  const stats = normalizeDispatchStats(
    [
      row({
        accepted: 0,
        failed: 0,
        seen: 0,
        clicked: 0,
        earliestEventAt: null,
      }),
    ],
    "dispatch",
    asOf,
  )
  expect(stats["message:sent"]).toBe(0)
  expect(stats.measurement).toMatchObject({
    telegramAccepted: 0,
    delivery: "unknown",
    period: { earliestEventAt: null },
  })
})
test("preserves legacy semantics for non-Telegram and unknown-channel rows", () => {
  const stats = normalizeDispatchStats(
    [row({ channel: null }), row({ channel: "messenger" })],
    "recipient",
    asOf,
  )
  expect(stats).toEqual({
    "message:sent": 6,
    "message:delivered": 4,
    "message:seen": 4,
    "message:failed": 2,
    "flow:clicked": 2,
  })
})
test("empty history has no source claim, and a configured empty Telegram broadcast still has unknown receipts", () => {
  expect(normalizeDispatchStats([], "recipient")).toEqual({
    "message:sent": 0,
    "message:delivered": 0,
    "message:seen": 0,
    "message:failed": 0,
    "flow:clicked": 0,
  })
  expect(
    normalizeDispatchStats(
      [
        row({
          recipients: 0,
          accepted: 0,
          failed: 0,
          clicked: 0,
          seen: 0,
          earliestEventAt: null,
        }),
      ],
      "recipient",
      asOf,
    ).measurement?.delivery,
  ).toBe("unknown")
})
