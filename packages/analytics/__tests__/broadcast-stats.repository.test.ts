import { beforeEach, describe, expect, test, vi } from "vitest"

const sql = (strings: TemplateStringsArray, ...values: unknown[]) => ({
  strings,
  values,
})
sql.join = (items: unknown[]) => ({ __join: items })

const resultQueue: unknown[][] = []
function queueResult(rows: unknown[]): void {
  resultQueue.push(rows)
}
function nextResult(): unknown[] {
  return resultQueue.length > 0 ? (resultQueue.shift() as unknown[]) : []
}

const CHAIN_METHODS = [
  "select",
  "from",
  "innerJoin",
  "leftJoin",
  "where",
  "groupBy",
  "orderBy",
  "limit",
  "offset",
] as const

type QueryChain = Record<string, ReturnType<typeof vi.fn>> & {
  then: (onFulfilled: (rows: unknown[]) => unknown) => Promise<unknown>
}

function makeChain(): QueryChain {
  const chain = {} as QueryChain
  for (const method of CHAIN_METHODS) {
    chain[method] = vi.fn(() => chain)
  }
  // biome-ignore lint/suspicious/noThenProperty: intentional thenable
  chain.then = (onFulfilled) => Promise.resolve(nextResult()).then(onFulfilled)
  return chain
}

const dbSelect = vi.fn(makeChain)
const and = vi.fn((...args: unknown[]) => ({ op: "and", args }))
const eq = vi.fn((...args: unknown[]) => ({ op: "eq", args }))
const gt = vi.fn((...args: unknown[]) => ({ op: "gt", args }))
const inArray = vi.fn((...args: unknown[]) => ({ op: "inArray", args }))
const isNotNull = vi.fn((...args: unknown[]) => ({ op: "isNotNull", args }))
const notInArray = vi.fn((...args: unknown[]) => ({
  op: "notInArray",
  args,
}))
const or = vi.fn((...args: unknown[]) => ({ op: "or", args }))

vi.mock("@chatbotx.io/database/client", () => ({
  db: {
    select: dbSelect,
    execute: vi.fn(),
  },
  sql,
  and,
  count: () => ({ __count: true }),
  eq,
  gt,
  inArray,
  isNotNull,
  notInArray,
  or,
}))

vi.mock("@chatbotx.io/database/schema", () => ({
  sequenceDispatchModel: {
    id: "sd.id",
    workspaceId: "sd.workspaceId",
    sequenceId: "sd.sequenceId",
    stepId: "sd.stepId",
    contactInboxId: "sd.contactInboxId",
    deliveredAt: "sd.deliveredAt",
    seenAt: "sd.seenAt",
    clickedAt: "sd.clickedAt",
    failedAt: "sd.failedAt",
  },
  contactInboxModel: { id: "ci.id", channel: "ci.channel" },
  contactsOnBroadcastsModel: {
    broadcastId: "cob.broadcastId",
    contactId: "cob.contactId",
    contactInboxId: "cob.contactInboxId",
    conversationId: "cob.conversationId",
    deliveredAt: "cob.deliveredAt",
    seenAt: "cob.seenAt",
    clickedAt: "cob.clickedAt",
    failedAt: "cob.failedAt",
    errorContent: "cob.errorContent",
  },
  broadcastModel: {
    id: "b.id",
    workspaceId: "b.workspaceId",
  },
}))

const { BroadcastStatsRepository } = await import(
  "../src/repositories/postgres/broadcast-stats.repository"
)

beforeEach(() => {
  resultQueue.length = 0
  vi.clearAllMocks()
})

