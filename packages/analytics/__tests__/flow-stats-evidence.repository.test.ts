import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  flow: vi.fn(),
  select: vi.fn(),
  rows: [] as unknown[][],
  conditions: [] as unknown[],
  projections: [] as unknown[],
}))
vi.mock("@chatbotx.io/database/client", () => {
  const sql = Object.assign(
    (parts: TemplateStringsArray, ...values: unknown[]) => ({
      parts: [...parts],
      values,
    }),
    { join: (values: unknown[]) => ({ values }) },
  )
  return {
    db: {
      query: {
        flowAnalyticsSessionModel: { findFirst: mocks.session },
        flowModel: { findFirst: mocks.flow },
      },
      select: mocks.select,
    },
    and: (...values: unknown[]) => ({ and: values }),
    eq: (left: unknown, right: unknown) => ({ eq: [left, right] }),
    inArray: (left: unknown, right: unknown) => ({ inArray: [left, right] }),
    count: () => "COUNT(*)",
    sql,
  }
})
vi.mock("@chatbotx.io/database/schema", () => {
  const table = (prefix: string) =>
    Object.fromEntries(
      [
        "id",
        "workspaceId",
        "flowId",
        "analyticsId",
        "nodeId",
        "contactId",
        "contactInboxId",
        "eventType",
        "occurredAt",
        "buttonId",
        "errorContent",
        "channel",
        "contactLastReadAt",
      ].map((key) => [key, `${prefix}.${key}`]),
    )
  return {
    contactInboxModel: table("ci"),
    conversationModel: table("c"),
    flowNodeStatModel: table("stat"),
    flowAnalyticsSessionModel: table("session"),
  }
})
const { FlowStatsRepository } = await import(
  "../src/repositories/postgres/flow-stats.repository"
)
const repo = new FlowStatsRepository()
const input = { workspaceId: "w1", flowId: "f1" }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.rows.length = 0
  mocks.conditions.length = 0
  mocks.projections.length = 0
  mocks.session.mockResolvedValue({
    id: "s1",
    createdAt: new Date("2026-10-18T17:00:00.000Z"),
  })
  mocks.flow.mockResolvedValue({
    flowVersion: {
      nodes: [
        {
          id: "n1",
          type: "sendMessage",
          data: {
            details: {
              beforeStep: { channel: "messenger" },
              steps: [],
              quickReplies: [],
            },
          },
        },
      ],
    },
  })
  mocks.select.mockImplementation((projection: unknown) => {
    mocks.projections.push(projection)
    const rows = mocks.rows.shift() ?? []
    const chain = Object.assign(Promise.resolve(rows), {
      from: () => chain,
      leftJoin: () => chain,
      innerJoin: () => chain,
      where: (condition: unknown) => {
        mocks.conditions.push(condition)
        return chain
      },
      groupBy: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      offset: () => chain,
    })
    return chain
  })
})

describe("flow event aggregation and drill-down evidence", () => {
  test("separates persisted channel counts independently of today's graph and scopes all aggregate queries", async () => {
    mocks.rows.push(
      [
        {
          nodeId: "n1",
          eventType: "message:sent",
          channel: "telegram",
          total: "2",
        },
        {
          nodeId: "n1",
          eventType: "message:sent",
          channel: "messenger",
          total: "1",
        },
        {
          nodeId: "n1",
          eventType: "message:delivered",
          channel: "telegram",
          total: "3",
        },
        {
          nodeId: "n1",
          eventType: "message:delivered",
          channel: "messenger",
          total: "4",
        },
        {
          nodeId: "n1",
          eventType: "message:failed",
          channel: "telegram",
          total: "1",
        },
        {
          nodeId: "n1",
          eventType: "flow:clicked",
          channel: "telegram",
          total: "1",
        },
      ],
      [{ nodeId: "n1", seen: "2" }],
      [{ nodeId: "n1", recipients: "2" }],
      [],
    )
    const result = await repo.getFlowStats(input)
    expect(result.n1.telegramCounts).toEqual({
      configured: false,
      sent: 2,
      legacyDelivered: 3,
      failed: 1,
      otherChannelEvents: 5,
    })
    expect(result.n1.node).toEqual({
      "message:sent": 11,
      "message:delivered": 7,
      "message:seen": 2,
      "message:failed": 1,
      "flow:clicked": { clicked: 1, totalUsers: 2 },
    })
    expect(result.n1.session).toEqual({
      id: "s1",
      startedAt: "2026-10-18T17:00:00.000Z",
    })
    expect(mocks.session).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workspaceId: "w1", flowId: "f1", deletedAt: { isNull: true } },
      }),
    )
    expect(mocks.flow).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "f1", workspaceId: "w1" } }),
    )
    for (const condition of mocks.conditions) {
      const text = JSON.stringify(condition)
      expect(text).toContain("w1")
      expect(text).toContain("s1")
      expect(text).toContain("n1")
    }
    expect(JSON.stringify(mocks.projections[0])).toContain("COUNT(DISTINCT")
    expect(JSON.stringify(mocks.projections[2])).toContain("COUNT(DISTINCT")
    expect(JSON.stringify(mocks.conditions[1])).toContain(
      "IS DISTINCT FROM 'telegram'",
    )
  })

  test("returns no counters when the workspace has no active analytics session", async () => {
    mocks.session.mockResolvedValueOnce(undefined)
    expect(await repo.getFlowStats(input)).toEqual({})
    expect(mocks.select).not.toHaveBeenCalled()
  })

  test.each([
    "message:delivered",
    "message:seen",
    "message:sent",
  ] as const)("keeps %s drill-down scoped and prevents Telegram receipt inference", async (eventType) => {
    await repo.getContacts({
      ...input,
      analyticsId: "s1",
      nodeId: "n1",
      eventType,
      page: 1,
      perPage: 10,
    })
    const condition = JSON.stringify(mocks.conditions[0])
    expect(condition).toContain("IS DISTINCT FROM 'telegram'")
    expect(condition).toContain("w1")
    expect(condition).toContain("s1")
    expect(condition).toContain("n1")
    if (eventType === "message:sent") {
      expect(condition).toContain("'message:sent', 'message:delivered'")
    }
  })
})
