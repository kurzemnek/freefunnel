import { afterEach, describe, expect, test, vi } from "vitest"

const send = vi.hoisted(() => ({
  workspace: vi.fn(),
  member: vi.fn(),
  revoke: vi.fn(),
  guest: vi.fn(),
}))
vi.mock("@chatbotx.io/partysocket-config", () => ({
  broadcastToWorkspaceParty: send.workspace,
  sendToWorkspaceMember: send.member,
  revokeWorkspaceMemberConnections: send.revoke,
  broadcastToGuestParty: send.guest,
}))
vi.mock("../src/platform/settings", () => ({
  resolveTenantSettings: async () => ({ wsUrl: "https://public.example/ws/" }),
  resolveBroadcastSecret: () => "a".repeat(32),
}))
vi.mock("../src/integration-context/keys", () => ({
  integrationContextEnv: () => ({
    REALTIME_INTERNAL_URL: process.env.REALTIME_INTERNAL_URL,
  }),
}))

import {
  broadcastToGuestParty,
  broadcastToWorkspaceParty,
  revokeWorkspaceMemberConnections,
  sendToWorkspaceMember,
} from "../src/platform/realtime-broadcast"

afterEach(() => vi.unstubAllEnvs())

describe.each([
  [undefined, "https://public.example/ws/"],
  ["http://realtime:1999", "http://realtime:1999"],
] as const)("realtime routing with internal URL %s", (internalUrl, expectedUrl) => {
  test("preserves the workspace, member and guest identities and shared secret", async () => {
    vi.stubEnv("REALTIME_INTERNAL_URL", internalUrl)
    const target = { url: expectedUrl, secret: "a".repeat(32) }
    const event = {
      eventType: "messageCreated",
      data: { id: "message-1" },
    } as const

    await broadcastToWorkspaceParty("workspace-1", event)
    expect(send.workspace).toHaveBeenCalledWith(target, "workspace-1", event)
    await sendToWorkspaceMember(
      { workspaceId: "workspace-1", userId: "user-1" },
      event,
    )
    expect(send.member).toHaveBeenCalledWith(
      target,
      "workspace-1",
      "user-1",
      event,
    )
    await revokeWorkspaceMemberConnections({
      workspaceId: "workspace-1",
      userId: "user-1",
    })
    expect(send.revoke).toHaveBeenCalledWith(target, "workspace-1", "user-1")
    await broadcastToGuestParty(
      { workspaceId: "workspace-1", guestConversationId: "guest-1" },
      event,
    )
    expect(send.guest).toHaveBeenCalledWith(target, "guest-1", event)
  })
})
