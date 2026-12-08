import { count, db, eq } from "@chatbotx.io/database/client"
import { aiFileModel } from "@chatbotx.io/database/schema"
import type { ReactNode } from "react"
import { AIToolsStoreProvider } from "@/features/ai-tools/provider/ai-tools-store-context"

import { NoAIIntegrationFound } from "@/features/integrations/components/no-ai-integration-found"
import { hasAIIntegration } from "@/features/integrations/queries/get-ai-integrations"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"

export default async function AILayout({
  params,
  children,
}: {
  params: Promise<{ workspaceId: string }>
  children: ReactNode
}) {
  const workspaceId = await resolveGuardedWorkspaceId(params, "flows")

  const hasAIIntegrationResult = await hasAIIntegration(workspaceId)
  if (!hasAIIntegrationResult) {
    const [filesRow] = await db
      .select({ total: count() })
      .from(aiFileModel)
      .where(eq(aiFileModel.workspaceId, workspaceId))

    return (
      <AIToolsStoreProvider workspaceId={workspaceId}>
        <NoAIIntegrationFound
          knowledgeFilesCount={Number(filesRow?.total ?? 0)}
          workspaceId={workspaceId}
        >
          {children}
        </NoAIIntegrationFound>
      </AIToolsStoreProvider>
    )
  }

  return (
    <AIToolsStoreProvider workspaceId={workspaceId}>
      {children}
    </AIToolsStoreProvider>
  )
}
