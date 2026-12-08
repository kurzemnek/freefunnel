// @vitest-environment node

import { beforeEach, describe, expect, test, vi } from "vitest"

const {
  mockAddMembers,
  mockCreate,
  mockDelete,
  mockListUserIdsByTeamId,
  mockRemoveMembersByUserIds,
  mockRevalidatePath,
  mockUpdate,
} = vi.hoisted(() => ({
  mockAddMembers: vi.fn(),
  mockCreate: vi.fn(),
  mockDelete: vi.fn(),
  mockListUserIdsByTeamId: vi.fn(),
  mockRemoveMembersByUserIds: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockUpdate: vi.fn(),
}))

vi.mock("@/lib/safe-action", () => {
  const chain: Record<string, unknown> = {}
  chain.bindArgsSchemas = () => chain
  chain.inputSchema = () => chain
  chain.action = (fn: unknown) => fn
  return {
    workspaceActionClient: chain,
  }
})

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}))

vi.mock("@chatbotx.io/business", () => ({
  inboxTeamService: {
    addMembers: mockAddMembers,
    create: mockCreate,
    delete: mockDelete,
    listUserIdsByTeamId: mockListUserIdsByTeamId,
    removeMembersByUserIds: mockRemoveMembersByUserIds,
    update: mockUpdate,
  },
}))

const { createInboxTeamAction, deleteInboxTeamAction, updateInboxTeamAction } =
  await import("../src/features/inbox-teams/actions")

const WORKSPACE_ID = "11756075713216512"

describe("inbox-teams server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCreate.mockResolvedValue({ id: "team-1" })
    mockUpdate.mockResolvedValue({ id: "team-1" })
    mockDelete.mockResolvedValue(undefined)
  })

  test("rejects non-superAdmin workspace members", async () => {
    await expect(
      (createInboxTeamAction as (props: unknown) => Promise<unknown>)({
        ctx: { workspaceMemberPermissions: { superAdmin: false } },
        bindArgsParsedInputs: [WORKSPACE_ID],
        parsedInput: { name: "Отдел продаж", userIds: ["u-1"] },
      }),
    ).rejects.toThrow("Недостаточно прав для управления командами диалогов.")

    expect(mockCreate).not.toHaveBeenCalled()
  })

  test("creates a team with deduplicated member userIds and revalidates path", async () => {
    const res = await (
      createInboxTeamAction as (props: unknown) => Promise<unknown>
    )({
      ctx: { workspaceMemberPermissions: { superAdmin: true } },
      bindArgsParsedInputs: [WORKSPACE_ID],
      parsedInput: { name: "Отдел продаж", userIds: ["u-1", "u-1", "u-2"] },
    })

    expect(res).toEqual({ id: "team-1" })
    expect(mockCreate).toHaveBeenCalledWith({
      workspaceId: WORKSPACE_ID,
      data: { name: "Отдел продаж", userIds: ["u-1", "u-2"] },
    })
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      `/space/${WORKSPACE_ID}/settings/inbox-teams`,
    )
  })

  test("updates name and syncs added/removed members cleanly", async () => {
    mockListUserIdsByTeamId.mockResolvedValue(["u-1", "u-2"])

    await (updateInboxTeamAction as (props: unknown) => Promise<unknown>)({
      ctx: { workspaceMemberPermissions: { superAdmin: true } },
      bindArgsParsedInputs: [WORKSPACE_ID],
      parsedInput: {
        inboxTeamId: "team-1",
        name: "Первая линия",
        userIds: ["u-2", "u-3"],
      },
    })

    expect(mockUpdate).toHaveBeenCalledWith(
      { workspaceId: WORKSPACE_ID, inboxTeamId: "team-1" },
      { name: "Первая линия" },
    )
    expect(mockAddMembers).toHaveBeenCalledWith(
      { workspaceId: WORKSPACE_ID, inboxTeamId: "team-1" },
      ["u-3"],
    )
    expect(mockRemoveMembersByUserIds).toHaveBeenCalledWith(
      { workspaceId: WORKSPACE_ID, inboxTeamId: "team-1" },
      ["u-1"],
    )
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      `/space/${WORKSPACE_ID}/settings/inbox-teams`,
    )
  })

  test("deletes team and revalidates path", async () => {
    await (deleteInboxTeamAction as (props: unknown) => Promise<unknown>)({
      ctx: { workspaceMemberPermissions: { superAdmin: true } },
      bindArgsParsedInputs: [WORKSPACE_ID],
      parsedInput: { inboxTeamId: "team-1" },
    })

    expect(mockDelete).toHaveBeenCalledWith({
      workspaceId: WORKSPACE_ID,
      ids: ["team-1"],
    })
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      `/space/${WORKSPACE_ID}/settings/inbox-teams`,
    )
  })
})
