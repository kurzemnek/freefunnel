import { beforeEach, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  connect: vi.fn(),
  runAction: vi.fn(),
  access: vi.fn(),
  findWorkspace: vi.fn(),
  audit: vi.fn(),
}))
vi.mock("@chatbotx.io/business", () => ({
  hasWorkspaceAccess: mocks.access,
  telegramIntegrationService: { connect: mocks.connect },
  userQuotaService: { getAccessState: vi.fn() },
  workspaceService: { findOrFail: mocks.findWorkspace },
}))
vi.mock("@chatbotx.io/business/audit", () => ({
  auditService: { record: mocks.audit },
}))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
vi.mock("@/env", () => ({ isCloud: () => false }))
vi.mock("@/integration", () => ({
  integrations: { telegram: { runAction: mocks.runAction } },
}))
vi.mock("@/lib/log", () => ({ logger: { error: vi.fn() } }))
vi.mock("@/lib/oauth-broker", () => ({
  buildBrokerCallbackUrl: (path: string) => `https://broker.test${path}`,
}))
vi.mock("@/lib/safe-action", () => ({
  authActionClient: {
    inputSchema: () => ({ action: (handler: unknown) => handler }),
  },
}))
const { connectTelegramAction } = await import(
  "../src/features/integration-telegram/actions/connect.action"
)
const input = {
  parsedInput: { workspaceId: "workspace-1", botToken: "test-bot-token" },
  ctx: { user: { id: "user-1" } },
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue(true)
  mocks.findWorkspace.mockResolvedValue({ ownerId: "owner-1" })
  mocks.runAction.mockResolvedValue({ id: "bot-1", username: "qa" })
})

test("the connect action registers the exact server-generated secret and returns no credential", async () => {
  const secret = "a".repeat(64)
  mocks.connect.mockImplementation(async (props) => {
    await props.onConnected({
      integrationId: "integration-1",
      webhookSecretToken: secret,
    })
    return {
      workspaceId: "workspace-1",
      wasCreated: true,
      createdWorkspace: false,
      integrationId: "integration-1",
    }
  })
  const result = await (
    connectTelegramAction as unknown as (arg: unknown) => Promise<unknown>
  )(input)
  expect(mocks.runAction).toHaveBeenCalledWith("registerWebhook", {
    botToken: "test-bot-token",
    webhookUrl: "https://broker.test/integrations/telegram/webhook?botId=bot-1",
    secretToken: secret,
  })
  expect(result).toEqual({ workspaceId: "workspace-1" })
})

test("a user without workspace access cannot provision a webhook secret or register a callback", async () => {
  mocks.access.mockResolvedValue(false)
  await expect(
    (connectTelegramAction as unknown as (arg: unknown) => Promise<unknown>)(
      input,
    ),
  ).rejects.toMatchObject({ code: "notFound" })
  expect(mocks.connect).not.toHaveBeenCalled()
  expect(mocks.runAction).not.toHaveBeenCalledWith(
    "registerWebhook",
    expect.anything(),
  )
})
