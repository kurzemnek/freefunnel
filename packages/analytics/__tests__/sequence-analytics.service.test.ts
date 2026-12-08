import type {
  MessageDeliveredPayload,
  MessageSeenPayload,
} from "@chatbotx.io/flow-config"
import { beforeEach, describe, expect, test, vi } from "vitest"

const findDispatchesForUpdate = vi.fn()
const findCompletedUnseenDispatches = vi.fn()
const updateOccurredAtBulk = vi.fn()
const findSequenceStepsByIds = vi.fn()

vi.mock("@chatbotx.io/database/partials", () => ({
  channelTypes: { enum: { whatsapp: "whatsapp", telegram: "telegram" } },
}))

vi.mock("../src/repositories/postgres", () => ({
  sequenceStatsRepository: {
    findCompletedUnseenDispatches,
    findDispatchesForUpdate,
    findSequenceStepsByIds,
    getContacts: vi.fn(),
    getStepStats: vi.fn(),
    updateFailedBulk: vi.fn(),
    updateOccurredAtBulk,
  },
}))

const deliveredPayload = {
  context: {
    workspaceId: "w1",
  },
  metadata: {
    type: "sequenceSchedule",
    sequenceId: "s1",
    sequenceStepId: "step1",
    contactInboxId: "ci1",
  },
  occurredAt: new Date("2026-06-01T00:00:00.000Z"),
} as unknown as MessageDeliveredPayload

const seenPayload = {
  context: {
    workspaceId: "w1",
    contactInboxId: "ci1",
  },
  metadata: {},
  occurredAt: new Date("2026-06-01T00:00:00.000Z"),
} as unknown as MessageSeenPayload

beforeEach(() => {
  findDispatchesForUpdate.mockReset()
  findCompletedUnseenDispatches.mockReset()
  updateOccurredAtBulk.mockReset().mockResolvedValue(undefined)
  findSequenceStepsByIds
    .mockReset()
    .mockResolvedValue([{ id: "step1", sequenceId: "s1" }])
})

describe("SequenceAnalyticsService dispatch updates", () => {
  test("updates delivered dispatches by id + workspaceId without guessing status", async () => {
    findDispatchesForUpdate.mockResolvedValue([
      {
        id: "d1",
        workspaceId: "w1",
        sequenceId: "s1",
        stepId: "step1",
        contactInboxId: "ci1",
      },
    ])
    const { sequenceAnalyticsService } = await import(
      "../src/services/sequence-analytics.service"
    )

    await sequenceAnalyticsService.onDelivered([deliveredPayload])

    expect(findDispatchesForUpdate).toHaveBeenCalledWith({
      workspaceIds: ["w1"],
      sequenceIds: ["s1"],
      stepIds: ["step1"],
      contactInboxIds: ["ci1"],
      knownStatus: undefined,
    })
    expect(updateOccurredAtBulk).toHaveBeenCalledTimes(1)
    const [items, updateField, knownStatus] = updateOccurredAtBulk.mock.calls[0]
    expect(updateField).toBe("deliveredAt")
    expect(knownStatus).toBeUndefined()
    expect(items).toEqual([
      expect.objectContaining({ id: "d1", workspaceId: "w1" }),
    ])
  })

  test("adds status predicate only when caller selected completed dispatches", async () => {
    findCompletedUnseenDispatches.mockResolvedValueOnce([
      {
        sequenceId: "s1",
        stepId: "step1",
        contactInboxId: "ci1",
      },
    ])
    findDispatchesForUpdate.mockResolvedValueOnce([
      {
        id: "d1",
        workspaceId: "w1",
        sequenceId: "s1",
        stepId: "step1",
        contactInboxId: "ci1",
      },
    ])
    const { sequenceAnalyticsService } = await import(
      "../src/services/sequence-analytics.service"
    )

    await sequenceAnalyticsService.onSeen([seenPayload])

    expect(findCompletedUnseenDispatches).toHaveBeenCalledWith({
      workspaceId: "w1",
      contactInboxIds: ["ci1"],
    })
    expect(findDispatchesForUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceIds: ["w1"],
        knownStatus: "completed",
      }),
    )
    expect(updateOccurredAtBulk).toHaveBeenCalledTimes(1)
    const [items, updateField, knownStatus] = updateOccurredAtBulk.mock.calls[0]
    expect(updateField).toBe("seenAt")
    expect(knownStatus).toBe("completed")
    expect(items).toEqual([
      expect.objectContaining({ id: "d1", workspaceId: "w1" }),
    ])
  })
})

test("ignores Telegram delivery/read events even for completed dispatches", async () => {
  const { sequenceAnalyticsService } = await import(
    "../src/services/sequence-analytics.service"
  )
  await sequenceAnalyticsService.onDelivered([
    {
      ...deliveredPayload,
      context: { ...deliveredPayload.context, channel: "telegram" },
    },
  ])
  await sequenceAnalyticsService.onSeen([
    {
      ...seenPayload,
      context: { ...seenPayload.context, channel: "telegram" },
    },
  ])
  expect(findDispatchesForUpdate).not.toHaveBeenCalled()
  expect(findCompletedUnseenDispatches).not.toHaveBeenCalled()
  expect(updateOccurredAtBulk).not.toHaveBeenCalled()
})

