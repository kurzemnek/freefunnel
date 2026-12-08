// @vitest-environment jsdom

import { type QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { makeQueryClient } from "../../../../../__tests__/query-test-utils"
import {
  useInboxTeams,
  useInvalidateUsers,
  useWorkspaceMembers,
} from "../user-hook"

const { mockListWorkspaceMembers } = vi.hoisted(() => ({
  mockListWorkspaceMembers: vi.fn(),
}))

vi.mock("@/lib/orpc/orpc", () => ({
  client: {
    workspaceMembersAPI: {
      listWorkspaceMembersAuthenticatedAPI: mockListWorkspaceMembers,
    },
  },
}))

function UsersProbe({
  workspaceId = "workspace-1",
  enabled = true,
  onData,
  onError,
  onState,
}: {
  workspaceId?: string
  enabled?: boolean
  onData?: (data: { inboxTeams: unknown; workspaceMembers: unknown }) => void
  onError?: (isError: boolean) => void
  onState?: (state: {
    workspaceMembersIsError: boolean
    workspaceMembersError: unknown
    inboxTeamsIsError: boolean
    inboxTeamsError: unknown
  }) => void
}) {
  const workspaceMembers = useWorkspaceMembers(workspaceId, { enabled })
  const inboxTeams = useInboxTeams(workspaceId, { enabled })
  onData?.({
    workspaceMembers: workspaceMembers.data,
    inboxTeams: inboxTeams.data,
  })
  onError?.(workspaceMembers.isError || inboxTeams.isError)
  onState?.({
    workspaceMembersIsError: workspaceMembers.isError,
    workspaceMembersError: workspaceMembers.error,
    inboxTeamsIsError: inboxTeams.isError,
    inboxTeamsError: inboxTeams.error,
  })
  return null
}

function InvalidateProbe({
  onReady,
  version: _version = 0,
}: {
  onReady: (fn: () => unknown) => void
  version?: number
}) {
  onReady(useInvalidateUsers())
  return null
}

describe("user query hooks (MIT community edition)", () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(() => {
    vi.clearAllMocks()
    mockListWorkspaceMembers.mockResolvedValue({ data: [], pageCount: 1 })
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
    queryClient = makeQueryClient()
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    queryClient.clear()
  })

  test("requests workspace members with unpaginated inputs and returns empty inboxTeams", async () => {
    let data: { inboxTeams: unknown; workspaceMembers: unknown } | undefined
    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <UsersProbe onData={(nextData) => (data = nextData)} />
        </QueryClientProvider>,
      )
    })

    await vi.waitFor(() => {
      expect(mockListWorkspaceMembers).toHaveBeenCalledTimes(1)
    })
    expect(mockListWorkspaceMembers).toHaveBeenCalledWith(
      {
        workspaceId: "workspace-1",
        perPage: 999_999_999,
      },
      expect.anything(),
    )
    expect(data?.inboxTeams).toEqual([])
  })

  test("surfaces a failed workspace member request", async () => {
    let isError = false
    mockListWorkspaceMembers.mockRejectedValue(new Error("members failed"))

    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <UsersProbe onError={(nextIsError) => (isError = nextIsError)} />
        </QueryClientProvider>,
      )
    })

    await vi.waitFor(() => {
      expect(isError).toBe(true)
    })
  })

  test("does not request when disabled", () => {
    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <UsersProbe enabled={false} />
        </QueryClientProvider>,
      )
    })

    expect(mockListWorkspaceMembers).not.toHaveBeenCalled()
  })

  test("invalidates workspace members and keeps invalidator stable", async () => {
    const invalidators: (() => unknown)[] = []
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries")

    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <InvalidateProbe
            onReady={(fn) => invalidators.push(fn)}
            version={1}
          />
        </QueryClientProvider>,
      )
    })
    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <InvalidateProbe
            onReady={(fn) => invalidators.push(fn)}
            version={2}
          />
        </QueryClientProvider>,
      )
    })

    expect(invalidators).toHaveLength(2)
    expect(invalidators[1]).toBe(invalidators[0])

    await act(async () => {
      await invalidators[0]?.()
    })
    expect(invalidateQueries).toHaveBeenCalledTimes(1)
  })
})
