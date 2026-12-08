// @vitest-environment jsdom

import { beforeEach, describe, expect, test } from "vitest"
import {
  formatEffectiveChannelLabel,
  resolveEffectiveChannelClient,
} from "@/features/analytics/lib/channel-display"
import { useAnalyticsScopeStore } from "@/features/analytics/stores/analytics-scope-store"

describe("analytics channel display & scope store", () => {
  beforeEach(() => {
    useAnalyticsScopeStore.setState({
      workspaceId: null,
      inboxId: undefined,
      channelGroup: undefined,
      entrySource: undefined,
      options: { channels: [], bots: [], sources: [] },
      botCountsByInbox: {},
      optionsLoadedForWorkspace: null,
    })
  })

  test("resolves API-bridged Telegram and MAX bots to real channels", () => {
    expect(
      resolveEffectiveChannelClient({
        channel: "api",
        name: "Telegram · Основной бот",
      }),
    ).toBe("telegram")
    expect(
      resolveEffectiveChannelClient({
        channel: "api",
        name: "MAX · Вебинары",
      }),
    ).toBe("max")
    expect(
      resolveEffectiveChannelClient({
        channel: "api",
        name: "Кастомный бот",
        callbackUrl: "https://bot.company.ru/integrations/bridge/max/outbound",
      }),
    ).toBe("max")
    expect(formatEffectiveChannelLabel("telegram")).toBe("Telegram")
    expect(formatEffectiveChannelLabel("max")).toBe("MAX")
  })

  test("coordinates channelGroup and inboxId slices cleanly", () => {
    const store = useAnalyticsScopeStore.getState()
    store.setOptions("ws-1", {
      channels: [
        { channel: "max", label: "MAX", botsCount: 1, totalContacts: 1576 },
        {
          channel: "telegram",
          label: "Telegram",
          botsCount: 1,
          totalContacts: 930,
        },
      ],
      bots: [
        {
          inboxId: "bot-max",
          name: "MAX · Основной бот",
          rawChannel: "api",
          effectiveChannel: "max",
          totalContacts: 1576,
        },
        {
          inboxId: "bot-tg",
          name: "Telegram · Основной бот",
          rawChannel: "api",
          effectiveChannel: "telegram",
          totalContacts: 930,
        },
      ],
      sources: [],
    })

    expect(useAnalyticsScopeStore.getState().botCountsByInbox["bot-max"]).toBe(
      1576,
    )

    useAnalyticsScopeStore.getState().setInboxId("bot-max")
    expect(useAnalyticsScopeStore.getState().inboxId).toBe("bot-max")

    // Switching channel to telegram clears conflicting MAX bot selection
    useAnalyticsScopeStore.getState().setChannelGroup("telegram")
    expect(useAnalyticsScopeStore.getState().channelGroup).toBe("telegram")
    expect(useAnalyticsScopeStore.getState().inboxId).toBeUndefined()

    // Toggle bot on/off
    useAnalyticsScopeStore.getState().toggleInboxId("bot-tg")
    expect(useAnalyticsScopeStore.getState().inboxId).toBe("bot-tg")
    useAnalyticsScopeStore.getState().toggleInboxId("bot-tg")
    expect(useAnalyticsScopeStore.getState().inboxId).toBeUndefined()

    // Reset clears all active slices
    useAnalyticsScopeStore.getState().setEntrySource("cmd:/tg_materials")
    useAnalyticsScopeStore.getState().resetFilters()
    expect(useAnalyticsScopeStore.getState().channelGroup).toBeUndefined()
    expect(useAnalyticsScopeStore.getState().inboxId).toBeUndefined()
    expect(useAnalyticsScopeStore.getState().entrySource).toBeUndefined()
  })
})
