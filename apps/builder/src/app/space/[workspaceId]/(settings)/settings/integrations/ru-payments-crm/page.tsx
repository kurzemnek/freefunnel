import { ruIntegrationService } from "@chatbotx.io/business"
import { and, db, desc, eq, isNull } from "@chatbotx.io/database/client"
import { flowModel, tagModel } from "@chatbotx.io/database/schema"
import { env } from "@/env"
import { RuIntegrationsView } from "@/features/ru-integrations/ru-integrations-view"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"

export const dynamic = "force-dynamic"

const TRAILING_SLASH_RE = /\/$/

export default async function SettingIntegrationRuPaymentsCrmPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = await resolveGuardedWorkspaceId(params, "flows")

  const [rules, events, tags, flows] = await Promise.all([
    ruIntegrationService.listRules(workspaceId),
    ruIntegrationService.listRecentEvents({ workspaceId, limit: 80 }),
    db
      .select({ id: tagModel.id, name: tagModel.name })
      .from(tagModel)
      .where(
        and(eq(tagModel.workspaceId, workspaceId), isNull(tagModel.deletedAt)),
      )
      .orderBy(desc(tagModel.createdAt))
      .limit(200),
    db
      .select({ id: flowModel.id, name: flowModel.name })
      .from(flowModel)
      .where(eq(flowModel.workspaceId, workspaceId))
      .orderBy(desc(flowModel.createdAt))
      .limit(200),
  ])

  const publicBaseUrl = env.NEXT_PUBLIC_BUILDER_URL.replace(
    TRAILING_SLASH_RE,
    "",
  )

  return (
    <RuIntegrationsView
      compact
      events={events}
      flows={flows}
      publicBaseUrl={publicBaseUrl}
      rules={rules}
      tags={tags}
      workspaceId={workspaceId}
    />
  )
}