test("Telegram acceptance updates only its explicit dispatch, leaving earlier enrollments untouched", async () => {
  findDispatchesForUpdate.mockResolvedValueOnce([
    {
      id: "old",
      workspaceId: "w1",
      sequenceId: "s1",
      stepId: "step1",
      contactInboxId: "ci1",
    },
    {
      id: "current",
      workspaceId: "w1",
      sequenceId: "s1",
      stepId: "step1",
      contactInboxId: "ci1",
    },
  ])
  const { sequenceAnalyticsService } = await import(
    "../src/services/sequence-analytics.service"
  )
  await sequenceAnalyticsService.onMessageSent([
    {
      ...deliveredPayload,
      context: { ...deliveredPayload.context, channel: "telegram" },
      metadata: { ...deliveredPayload.metadata, dispatchId: "current" },
    },
  ] as never)
  expect(findDispatchesForUpdate).toHaveBeenCalledWith(
    expect.objectContaining({ dispatchIds: ["current"], workspaceIds: ["w1"] }),
  )
  expect(updateOccurredAtBulk).toHaveBeenCalledWith(
    [expect.objectContaining({ id: "current", workspaceId: "w1" })],
    "deliveredAt",
    undefined,
  )
})

test("does not manufacture Telegram dispatch acceptance when the event lacks dispatch attribution", async () => {
  const { sequenceAnalyticsService } = await import(
    "../src/services/sequence-analytics.service"
  )
  await sequenceAnalyticsService.onMessageSent([
    {
      ...deliveredPayload,
      context: { ...deliveredPayload.context, channel: "telegram" },
    },
  ] as never)
  expect(findDispatchesForUpdate).not.toHaveBeenCalled()
  expect(updateOccurredAtBulk).not.toHaveBeenCalled()
})

const clickedPayload = (action: Record<string, string> = {}) => ({
  context: { workspaceId: "w1", contactInboxId: "ci1", channel: "telegram" },
  action: {
    flowId: "f1",
    sequenceStepId: "step1",
    clickType: "button",
    ...action,
  },
  occurredAt: new Date("2026-10-18T10:00:00.000Z"),
})

test("a Telegram click marks only the tapped dispatch, even when the contact re-enrolled in the same step", async () => {
  findDispatchesForUpdate.mockResolvedValue([
    {
      id: "older",
      workspaceId: "w1",
      sequenceId: "s1",
      stepId: "step1",
      contactInboxId: "ci1",
    },
    {
      id: "newer",
      workspaceId: "w1",
      sequenceId: "s1",
      stepId: "step1",
      contactInboxId: "ci1",
    },
    {
      id: "older",
      workspaceId: "foreign",
      sequenceId: "s1",
      stepId: "step1",
      contactInboxId: "ci1",
    },
    {
      id: "older",
      workspaceId: "w1",
      sequenceId: "s1",
      stepId: "step1",
      contactInboxId: "other",
    },
  ])
  const { sequenceAnalyticsService } = await import(
    "../src/services/sequence-analytics.service"
  )
  await sequenceAnalyticsService.onClicked([
    clickedPayload({ sequenceDispatchId: "older" }),
  ] as never)
  expect(findDispatchesForUpdate).toHaveBeenCalledWith(
    expect.objectContaining({ dispatchIds: ["older"], workspaceIds: ["w1"] }),
  )
  expect(updateOccurredAtBulk).toHaveBeenCalledWith(
    [
      {
        id: "older",
        workspaceId: "w1",
        timestamp: clickedPayload().occurredAt,
      },
    ],
    "clickedAt",
    undefined,
  )
})

test("an unattributed legacy Telegram click never fans out across enrollments", async () => {
  const { sequenceAnalyticsService } = await import(
    "../src/services/sequence-analytics.service"
  )
  await sequenceAnalyticsService.onClicked([clickedPayload()] as never)
  expect(findSequenceStepsByIds).not.toHaveBeenCalled()
  expect(findDispatchesForUpdate).not.toHaveBeenCalled()
  expect(updateOccurredAtBulk).not.toHaveBeenCalled()
})

test("duplicate taps still produce one dispatch row in a batch and do not mark another enrollment", async () => {
  findDispatchesForUpdate.mockResolvedValue([
    {
      id: "older",
      workspaceId: "w1",
      sequenceId: "s1",
      stepId: "step1",
      contactInboxId: "ci1",
    },
  ])
  const { sequenceAnalyticsService } = await import(
    "../src/services/sequence-analytics.service"
  )
  const click = clickedPayload({ sequenceDispatchId: "older" })
  await sequenceAnalyticsService.onClicked([click, click] as never)
  expect(updateOccurredAtBulk.mock.calls[0][0]).toHaveLength(1)
})

test("preserves the existing non-Telegram click path without dispatch evidence", async () => {
  findDispatchesForUpdate.mockResolvedValue([
    {
      id: "d1",
      workspaceId: "w1",
      sequenceId: "s1",
      stepId: "step1",
      contactInboxId: "ci1",
    },
  ])
  const { sequenceAnalyticsService } = await import(
    "../src/services/sequence-analytics.service"
  )
  const click = clickedPayload()
  await sequenceAnalyticsService.onClicked([
    { ...click, context: { ...click.context, channel: "whatsapp" } },
  ] as never)
  expect(updateOccurredAtBulk).toHaveBeenCalledWith(
    [expect.objectContaining({ id: "d1" })],
    "clickedAt",
    undefined,
  )
})
