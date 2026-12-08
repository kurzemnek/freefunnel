// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest"

const {
  mockInsertValues,
  mockConnectChannelIntegration,
  mockDelete,
  mockDisconnect,
  mockInsert,
  mockTransaction,
  mockWorkspaceCreate,
} = vi.hoisted(() => {
  const mockDeleteWhere = vi.fn(async () => undefined)
  const mockDelete = vi.fn(() => ({ where: mockDeleteWhere }))
  const mockInsertValues = vi.fn(async () => undefined)
  const mockInsert = vi.fn(() => ({ values: mockInsertValues }))

  return {
    mockInsertValues,
    mockConnectChannelIntegration: vi.fn(),
    mockDelete,
    mockDisconnect: vi.fn(async () => undefined),
    mockInsert,
    mockTransaction: vi.fn(async (callback: (tx: unknown) => unknown) =>
      callback({ delete: mockDelete, insert: mockInsert }),
    ),
    mockWorkspaceCreate: vi.fn(async () => ({ id: "ws-new" })),
  }
})

const GENERATED_SECRET_PATTERN = /^[a-f0-9]{64}$/

class DatabaseErrorStub extends Error {
  cause: { code: string }
  constructor(code: string) {
    super("db error")
    this.cause = { code }
  }
}

vi.mock("@chatbotx.io/database/client", () => ({
  db: {
    delete: mockDelete,
    transaction: mockTransaction,
  },
  and: vi.fn((...conditions: unknown[]) => ({ and: conditions })),
  eq: vi.fn((field: unknown, value: unknown) => ({ field, value })),
  findOrFail: vi.fn(),
  isDatabaseError: (error: unknown) => error instanceof DatabaseErrorStub,
}))

vi.mock("@chatbotx.io/database/partials", () => ({
  integrationTypes: { enum: { telegram: "telegram" } },
}))

vi.mock("@chatbotx.io/database/schema", () => ({
  integrationTelegramModel: {
    id: "id",
    botId: "botId",
    workspaceId: "workspaceId",
    auth: "auth",
  },
}))

vi.mock("@chatbotx.io/utils", () => ({
  createId: () => "generated-id",
}))

vi.mock("../src/inbox/connect-channel", () => ({
  connectChannelIntegration: mockConnectChannelIntegration,
}))

vi.mock("../src/inbox/service", () => ({
  inboxService: { disconnect: mockDisconnect },
}))

vi.mock("../src/workspace", () => ({
  workspaceService: { create: mockWorkspaceCreate },
}))

const { telegramIntegrationService } = await import(
  "../src/integration-telegram/service"
)

describe("telegramIntegrationService.connect", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockConnectChannelIntegration.mockResolvedValue({ wasCreated: true })
    mockTransaction.mockImplementation(
      async (callback: (tx: unknown) => unknown) =>
        callback({ delete: mockDelete, insert: mockInsert }),
    )
  })

  test("awaits onConnected inside the transaction (assert ordering)", async () => {
    const callOrder: string[] = []
    mockTransaction.mockImplementation(
      async (callback: (tx: unknown) => Promise<unknown>) => {
        callOrder.push("transaction-start")
        const result = await callback({
          delete: mockDelete,
          insert: mockInsert,
        })
        callOrder.push("transaction-end")
        return result
      },
    )
    const onConnected = vi.fn(() => {
      callOrder.push("onConnected")
      return Promise.resolve()
    })

    await telegramIntegrationService.connect({
      workspaceId: "ws-1",
      ownerId: "owner-1",
      createdBy: "user-1",
      botId: "bot-1",
      botUsername: "mybot",
      botToken: "token-1",
      onConnected,
    })

    expect(callOrder).toEqual([
      "transaction-start",
      "onConnected",
      "transaction-end",
    ])
    expect(onConnected).toHaveBeenCalledTimes(1)
  })

  test("creates a workspace only when workspaceId is absent", async () => {
    await telegramIntegrationService.connect({
      workspaceId: "ws-1",
      ownerId: "owner-1",
      createdBy: "user-1",
      botId: "bot-1",
      botUsername: "mybot",
      botToken: "token-1",
      onConnected: vi.fn(async () => undefined),
    })
    expect(mockWorkspaceCreate).not.toHaveBeenCalled()

    vi.clearAllMocks()
    mockConnectChannelIntegration.mockResolvedValue({ wasCreated: true })
    mockTransaction.mockImplementation(
      async (callback: (tx: unknown) => unknown) =>
        callback({ delete: mockDelete, insert: mockInsert }),
    )

    const result = await telegramIntegrationService.connect({
      ownerId: "owner-1",
      createdBy: "user-1",
      botId: "bot-1",
      botUsername: "mybot",
      botToken: "token-1",
      onConnected: vi.fn(async () => undefined),
    })
    expect(mockWorkspaceCreate).toHaveBeenCalledTimes(1)
    expect(result.createdWorkspace).toBe(true)
    expect(result.workspaceId).toBe("ws-new")
  })

  test("a 23505 database error surfaces as ChatbotXException('Bot already connected')", async () => {
    mockTransaction.mockImplementation(() => {
      throw new DatabaseErrorStub("23505")
    })

    await expect(
      telegramIntegrationService.connect({
        workspaceId: "ws-1",
        ownerId: "owner-1",
        createdBy: "user-1",
        botId: "bot-1",
        botUsername: "mybot",
        botToken: "token-1",
        onConnected: vi.fn(async () => undefined),
      }),
    ).rejects.toMatchObject({ message: "Bot already connected" })
  })
})

