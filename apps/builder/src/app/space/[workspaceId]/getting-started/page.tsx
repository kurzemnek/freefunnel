import { count, db, eq } from "@chatbotx.io/database/client"
import {
  aiAgentModel,
  contactModel,
  flowModel,
  funnelLeadFormModel,
  inboxModel,
  workspaceApiTokenModel,
} from "@chatbotx.io/database/schema"
import { notFound } from "next/navigation"
import { env } from "@/env"
import { GettingStartedView } from "@/features/onboarding/getting-started-view"
import { resolveOnboardingChecklist } from "@/features/onboarding/video-catalog"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"

const TRAILING_SLASH_RE = /\/$/

export default async function GettingStartedPage(props: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = await resolveGuardedWorkspaceId(props.params, "flows")

  const userAndWorkspace = await getCurrentUserAndTargetWorkspace(workspaceId)
  if (!userAndWorkspace) {
    return notFound()
  }

  const isSuperAdmin = hasWorkspacePermission(
    userAndWorkspace.targetWorkspaceMember.permissions,
    "superAdmin",
  )

  const [
    [inboxesRow],
    [flowsRow],
    [formsRow],
    [aiAgentsRow],
    [tokensRow],
    [contactsRow],
  ] = await Promise.all([
    db
      .select({ total: count() })
      .from(inboxModel)
      .where(eq(inboxModel.workspaceId, workspaceId)),
    db
      .select({ total: count() })
      .from(flowModel)
      .where(eq(flowModel.workspaceId, workspaceId)),
    db
      .select({ total: count() })
      .from(funnelLeadFormModel)
      .where(eq(funnelLeadFormModel.workspaceId, workspaceId)),
    db
      .select({ total: count() })
      .from(aiAgentModel)
      .where(eq(aiAgentModel.workspaceId, workspaceId)),
    db
      .select({ total: count() })
      .from(workspaceApiTokenModel)
      .where(eq(workspaceApiTokenModel.workspaceId, workspaceId)),
    db
      .select({ total: count() })
      .from(contactModel)
      .where(eq(contactModel.workspaceId, workspaceId)),
  ])

  const publicBaseUrl = env.NEXT_PUBLIC_BUILDER_URL.replace(
    TRAILING_SLASH_RE,
    "",
  )

  const checklist = resolveOnboardingChecklist(workspaceId, {
    inboxesCount: Number(inboxesRow?.total ?? 0),
    flowsCount: Number(flowsRow?.total ?? 0),
    miniLandingsOrFormsCount: Number(formsRow?.total ?? 0),
    aiAgentsCount: Number(aiAgentsRow?.total ?? 0),
    workspaceTokensCount: Number(tokensRow?.total ?? 0),
    contactsCount: Number(contactsRow?.total ?? 0),
  })

  return (
    <GettingStartedView
      checklist={checklist}
      isSuperAdmin={isSuperAdmin}
      publicBaseUrl={publicBaseUrl}
      workspaceId={workspaceId}
    />
  )
}
