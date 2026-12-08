// @vitest-environment node

import { beforeEach, describe, expect, test, vi } from "vitest"

const findIntegrationTelegramByBotId = vi.fn()
const findIntegrationTiktokByOpenId = vi.fn()
const telegramHandleRequest = vi.fn()
const tiktokHandleRequest = vi.fn()
const logWebhookRequestBody = vi.fn()
vi.mock("@/lib/webhook-log", () => ({ logWebhookRequestBody }))
const dbUpdateSet = vi.fn()
const dbUpdateWhere = vi.fn()
const dbUpdate = vi.fn(() => ({ set: dbUpdateSet }))

vi.mock("@chatbotx.io/business", () => ({
  customDomainService: { findActiveByDomain: vi.fn() },
  platformCredentialService: {
    findDecryptedForUser: vi.fn(),
    findDecryptedPlatform: vi.fn(),
  },
  tenantService: { findById: vi.fn() },
}))

vi.mock("@chatbotx.io/database/client", () => ({
  db: { update: dbUpdate },
  eq: vi.fn(),
}))

vi.mock("@chatbotx.io/database/partials", () => ({
  inboxStatuses: { enum: { disconnected: "disconnected" } },
}))

vi.mock("@chatbotx.io/database/schema", () => ({
  inboxModel: {},
}))

vi.mock("@chatbotx.io/worker-config", () => ({
  integrationQueue: {},
}))

vi.mock("@/env", () => ({
  isCloud: vi.fn(() => false),
}))

vi.mock("@/features/integration-telegram/queries", () => ({
  findIntegrationTelegramByBotId,
}))

vi.mock("@/features/integration-tiktok/queries", () => ({
  findIntegrationTiktokByOpenId,
}))

vi.mock("@/integration", () => ({
  integrations: {
    telegram: { name: "telegram", handleRequest: telegramHandleRequest },
    tiktok: { name: "tiktok", handleRequest: tiktokHandleRequest },
  },
}))

vi.mock("@/lib/log", () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

vi.mock("@/lib/oauth-broker", () => ({
  isBrokerHost: () => false,
}))

// Dynamic import: loads the module under test only after every `vi.mock`
// above has registered, matching the convention used by the sibling
// freeze/webhook-log tests in this directory.
const { handleWebhook } = await import(
  "../src/app/integrations/[...integration]/webhook"
)

const asNextRequest = (
  url: string,
  body?: string,
  headers?: Record<string, string>,
) => {
  const request = new Request(url, {
    method: body === undefined ? "GET" : "POST",
    body,
    headers,
  })
  return Object.assign(request, { nextUrl: new URL(url) }) as never
}

beforeEach(() => {
  vi.clearAllMocks()
  dbUpdate.mockImplementation(() => ({ set: dbUpdateSet }))
  dbUpdateSet.mockImplementation(() => ({ where: dbUpdateWhere }))
  dbUpdateWhere.mockResolvedValue(undefined)
  telegramHandleRequest.mockResolvedValue("ok")
  tiktokHandleRequest.mockResolvedValue("ok")
})

// These cover the route-level HTTP contract for the Telegram and TikTok
// branches of `handleWebhook`: entrypoint resolution, 400/404 short-circuits,
// and the shape of the config forwarded to the integration's `handleRequest`.
// Freeze/worker-guard behavior is covered separately — see
// `packages/business/__tests__/with-blocked-owner-guard.test.ts` and
// `apps/worker/__tests__/resolve-workspace-id.test.ts` — this file no longer
// needs to mock the freeze check because the route stopped calling it.
describe("telegram webhook routing", () => {
  test("400s when the botId query param is missing", async () => {
    const response = await handleWebhook(
      "telegram",
      asNextRequest("http://localhost/integrations/telegram"),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      message: "Missing botId query param",
    })
    expect(telegramHandleRequest).not.toHaveBeenCalled()
  })

  test("404s when no bot is registered for the botId", async () => {
    findIntegrationTelegramByBotId.mockResolvedValue(undefined)

    const response = await handleWebhook(
      "telegram",
      asNextRequest("http://localhost/integrations/telegram?botId=bot-1"),
    )

    expect(response.status).toBe(404)
    expect(telegramHandleRequest).not.toHaveBeenCalled()
  })

  test("forwards the resolved botId and webhookSecretToken as config", async () => {
    findIntegrationTelegramByBotId.mockResolvedValue({
      auth: {
        metadata: { webhookSecretToken: "expected-token" },
        secretText: "secret",
      },
      botId: "bot-1",
      workspaceId: "workspace-1",
    })

    await handleWebhook(
      "telegram",
      asNextRequest(
        "http://localhost/integrations/telegram?botId=bot-1",
        "{}",
        { "X-Telegram-Bot-Api-Secret-Token": "expected-token" },
      ),
    )

    expect(telegramHandleRequest).toHaveBeenCalledOnce()
    const props = telegramHandleRequest.mock.calls[0]?.[0]
    expect(props.config).toEqual(
      expect.objectContaining({
        botId: "bot-1",
        webhookSecretToken: "expected-token",
      }),
    )
  })
})