describe("telegramIntegrationService.disconnect", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test("deletes then calls inboxService.disconnect", async () => {
    const callOrder: string[] = []
    const tx = {
      delete: vi.fn(() => {
        callOrder.push("delete")
        return { where: vi.fn(async () => undefined) }
      }),
    }
    mockDisconnect.mockImplementation(() => {
      callOrder.push("inbox-disconnect")
      return Promise.resolve()
    })

    await telegramIntegrationService.disconnect({
      workspaceId: "ws-1",
      id: "integration-1",
      inboxId: "inbox-1",
      ownerId: "owner-1",
      tx: tx as never,
    })

    expect(callOrder).toEqual(["delete", "inbox-disconnect"])
  })
})

describe("Telegram webhook secret lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockTransaction.mockImplementation(
      async (callback: (tx: unknown) => unknown) =>
        callback({ delete: mockDelete, insert: mockInsert }),
    )
  })
  test("persists a CSPRNG secret and passes that exact value only to the registration callback", async () => {
    mockConnectChannelIntegration.mockImplementation(async (props) => {
      await props.insertIntegration("inbox-1")
      return { wasCreated: true }
    })
    const onConnected = vi.fn(async () => undefined)
    const result = await telegramIntegrationService.connect({
      workspaceId: "ws-1",
      ownerId: "owner-1",
      createdBy: "user-1",
      botId: "bot-1",
      botUsername: "qa",
      botToken: "test-token",
      onConnected,
    })
    const auth = mockInsertValues.mock.calls[0][0].auth
    expect(auth.metadata.webhookSecretToken).toMatch(GENERATED_SECRET_PATTERN)
    expect(onConnected).toHaveBeenCalledWith({
      integrationId: "generated-id",
      webhookSecretToken: auth.metadata.webhookSecretToken,
    })
    expect(JSON.stringify(result)).not.toContain(
      auth.metadata.webhookSecretToken,
    )
  })
  test("separate connections get separate secrets", async () => {
    mockConnectChannelIntegration.mockResolvedValue({ wasCreated: true })
    const onConnected = vi.fn(async () => undefined)
    const input = {
      workspaceId: "ws-1",
      ownerId: "owner-1",
      createdBy: "user-1",
      botId: "bot-1",
      botUsername: "qa",
      botToken: "test-token",
      onConnected,
    }
    await telegramIntegrationService.connect(input)
    await telegramIntegrationService.connect(input)
    expect(onConnected.mock.calls[0][0].webhookSecretToken).not.toBe(
      onConnected.mock.calls[1][0].webhookSecretToken,
    )
  })
  test.each([
    undefined,
    null,
    [],
    { other: "preserved" },
    { webhookSecretToken: "bad secret" },
  ])("provisions a legacy connection while preserving its bot credentials and metadata: %j", async (metadata) => {
    const updateWhere = vi.fn().mockResolvedValue(undefined),
      set = vi.fn(() => ({ where: updateWhere }))
    const lock = vi
      .fn()
      .mockResolvedValue([{ auth: { secretText: "test-token", metadata } }])
    const where = vi.fn(() => ({ for: lock })),
      from = vi.fn(() => ({ where })),
      select = vi.fn(() => ({ from }))
    mockTransaction.mockImplementation(async (callback) =>
      callback({ select, update: () => ({ set }) }),
    )
    const secret = await telegramIntegrationService.ensureWebhookSecret({
      id: "integration-1",
      workspaceId: "ws-1",
    })
    expect(secret).toMatch(GENERATED_SECRET_PATTERN)
    expect(lock).toHaveBeenCalledWith("update")
    expect(where).toHaveBeenCalledWith({
      and: [
        { field: "id", value: "integration-1" },
        { field: "workspaceId", value: "ws-1" },
      ],
    })
    expect(updateWhere).toHaveBeenCalledWith(where.mock.calls[0][0])
    expect(set).toHaveBeenCalledWith({
      auth: {
        secretText: "test-token",
        metadata: expect.objectContaining({
          webhookSecretToken: secret,
          ...(metadata &&
          typeof metadata === "object" &&
          !Array.isArray(metadata) &&
          "other" in metadata
            ? { other: "preserved" }
            : {}),
        }),
      },
    })
  })
  test("reuses an existing valid secret without rotation or a write", async () => {
    const update = vi.fn()
    mockTransaction.mockImplementation(async (callback) =>
      callback({
        select: () => ({
          from: () => ({
            where: () => ({
              for: async () => [
                {
                  auth: { metadata: { webhookSecretToken: "existing_secret" } },
                },
              ],
            }),
          }),
        }),
        update,
      }),
    )
    expect(
      await telegramIntegrationService.ensureWebhookSecret({
        id: "integration-1",
        workspaceId: "ws-1",
      }),
    ).toBe("existing_secret")
    expect(update).not.toHaveBeenCalled()
  })
  test("a missing or foreign-workspace connection cannot be upgraded", async () => {
    const update = vi.fn()
    mockTransaction.mockImplementation(async (callback) =>
      callback({
        select: () => ({
          from: () => ({ where: () => ({ for: async () => [] }) }),
        }),
        update,
      }),
    )
    await expect(
      telegramIntegrationService.ensureWebhookSecret({
        id: "foreign",
        workspaceId: "ws-1",
      }),
    ).rejects.toMatchObject({ code: "notFound" })
    expect(update).not.toHaveBeenCalled()
  })
})
