import {
  funnelLeadService,
  inboxService,
  webinarCalendarService,
} from "@chatbotx.io/business"
import { db, desc, eq } from "@chatbotx.io/database/client"
import { flowModel } from "@chatbotx.io/database/schema"
import { env } from "@/env"
import { LeadFormsView } from "@/features/funnel-leads/lead-forms-view"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"

export const dynamic = "force-dynamic"

const TRAILING_SLASH_RE = /\/$/

export default async function WorkspaceLeadFormsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = await resolveGuardedWorkspaceId(params, "flows")

  const [forms, submissions, inboxesRes, flows, webinars] = await Promise.all([
    funnelLeadService.listForms(workspaceId, "embed_form"),
    funnelLeadService.listRecentSubmissions({ workspaceId, limit: 100 }),
    inboxService.listAllConnectedByWorkspace({ workspaceId }),
    db
      .select({ id: flowModel.id, name: flowModel.name })
      .from(flowModel)
      .where(eq(flowModel.workspaceId, workspaceId))
      .orderBy(desc(flowModel.createdAt))
      .limit(100),
    webinarCalendarService.listEvents(workspaceId),
  ])

  const publicBaseUrl = env.NEXT_PUBLIC_BUILDER_URL.replace(
    TRAILING_SLASH_RE,
    "",
  )

  return (
    <LeadFormsView
      flows={flows}
      forms={forms}
      inboxes={inboxesRes.data}
      publicBaseUrl={publicBaseUrl}
      submissions={submissions}
      webinars={webinars}
      workspaceId={workspaceId}
    />
  )
}
