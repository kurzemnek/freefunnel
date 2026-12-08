import { beforeEach, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  post: vi.fn().mockResolvedValue({ result: true }),
  client: vi.fn(),
}))
vi.mock("../src/lib/http-client", () => ({
  createTelegramClient: mocks.client,
}))
const { registerWebhook } = await import("../src/apis/bot")
beforeEach(() => {
  vi.clearAllMocks()
  mocks.client.mockReturnValue({ post: mocks.post })
})

test("sends the exact persisted secret to Telegram in the JSON body", async () => {
  await registerWebhook({
    botToken: "test-bot-token",
    webhookUrl: "https://app.test/integrations/telegram/webhook?botId=10",
    secretToken: "f".repeat(64),
  })
  expect(mocks.post).toHaveBeenCalledWith("setWebhook", {
    json: {
      url: "https://app.test/integrations/telegram/webhook?botId=10",
      secret_token: "f".repeat(64),
      allowed_updates: ["message", "callback_query", "my_chat_member"],
    },
  })
})

test.each([
  undefined,
  "",
  "wrong secret",
  "a".repeat(257),
])("cannot register an unprotected webhook when secret is invalid: %j", async (secretToken) => {
  await expect(
    registerWebhook({
      botToken: "test-bot-token",
      webhookUrl: "https://app.test/webhook",
      secretToken,
    } as never),
  ).rejects.toThrow("Invalid Telegram webhook secret")
  expect(mocks.client).not.toHaveBeenCalled()
  expect(mocks.post).not.toHaveBeenCalled()
})
