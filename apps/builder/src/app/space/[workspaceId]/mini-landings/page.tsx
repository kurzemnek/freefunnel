import {
  funnelLeadService,
  inboxService,
  webinarCalendarService,
} from "@chatbotx.io/business"
import { db, desc, eq } from "@chatbotx.io/database/client"
import { flowModel } from "@chatbotx.io/database/schema"
import { env } from "@/env"
import { MiniLandingsView } from "@/features/mini-landings/mini-landings-view"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"

export const dynamic = "force-dynamic"

const TRAILING_SLASH_RE = /\/$/

export default async function WorkspaceMiniLandingsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = await resolveGuardedWorkspaceId(params, "flows")

  const [landings, submissions, inboxesRes, flows, webinars, userAndWorkspace] =
    await Promise.all([
      funnelLeadService.listForms(workspaceId, "mini_landing"),
      funnelLeadService.listRecentSubmissions({ workspaceId, limit: 100 }),
      inboxService.listAllConnectedByWorkspace({ workspaceId }),
      db
        .select({ id: flowModel.id, name: flowModel.name })
        .from(flowModel)
        .where(eq(flowModel.workspaceId, workspaceId))
        .orderBy(desc(flowModel.createdAt))
        .limit(100),
      webinarCalendarService.listEvents(workspaceId),
      getCurrentUserAndTargetWorkspace(workspaceId),
    ])

  const isSuperAdmin = userAndWorkspace
    ? hasWorkspacePermission(
        userAndWorkspace.targetWorkspaceMember.permissions,
        "superAdmin",
      )
    : false

  const publicBaseUrl = env.NEXT_PUBLIC_BUILDER_URL.replace(
    TRAILING_SLASH_RE,
    "",
  )

  return (
    <MiniLandingsView
      canEditCustomCode={isSuperAdmin}
      flows={flows}
      inboxes={inboxesRes.data}
      landings={landings}
      publicBaseUrl={publicBaseUrl}
      submissions={submissions}
      webinars={webinars}
      workspaceId={workspaceId}
    />
  )
}
