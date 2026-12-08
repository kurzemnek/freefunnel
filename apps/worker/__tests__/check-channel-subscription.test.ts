import { checkChannelSubscriptionStepDefaultFn } from "@chatbotx.io/flow-config"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  getIntegrationFromContactInbox: vi.fn(),
  telegramRunAction: vi.fn(),
  maxRunAction: vi.fn(),
  setValueByKey: vi.fn(),
}))

vi.mock("@chatbotx.io/business", () => ({
  contactCustomFieldService: {
    setValueByKey: mocks.setValueByKey,
  },
}))

vi.mock("../src/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}))

vi.mock("../src/services/integrations", () => ({
  integrationService: {
    getIntegrationFromContactInbox: mocks.getIntegrationFromContactInbox,
  },
  allIntegrations: {
    telegram: {
      runAction: mocks.telegramRunAction,
    },
    max: {
      runAction: mocks.maxRunAction,
    },
  },
}))

import { handleCheckChannelSubscription } from "../src/integration/handlers/check-channel-subscription-handler"

describe("handleCheckChannelSubscription", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("routes to success when Telegram user is subscribed and saves custom field", async () => {
    mocks.getIntegrationFromContactInbox.mockResolvedValue({
      id: "int-1",
      inboxId: "inbox-1",
      auth: {
        secretText: "tg-token",
        metadata: { proxyUrl: "socks5://127.0.0.1:1080" },
      },
    })
    mocks.telegramRunAction.mockResolvedValue({
      subscribed: true,
      status: "member",
    })

    const step = {
      ...checkChannelSubscriptionStepDefaultFn(),
      telegramChannelId: "@company_channel",
      saveToCustomFieldId: "cf_subscribed",
    }

    const res = await handleCheckChannelSubscription({
      conversation: {
        id: "conv-1",
        workspaceId: "ws-1",
        contactId: "contact-1",
      } as never,
      contactInbox: {
        id: "ci-1",
        channel: "telegram",
        sourceId: "778899",
      } as never,
      step,
    } as never)

    expect(res.status).toBe("success")
    expect(mocks.telegramRunAction).toHaveBeenCalledWith("checkChannelMember", {
      botToken: "tg-token",
      channelId: "@company_channel",
      userId: "778899",
      proxyUrl: "socks5://127.0.0.1:1080",
      apiBaseUrl: undefined,
    })
    expect(mocks.setValueByKey).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: "ws-1",
        contactId: "contact-1",
        keyword: "cf_subscribed",
        value: "true",
      }),
    )
  })

  it("routes to skip when MAX user is not subscribed", async () => {
    mocks.getIntegrationFromContactInbox.mockResolvedValue({
      id: "int-max-1",
      inboxId: "inbox-max-1",
      auth: {
        secretText: "max-token",
        metadata: { apiBaseUrl: "https://platform-api2.max.ru" },
      },
    })
    mocks.maxRunAction.mockResolvedValue({
      subscribed: false,
      status: "not_member",
    })

    const step = {
      ...checkChannelSubscriptionStepDefaultFn(),
      maxChannelId: "-68001122",
    }

    const res = await handleCheckChannelSubscription({
      conversation: {
        id: "conv-2",
        workspaceId: "ws-1",
        contactId: "contact-2",
      } as never,
      contactInbox: {
        id: "ci-2",
        channel: "max",
        sourceId: "554433",
      } as never,
      step,
    } as never)

    expect(res.status).toBe("skip")
    expect(mocks.maxRunAction).toHaveBeenCalledWith("checkChannelMember", {
      botToken: "max-token",
      channelId: "-68001122",
      userId: "554433",
      proxyUrl: undefined,
      apiBaseUrl: "https://platform-api2.max.ru",
    })
  })

  it("fails closed (status=error) when API throws or channel is missing", async () => {
    mocks.getIntegrationFromContactInbox.mockResolvedValue({
      id: "int-1",
      inboxId: "inbox-1",
      auth: { secretText: "tg-token" },
    })
    mocks.telegramRunAction.mockRejectedValue(
      new Error("Bad Request: member list is inaccessible"),
    )

    const step = {
      ...checkChannelSubscriptionStepDefaultFn(),
      telegramChannelId: "@private_channel",
    }

    const res = await handleCheckChannelSubscription({
      conversation: {
        id: "conv-3",
        workspaceId: "ws-1",
        contactId: "contact-3",
      } as never,
      contactInbox: {
        id: "ci-3",
        channel: "telegram",
        sourceId: "112233",
      } as never,
      step,
    } as never)

    expect(res.status).toBe("error")
    expect(res.errorMessage).toContain("member list is inaccessible")
  })
})
