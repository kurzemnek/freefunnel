import type { SelectOption } from "@chatbotx.io/ui/components/form/select-field"
import type { MultiSelectGroup } from "@chatbotx.io/ui/components/ui/sersavan/multi-select"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useTranslations } from "next-intl"
import { useCallback, useMemo } from "react"
import { useWorkspaceId } from "@/hooks/routing"
import { orpc } from "@/lib/orpc/query"
import { maxPerPage } from "@/lib/shared-request"

export const useWorkspaceMembers = (
  workspaceId: string | undefined,
  options?: { enabled?: boolean },
) =>
  useQuery(
    orpc.workspaceMembersAPI.listWorkspaceMembersAuthenticatedAPI.queryOptions({
      input: { workspaceId: workspaceId ?? "", perPage: maxPerPage },
      enabled: Boolean(workspaceId) && (options?.enabled ?? true),
      select: (res) => res.data,
    }),
  )

export const useInboxTeams = (
  _workspaceId: string | undefined,
  _options?: { enabled?: boolean },
) => ({
  data: [] as Array<{ id: string; name: string }>,
  isLoading: false,
  isError: false,
  error: null as Error | null,
})

export const useInvalidateUsers = () => {
  const queryClient = useQueryClient()

  return useCallback(
    () =>
      queryClient.invalidateQueries({
        queryKey:
          orpc.workspaceMembersAPI.listWorkspaceMembersAuthenticatedAPI.key(),
      }),
    [queryClient],
  )
}

export const useContactAssigneeOptions = (props?: {
  autoGroup?: boolean
  includeAll?: boolean
  includeUnassigned?: boolean
  enabled?: boolean
}): SelectOption[] => {
  const {
    autoGroup = true,
    includeAll = false,
    includeUnassigned = false,
  } = props || {}

  const t = useTranslations()
  const workspaceId = useWorkspaceId()
  const { data: workspaceMembers = [] } = useWorkspaceMembers(workspaceId, {
    enabled: props?.enabled,
  })

  return useMemo(() => {
    const result: SelectOption[] = [
      {
        label: t("aiAgent.name"),
        value: "agents",
        children: workspaceMembers.map((v) => ({
          label: v.user?.name ?? "--",
          value: `u_${v.user?.id}`,
        })),
      },
    ]

    if (includeUnassigned) {
      result.unshift({
        label: t("assignAdmin.unAssigned"),
        value: "unassigned",
      })
    }

    if (includeAll) {
      result.unshift({
        label: t("broadcasts.filters.all"),
        value: "all",
      })
    }
    if (autoGroup) {
      return result
    }

    return result
      .flatMap((v) => v.children ?? [])
      .filter(Boolean) as SelectOption[]
  }, [workspaceMembers, autoGroup, includeAll, includeUnassigned, t])
}

export const useContactAssigneeMultiSelectOptions = (): MultiSelectGroup[] => {
  const t = useTranslations()
  const workspaceId = useWorkspaceId()
  const { data: workspaceMembers = [] } = useWorkspaceMembers(workspaceId)
  return useMemo(
    () => [
      {
        heading: t("aiAgent.name"),
        options: workspaceMembers.map((v) => ({
          label: v.user?.name ?? "--",
          value: `u_${v.user?.id}`,
        })),
      },
    ],
    [workspaceMembers, t],
  )
}
