import type {
  MessageDeliveredPayload,
  MessageFailedPayload,
  MessageSentPayload,
} from "@chatbotx.io/flow-config"
import { beforeEach, describe, expect, test, vi } from "vitest"

const { repository } = vi.hoisted(() => ({
  repository: {
    findAnalyticsSessionsByFlowIds: vi.fn(),
    insertNodeStats: vi.fn(),
    getFlowStats: vi.fn(),
  },
}))
vi.mock("../src/repositories", () => ({ flowStatsRepository: repository }))
vi.mock("@chatbotx.io/database/partials", () => ({
  channelTypes: { enum: { whatsapp: "whatsapp", telegram: "telegram" } },
}))
const { FlowAnalyticsService } = await import(
  "../src/services/flow-analytics.service"
)
const service = new FlowAnalyticsService()
const sent = (channel = "telegram", flowId = "f1") =>
  ({
    context: {
      workspaceId: "w1",
      contactId: "c1",
      contactInboxId: "ci1",
      channel,
    },
    action: { flowId },
    nodeId: "n1",
    occurredAt: "2026-10-18T18:00:00.000Z",
  }) as unknown as MessageSentPayload

beforeEach(() => {
  vi.resetAllMocks()
  repository.findAnalyticsSessionsByFlowIds.mockResolvedValue([
    { flowId: "f1", id: "s1" },
  ])
})

describe("FlowAnalyticsService channel evidence", () => {
  test("records Telegram acceptance separately from delivery in a mixed batch", async () => {
    await service.onMessageSent([sent(), sent("messenger"), sent("whatsapp")])
    expect(repository.insertNodeStats).toHaveBeenCalledWith([
      expect.objectContaining({
        workspaceId: "w1",
        analyticsId: "s1",
        nodeId: "n1",
        contactInboxId: "ci1",
        eventType: "message:sent",
        occurredAt: new Date("2026-10-18T18:00:00.000Z"),
      }),
      expect.objectContaining({ eventType: "message:delivered" }),
    ])
  })

  test("ignores a Telegram delivered payload while preserving supported receipts", async () => {
    await service.onMessageDelivered([
      sent(),
      sent("whatsapp"),
    ] as unknown as MessageDeliveredPayload[])
    expect(repository.insertNodeStats).toHaveBeenCalledWith([
      expect.objectContaining({ eventType: "message:delivered" }),
    ])
    expect(repository.insertNodeStats.mock.calls[0][0]).toHaveLength(1)
  })

  test("does not create acceptance without an active session or a flow node", async () => {
    repository.findAnalyticsSessionsByFlowIds.mockResolvedValueOnce([])
    await service.onMessageSent([sent()])
    await service.onMessageSent([{ ...sent(), nodeId: undefined }])
    expect(repository.insertNodeStats).not.toHaveBeenCalled()
  })

  test("excludes an unrelated flow when a mixed batch has one active session", async () => {
    await service.onMessageSent([sent(), sent("telegram", "f2")])
    expect(repository.insertNodeStats.mock.calls[0][0]).toHaveLength(1)
    expect(repository.insertNodeStats.mock.calls[0][0][0].flowId).toBe("f1")
  })

  test("records Telegram send errors as failures, never as acceptance", async () => {
    await service.onMessageFailed([
      { ...sent(), errorData: "Forbidden" },
    ] as unknown as MessageFailedPayload[])
    expect(repository.insertNodeStats).toHaveBeenCalledWith([
      expect.objectContaining({
        eventType: "message:failed",
        errorContent: "Forbidden",
      }),
    ])
  })

  test("normalizes the same persisted counts for every API caller", async () => {
    repository.getFlowStats.mockResolvedValueOnce({
      n1: {
        node: {
          "message:sent": 1,
          "message:delivered": 1,
          "message:seen": 0,
          "message:failed": 0,
          "flow:clicked": { clicked: 0, totalUsers: 1 },
        },
        buttons: {},
        telegramCounts: {
          configured: false,
          sent: 0,
          legacyDelivered: 1,
          failed: 0,
          otherChannelEvents: 0,
        },
        session: { id: "s1", startedAt: null },
      },
    })
    const result = await service.getFlowStats({
      workspaceId: "w1",
      flowId: "f1",
    })
    expect(repository.getFlowStats).toHaveBeenCalledWith({
      workspaceId: "w1",
      flowId: "f1",
    })
    expect(result.n1.node["message:delivered"]).toBe(0)
    expect(result.n1.measurement).toMatchObject({
      source: "telegram_bot_api",
      legacyTelegramAccepted: 1,
    })
  })
})