describe("BroadcastStatsRepository — workspace scoping", () => {
  test("aggregates channel evidence only for the requested workspace and excludes soft-deleted broadcasts", async () => {
    queueResult([])
    const repo = new BroadcastStatsRepository()
    expect(
      await repo.getBatchStats({
        workspaceId: "ws-A",
        broadcastIds: ["broadcast-of-ws-B"],
      }),
    ).toEqual({ "broadcast-of-ws-B": [] })
    expect(dbSelect).toHaveBeenCalledTimes(1)
    expect(eq).toHaveBeenCalledWith("b.workspaceId", "ws-A")
    const chain = dbSelect.mock.results[0].value as QueryChain
    expect(chain.from).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b.id" }),
    )
    expect(chain.leftJoin).toHaveBeenCalledWith(
      expect.objectContaining({ broadcastId: "cob.broadcastId" }),
      { op: "eq", args: ["cob.broadcastId", "b.id"] },
    )
    expect(JSON.stringify(chain.where.mock.calls)).toContain("IS NULL")
  })

  test("getContacts joins Broadcast and filters on workspaceId", async () => {
    queueResult([])

    const repo = new BroadcastStatsRepository()
    await repo.getContacts({
      workspaceId: "ws-A",
      broadcastId: "broadcast-of-ws-B",
      eventType: "message:delivered",
      page: 1,
      perPage: 20,
    })

    const chain = dbSelect.mock.results[0].value as QueryChain
    expect(chain.innerJoin).toHaveBeenCalledWith(
      { id: "b.id", workspaceId: "b.workspaceId" },
      { op: "eq", args: ["cob.broadcastId", "b.id"] },
    )

    const whereArg = chain.where.mock.calls[0][0] as { values: unknown[] }
    expect(whereArg.values).toContain("ws-A")
  })
})

test("sequence aggregate groups retained rows by channel and scopes workspace, sequence and step", async () => {
  const { SequenceStatsRepository } = await import(
    "../src/repositories/postgres/sequence-stats.repository"
  )
  const rows = [
    {
      channel: "telegram",
      accepted: 1,
      seen: 0,
      clicked: 0,
      failed: 0,
      recipients: 1,
      earliestEventAt: null,
    },
  ]
  queueResult(rows)
  expect(
    await new SequenceStatsRepository().getStepStats({
      workspaceId: "w1",
      sequenceId: "s1",
      stepId: "st1",
    }),
  ).toEqual(rows)
  expect(eq).toHaveBeenCalledWith("sd.workspaceId", "w1")
  expect(eq).toHaveBeenCalledWith("sd.sequenceId", "s1")
  expect(eq).toHaveBeenCalledWith("sd.stepId", "st1")
  const chain = dbSelect.mock.results[0].value as QueryChain
  expect(chain.groupBy).toHaveBeenCalledWith("ci.channel")
})

test("receipt drill-down excludes Telegram in both rows and totals", async () => {
  queueResult([])
  queueResult([{ total: 0 }])
  await new BroadcastStatsRepository().getContacts({
    workspaceId: "w1",
    broadcastId: "b1",
    eventType: "message:seen",
    page: 1,
    perPage: 20,
  })
  for (const result of dbSelect.mock.results) {
    const chain = result.value as QueryChain
    expect(JSON.stringify(chain.where.mock.calls)).toContain(
      "IS DISTINCT FROM 'telegram'",
    )
  }
})

test("an attributed sequence failure scopes its UPDATE to the exact dispatch and workspace", async () => {
  const { SequenceStatsRepository } = await import(
    "../src/repositories/postgres/sequence-stats.repository"
  )
  const { db } = await import("@chatbotx.io/database/client")
  await new SequenceStatsRepository().updateFailedBulk([
    {
      dispatchId: "this-dispatch",
      workspaceId: "this-workspace",
      sequenceId: "s1",
      stepId: "step1",
      contactInboxId: "ci1",
      occurredAt: new Date("2026-10-18T19:00:00Z"),
      errorContent: "Forbidden",
    },
  ])
  const query = vi.mocked(db.execute).mock.calls[0][0] as unknown as {
    values: unknown[]
  }
  const where = JSON.stringify(query.values.at(-1)).replaceAll("\\", "")
  expect(where).toContain('"id" =')
  expect(where).toContain('"workspaceId" =')
  expect(where).toContain("this-dispatch")
  expect(where).toContain("this-workspace")
})
