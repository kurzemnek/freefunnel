import { inboxTeamService, workspaceMemberService } from "@chatbotx.io/business"
import {
  InboxTeamsView,
  type InboxTeamViewItem,
  type WorkspaceMemberOption,
} from "@/features/inbox-teams/inbox-teams-view"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"

export default async function SettingsInboxTeamsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = await resolveGuardedWorkspaceId(params, "superAdmin")

  const [rawTeams, rawMembers] = await Promise.all([
    inboxTeamService.listByWorkspace({ workspaceId }),
    workspaceMemberService.listByWorkspaceId({ workspaceId }),
  ])

  const seenUserIds = new Set<string>()
  const workspaceMembers: WorkspaceMemberOption[] = []
  for (const member of rawMembers) {
    if (seenUserIds.has(member.userId)) {
      continue
    }
    seenUserIds.add(member.userId)
    workspaceMembers.push({
      userId: member.userId,
      name: member.user.name,
      email: member.user.email,
      role: member.role,
    })
  }

  const teams: InboxTeamViewItem[] = rawTeams.map((team) => ({
    id: team.id,
    name: team.name,
    createdAt: team.createdAt.toISOString(),
    members: team.inboxTeamMembers.map((member) => ({
      userId: member.userId,
      name: member.user.name,
      email: member.user.email,
    })),
  }))

  return (
    <InboxTeamsView
      teams={teams}
      workspaceId={workspaceId}
      workspaceMembers={workspaceMembers}
    />
  )
}
