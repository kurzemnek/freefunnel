"use client"

import { create } from "zustand"
import type { AnalyticsBreakdownResponse } from "../schema/breakdown"

export type AnalyticsScopeOptions = AnalyticsBreakdownResponse["options"]

type AnalyticsScopeState = {
  workspaceId: string | null
  inboxId?: string
  channelGroup?: string
  entrySource?: string
  options: AnalyticsScopeOptions
  botCountsByInbox: Record<string, number>
  optionsLoadedForWorkspace: string | null

  ensureWorkspace: (workspaceId: string) => void
  hydrateFromUrlOnce: (workspaceId: string) => void
  setInboxId: (inboxId?: string) => void
  toggleInboxId: (inboxId: string) => void
  setChannelGroup: (channelGroup?: string) => void
  setEntrySource: (entrySource?: string) => void
  resetFilters: () => void
  setOptions: (workspaceId: string, options: AnalyticsScopeOptions) => void
}

const EMPTY_OPTIONS: AnalyticsScopeOptions = {
  channels: [],
  bots: [],
  sources: [],
}

function syncUrlParams(next: {
  inboxId?: string
  channelGroup?: string
  entrySource?: string
}) {
  if (typeof window === "undefined") {
    return
  }
  try {
    const url = new URL(window.location.href)
    if (next.channelGroup) {
      url.searchParams.set("channel", next.channelGroup)
    } else {
      url.searchParams.delete("channel")
    }
    if (next.inboxId) {
      url.searchParams.set("bot", next.inboxId)
    } else {
      url.searchParams.delete("bot")
    }
    if (next.entrySource) {
      url.searchParams.set("source", next.entrySource)
    } else {
      url.searchParams.delete("source")
    }
    window.history.replaceState(window.history.state, "", url.toString())
  } catch {
    // Ignore URL sync errors in non-browser/test environments
  }
}

export const useAnalyticsScopeStore = create<AnalyticsScopeState>(
  (set, get) => ({
    workspaceId: null,
    inboxId: undefined,
    channelGroup: undefined,
    entrySource: undefined,
    options: EMPTY_OPTIONS,
    botCountsByInbox: {},
    optionsLoadedForWorkspace: null,

    ensureWorkspace: (workspaceId: string) => {
      const current = get().workspaceId
      if (current === workspaceId) {
        return
      }
      set({
        workspaceId,
        inboxId: undefined,
        channelGroup: undefined,
        entrySource: undefined,
        options: EMPTY_OPTIONS,
        botCountsByInbox: {},
        optionsLoadedForWorkspace: null,
      })
    },

    hydrateFromUrlOnce: (workspaceId: string) => {
      const state = get()
      if (state.workspaceId !== workspaceId) {
        state.ensureWorkspace(workspaceId)
      }
      if (typeof window === "undefined") {
        return
      }
      try {
        const params = new URLSearchParams(window.location.search)
        const channelGroup = params.get("channel")?.trim() || undefined
        const inboxId = params.get("bot")?.trim() || undefined
        const entrySource = params.get("source")?.trim() || undefined
        if (channelGroup || inboxId || entrySource) {
          set({
            workspaceId,
            channelGroup,
            inboxId,
            entrySource,
          })
        }
      } catch {
        // Ignore in test DOM without valid window.location
      }
    },

    setInboxId: (inboxId?: string) => {
      const { options, channelGroup, entrySource } = get()
      let nextChannel = channelGroup
      if (inboxId && nextChannel) {
        const matchedBot = options.bots.find((b) => b.inboxId === inboxId)
        if (matchedBot && matchedBot.effectiveChannel !== nextChannel) {
          nextChannel = undefined
        }
      }
      set({ inboxId, channelGroup: nextChannel })
      syncUrlParams({ inboxId, channelGroup: nextChannel, entrySource })
    },

    toggleInboxId: (inboxId: string) => {
      const current = get().inboxId
      get().setInboxId(current === inboxId ? undefined : inboxId)
    },

    setChannelGroup: (channelGroup?: string) => {
      const { inboxId, options, entrySource } = get()
      let nextInboxId = inboxId
      if (channelGroup && nextInboxId) {
        const matchedBot = options.bots.find((b) => b.inboxId === nextInboxId)
        if (matchedBot && matchedBot.effectiveChannel !== channelGroup) {
          nextInboxId = undefined
        }
      }
      set({ channelGroup, inboxId: nextInboxId })
      syncUrlParams({ inboxId: nextInboxId, channelGroup, entrySource })
    },

    setEntrySource: (entrySource?: string) => {
      const { inboxId, channelGroup } = get()
      set({ entrySource })
      syncUrlParams({ inboxId, channelGroup, entrySource })
    },

    resetFilters: () => {
      set({
        inboxId: undefined,
        channelGroup: undefined,
        entrySource: undefined,
      })
      syncUrlParams({})
    },

    setOptions: (workspaceId: string, options: AnalyticsScopeOptions) => {
      const counts: Record<string, number> = {}
      for (const bot of options.bots) {
        counts[bot.inboxId] = bot.totalContacts
      }
      set({
        workspaceId,
        options,
        botCountsByInbox: counts,
        optionsLoadedForWorkspace: workspaceId,
      })
    },
  }),
)