describe("telegram webhook rejection boundary", () => {
  test.each([
    undefined,
    "wrong-token",
    "expected-token,wrong",
  ])("denies bad headers before logging or calling the integration: %j", async (supplied) => {
    findIntegrationTelegramByBotId.mockResolvedValue({
      auth: { metadata: { webhookSecretToken: "expected-token" } },
      botId: "bot-1",
    })
    const req = asNextRequest(
      "http://localhost/integrations/telegram?botId=bot-1",
      "{",
      supplied ? { "X-Telegram-Bot-Api-Secret-Token": supplied } : {},
    )
    const read = vi.spyOn(req, "text")
    const response = await handleWebhook("telegram", req)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({
      message: "Invalid Telegram webhook request",
    })
    expect(logWebhookRequestBody).not.toHaveBeenCalled()
    expect(telegramHandleRequest).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
  })
  test("fails closed for legacy bots without a stored secret", async () => {
    findIntegrationTelegramByBotId.mockResolvedValue({
      auth: { secretText: "test-bot-token" },
      botId: "bot-1",
    })
    const response = await handleWebhook(
      "telegram",
      asNextRequest(
        "http://localhost/integrations/telegram?botId=bot-1",
        "{}",
        { "X-Telegram-Bot-Api-Secret-Token": "attacker-chosen" },
      ),
    )
    expect(response.status).toBe(403)
    expect(logWebhookRequestBody).not.toHaveBeenCalled()
    expect(telegramHandleRequest).not.toHaveBeenCalled()
  })
  test("does not reflect processing errors or credentials into the HTTP response", async () => {
    findIntegrationTelegramByBotId.mockResolvedValue({
      auth: { metadata: { webhookSecretToken: "expected-token" } },
      botId: "bot-1",
    })
    telegramHandleRequest.mockRejectedValueOnce(
      new Error("private processing details"),
    )
    const response = await handleWebhook(
      "telegram",
      asNextRequest(
        "http://localhost/integrations/telegram?botId=bot-1",
        "{}",
        { "X-Telegram-Bot-Api-Secret-Token": "expected-token" },
      ),
    )
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      message: "Invalid Telegram webhook request",
    })
    expect(logWebhookRequestBody).toHaveBeenCalledOnce()
  })
})

describe("tiktok webhook routing", () => {
  test("400s on an empty body", async () => {
    const response = await handleWebhook(
      "tiktok",
      asNextRequest("http://localhost/integrations/tiktok", ""),
    )

    expect(response.status).toBe(400)
    expect(tiktokHandleRequest).not.toHaveBeenCalled()
  })

  test("400s when user_openid is missing from the payload", async () => {
    const response = await handleWebhook(
      "tiktok",
      asNextRequest(
        "http://localhost/integrations/tiktok",
        JSON.stringify({ event: "im_receive_msg" }),
      ),
    )

    expect(response.status).toBe(400)
    expect(tiktokHandleRequest).not.toHaveBeenCalled()
  })

  test("404s when no account is registered for the open id", async () => {
    findIntegrationTiktokByOpenId.mockResolvedValue(undefined)

    const response = await handleWebhook(
      "tiktok",
      asNextRequest(
        "http://localhost/integrations/tiktok",
        JSON.stringify({ event: "im_receive_msg", user_openid: "open-1" }),
      ),
    )

    expect(response.status).toBe(404)
    expect(tiktokHandleRequest).not.toHaveBeenCalled()
  })

  test("rejects unauthenticated authorization.removed and marks inbox disconnected only after signature verification", async () => {
    findIntegrationTiktokByOpenId.mockResolvedValue({
      auth: {
        clientId: "id",
        clientSecret: "secret",
        redirectUrl: "https://x",
      },
      inboxId: "inbox-1",
      openId: "open-1",
      workspaceId: "workspace-1",
    })

    const unsignedResponse = await handleWebhook(
      "tiktok",
      asNextRequest(
        "http://localhost/integrations/tiktok",
        JSON.stringify({
          event: "authorization.removed",
          user_openid: "open-1",
        }),
      ),
    )

    expect(unsignedResponse.status).toBe(401)
    expect(tiktokHandleRequest).not.toHaveBeenCalled()
    expect(dbUpdate).not.toHaveBeenCalled()

    tiktokHandleRequest.mockResolvedValueOnce("ok")
    const signedReq = new Request("http://localhost/integrations/tiktok", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "TikTok-Signature": "t=1700000000,s=deadbeef",
      },
      body: JSON.stringify({
        event: "authorization.removed",
        user_openid: "open-1",
      }),
    })
    const signedResponse = await handleWebhook(
      "tiktok",
      signedReq as unknown as Parameters<typeof handleWebhook>[1],
    )

    expect(await signedResponse.text()).toBe("ok")
    expect(tiktokHandleRequest).toHaveBeenCalledTimes(1)
    expect(dbUpdate).toHaveBeenCalledTimes(1)
    expect(dbUpdateSet).toHaveBeenCalledWith({ status: "disconnected" })
  })
})
