import { describe, expect, test } from "vitest"
import { normalizeFlowMeasurements } from "../src/lib/flow-measurement"
import {
  flowNodeStatsResponse,
  type RawFlowNodeStatsResponse,
} from "../src/schemas/flow-stats"

const asOf = new Date("2026-10-18T19:00:00.000Z")
const fixture = (
  overrides: Partial<RawFlowNodeStatsResponse[string]["telegramCounts"]> = {},
): RawFlowNodeStatsResponse => ({
  n1: {
    node: {
      "message:sent": 8,
      "message:delivered": 5,
      "message:seen": 0,
      "message:failed": 1,
      "flow:clicked": { clicked: 1, totalUsers: 2 },
    },
    buttons: { b1: { buttonId: "b1", clicks: 1 } },
    telegramCounts: {
      configured: true,
      sent: 2,
      legacyDelivered: 5,
      failed: 1,
      otherChannelEvents: 0,
      ...overrides,
    },
    session: { id: "s1", startedAt: "2026-10-18T17:00:00.000Z" },
  },
})

describe("Telegram flow measurement contract", () => {
  test("keeps historical acceptance without claiming a delivery, read, or failed acceptance", () => {
    const raw = fixture()
    const before = structuredClone(raw)
    const result = normalizeFlowMeasurements(raw, asOf)
    expect(result.n1.node).toEqual({
      "message:sent": 7,
      "message:delivered": 0,
      "message:seen": 0,
      "message:failed": 1,
      "flow:clicked": { clicked: 1, totalUsers: 2 },
    })
    expect(result.n1.measurement).toEqual({
      source: "telegram_bot_api",
      delivery: "unknown",
      read: "unknown",
      telegramAccepted: 7,
      legacyTelegramAccepted: 5,
      telegramFailed: 1,
      sessionId: "s1",
      sessionStartedAt: "2026-10-18T17:00:00.000Z",
      asOf: asOf.toISOString(),
    })
    expect(result.n1.buttons.b1.clicks).toBe(1)
    expect(result.n1).not.toHaveProperty("telegramCounts")
    expect(result.n1).not.toHaveProperty("session")
    expect(flowNodeStatsResponse.parse(result)).toEqual(result)
    expect(raw).toEqual(before)
  })

  test("retains receipts from other channels but marks mixed results as partial", () => {
    const raw = fixture({ legacyDelivered: 2, otherChannelEvents: 4 })
    raw.n1.node["message:seen"] = 2
    const result = normalizeFlowMeasurements(raw, asOf).n1
    expect(result.node["message:delivered"]).toBe(3)
    expect(result.node["message:seen"]).toBe(2)
    expect(result.measurement).toMatchObject({
      delivery: "partial",
      read: "partial",
      telegramAccepted: 4,
    })
  })

  test("recognizes persisted Telegram history after the graph changes channel", () => {
    const result = normalizeFlowMeasurements(
      fixture({ configured: false }),
      asOf,
    )
    expect(result.n1.measurement?.delivery).toBe("unknown")
  })

  test("does not give non-Telegram nodes a Telegram source or change legacy totals", () => {
    const raw = fixture({
      configured: false,
      sent: 0,
      legacyDelivered: 0,
      failed: 0,
      otherChannelEvents: 9,
    })
    const result = normalizeFlowMeasurements(raw, asOf)
    expect(result.n1).toEqual({ node: raw.n1.node, buttons: raw.n1.buttons })
  })

  test("distinguishes a configured but unrun Telegram node from zero-percent receipts", () => {
    const raw = fixture({ sent: 0, legacyDelivered: 0, failed: 0 })
    raw.n1.node["message:sent"] = 0
    raw.n1.node["message:delivered"] = 0
    raw.n1.session.startedAt = null
    expect(normalizeFlowMeasurements(raw, asOf).n1.measurement).toMatchObject({
      delivery: "unknown",
      telegramAccepted: 0,
      sessionStartedAt: null,
    })
    expect(normalizeFlowMeasurements({})).toEqual({})
  })
})
