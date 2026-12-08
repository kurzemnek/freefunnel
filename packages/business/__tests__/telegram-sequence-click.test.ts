import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  db: {},
  findBySourceId: vi.fn(),
  createMessageRepository: vi.fn(),
}))
vi.mock("@chatbotx.io/database/client", () => ({ db: mocks.db }))
vi.mock("@chatbotx.io/database/repositories", () => ({
  createMessageRepository: mocks.createMessageRepository,
}))

const { resolveTelegramSequenceClick } = await import(
  "../src/message/resolve-telegram-sequence-click"
)

const props = {
  workspaceId: "workspace",
  conversationId: "conversation",
  contactInboxId: "inbox",
  flowId: "123",
  buttonId: "456",
  callbackMessage: { sourceId: "197", sentAt: 1_750_000_000 },
}

function message() {
  return {
    workspaceId: props.workspaceId,
    conversationId: props.conversationId,
    contactInboxId: props.contactInboxId,
    messageType: "outgoing",
    senderType: "bot",
    deletedAt: null,
    contentAttributes: {
      flowId: props.flowId,
      metadata: {
        type: "sequenceSchedule",
        sequenceStepId: "1234",
        dispatchId: "5678",
        contactInboxId: props.contactInboxId,
      },
      payload: { buttons: [{ id: props.buttonId }] },
    },
  }
}

beforeEach(() => {
  mocks.createMessageRepository.mockReset().mockResolvedValue(mocks)
  mocks.findBySourceId.mockReset().mockResolvedValue(message())
})

describe("Telegram sequence click attribution", () => {
  test("uses the original outgoing message, scoped to workspace/conversation and its provider date", async () => {
    expect(await resolveTelegramSequenceClick(props)).toEqual({
      sequenceStepId: "1234",
      dispatchId: "5678",
    })
    expect(mocks.createMessageRepository).toHaveBeenCalledWith(mocks.db)
    expect(mocks.findBySourceId).toHaveBeenCalledWith(
      "197",
      "conversation",
      "workspace",
      new Date(1_750_000_000_000 - 300_000),
    )
  })

  test("two enrollments sharing a button resolve their own dispatch rather than the most recent one", async () => {
    const first = message()
    const second = message()
    second.contentAttributes.metadata.dispatchId = "9999"
    mocks.findBySourceId.mockImplementation((id: string) =>
      Promise.resolve(id === "197" ? first : second),
    )
    expect(await resolveTelegramSequenceClick(props)).toMatchObject({
      dispatchId: "5678",
    })
    expect(
      await resolveTelegramSequenceClick({
        ...props,
        callbackMessage: { ...props.callbackMessage, sourceId: "198" },
      }),
    ).toMatchObject({ dispatchId: "9999" })
  })

  test("accepts a retained carousel button and a caller-supplied transaction", async () => {
    const row = message()
    mocks.findBySourceId.mockResolvedValue({
      ...row,
      contentAttributes: {
        ...row.contentAttributes,
        payload: { cards: [{ buttons: [{ id: props.buttonId }] }, {}] },
      },
    })
    const tx = {} as never
    expect(await resolveTelegramSequenceClick({ ...props, tx })).toMatchObject({
      dispatchId: "5678",
    })
    expect(mocks.createMessageRepository).toHaveBeenCalledWith(tx)
  })

  test.each([
    undefined,
    null,
    {},
    { sourceId: "x1", sentAt: 1_750_000_000 },
    { sourceId: "197", sentAt: -1 },
    { sourceId: "197", sentAt: 8_640_000_000_001 },
    { sourceId: "197", sentAt: Math.floor(Date.now() / 1000) + 3600 },
  ])("ignores absent or invalid callback evidence without a database read: %j", async (callbackMessage) => {
    expect(
      await resolveTelegramSequenceClick({ ...props, callbackMessage }),
    ).toBeNull()
    expect(mocks.createMessageRepository).not.toHaveBeenCalled()
  })

  test.each([
    ["workspaceId", "foreign"],
    ["conversationId", "foreign"],
    ["contactInboxId", "foreign"],
    ["messageType", "incoming"],
    ["senderType", "agent"],
    ["deletedAt", new Date()],
    ["contentAttributes", null],
  ])("does not attribute a message with mismatched %s", async (key, value) => {
    mocks.findBySourceId.mockResolvedValue({
      ...message(),
      [key as string]: value,
    })
    expect(await resolveTelegramSequenceClick(props)).toBeNull()
  })

  test("does not guess an enrollment when the original message was removed", async () => {
    mocks.findBySourceId.mockResolvedValue(null)
    expect(await resolveTelegramSequenceClick(props)).toBeNull()
  })

  test.each([
    { flowId: "other" },
    { metadata: {} },
    {
      metadata: {
        ...message().contentAttributes.metadata,
        contactInboxId: "foreign",
      },
    },
    { payload: { buttons: [{ id: "other" }] } },
    { payload: {} },
    { payload: null },
  ])("ignores missing or mismatched attribution and button snapshots: %j", async (patch) => {
    const row = message()
    mocks.findBySourceId.mockResolvedValue({
      ...row,
      contentAttributes: { ...row.contentAttributes, ...patch },
    })
    expect(await resolveTelegramSequenceClick(props)).toBeNull()
  })
})
