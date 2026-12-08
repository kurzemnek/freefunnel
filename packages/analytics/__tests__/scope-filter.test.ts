import { describe, expect, test } from "vitest"
import {
  buildContactIdFilterClause,
  buildConversationIdFilterClause,
  buildScopedContactIdsSubquery,
  hasAnalyticsScopeFilter,
} from "../src/repositories/postgres/scope-filter"
import { timeRangeQuerySchema } from "../src/schemas/common"

function collectUndefinedChunks(node: unknown): number {
  if (!node || typeof node !== "object") {
    return 0
  }
  const obj = node as { queryChunks?: unknown[]; value?: unknown }
  let count = 0
  if (Array.isArray(obj.value) && obj.value.some((v) => v === undefined)) {
    count += 1
  }
  if (Array.isArray(obj.queryChunks)) {
    for (const child of obj.queryChunks) {
      if (child === undefined) {
        count += 1
      } else {
        count += collectUndefinedChunks(child)
      }
    }
  }
  return count
}

describe("analytics scope filter helpers", () => {
  test("hasAnalyticsScopeFilter is false when no slice filters are set", () => {
    expect(hasAnalyticsScopeFilter({})).toBe(false)
    expect(
      buildScopedContactIdsSubquery({
        workspaceId: "11756075713216512",
      }),
    ).toBeNull()
  })

  test("hasAnalyticsScopeFilter is true for inboxId, channelGroup, or entrySource", () => {
    expect(hasAnalyticsScopeFilter({ inboxId: "11756075713871872" })).toBe(true)
    expect(hasAnalyticsScopeFilter({ channelGroup: "telegram" })).toBe(true)
    expect(hasAnalyticsScopeFilter({ entrySource: "cmd:/max_materials" })).toBe(
      true,
    )
  })

  test("builds parameterized SQL clauses with zero undefined template chunks", () => {
    const contactClause = buildContactIdFilterClause({
      workspaceId: "11756075713216512",
      inboxId: "11756075713871872",
      channelGroup: "telegram",
      entrySource: "cmd:/tg_materials",
    })
    const convClause = buildConversationIdFilterClause({
      workspaceId: "11756075713216512",
      channelGroup: "max",
    })

    expect(collectUndefinedChunks(contactClause)).toBe(0)
    expect(collectUndefinedChunks(convClause)).toBe(0)
  })

  test("timeRangeQuerySchema accepts optional inboxId, channelGroup, and entrySource", () => {
    const parsed = timeRangeQuerySchema.parse({
      workspaceId: "11756075713216512",
      from: "2026-11-01T00:00:00.000Z",
      to: "2026-12-06T23:59:59.999Z",
      timezone: "Europe/Moscow",
      inboxId: "11756075713871872",
      channelGroup: "telegram",
      entrySource: "cmd:/tg_materials",
    })

    expect(parsed.inboxId).toBe("11756075713871872")
    expect(parsed.channelGroup).toBe("telegram")
    expect(parsed.entrySource).toBe("cmd:/tg_materials")
  })
})
