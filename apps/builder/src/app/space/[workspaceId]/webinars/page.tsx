import { inboxService, webinarCalendarService } from "@chatbotx.io/business"
import { WebinarsView } from "@/features/webinar-calendar/webinars-view"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"

export const dynamic = "force-dynamic"

export default async function WorkspaceWebinarsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = await resolveGuardedWorkspaceId(params, "flows")

  const [events, inboxesRes] = await Promise.all([
    webinarCalendarService.listEvents(workspaceId),
    inboxService.listAllConnectedByWorkspace({ workspaceId }),
  ])

  return (
    <WebinarsView
      events={events}
      inboxes={inboxesRes.data}
      workspaceId={workspaceId}
    />
  )
}
