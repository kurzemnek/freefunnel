import { workspaceApiTokenService } from "@chatbotx.io/business"
import { env } from "@/env"
import { AIControlView } from "@/features/ai-control/ai-control-view"
import { toWorkspaceApiTokenDto } from "@/features/workspaces/schema/workspace-token-dto"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"

const TRAILING_SLASH_RE = /\/$/

export default async function WorkspaceAIControlPage(props: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = await resolveGuardedWorkspaceId(
    props.params,
    "superAdmin",
  )

  const tokens = await workspaceApiTokenService.listTokens({ workspaceId })
  const publicBaseUrl = env.NEXT_PUBLIC_BUILDER_URL.replace(
    TRAILING_SLASH_RE,
    "",
  )

  return (
    <AIControlView
      publicBaseUrl={publicBaseUrl}
      tokens={tokens.map(toWorkspaceApiTokenDto)}
      workspaceId={workspaceId}
    />
  )
}
