import { workspaceService } from "@chatbotx.io/business"
import { count, db, eq } from "@chatbotx.io/database/client"
import { aiFileModel, integrationModel } from "@chatbotx.io/database/schema"
import { getIdFromParams } from "@chatbotx.io/utils"
import { notFound } from "next/navigation"
import type { SearchParams } from "nuqs/server"
import { Suspense } from "react"
import { AIAgentsTable } from "@/features/ai-agents/ai-agent-table"
import { AIProviderQuickBar } from "@/features/ai-agents/components/ai-provider-quick-bar"
import { listAIAgents } from "@/features/ai-agents/queries"
import { listAIAgentsRequest } from "@/features/ai-agents/schema/query"
import { AITab } from "@/features/ai-hub/ai-hub-breadcrumb"
import { listIntegrationOpenaiCompatible } from "@/features/integration-openai-compatible/queries"

type AIAgentsPageProps = {
  params: Promise<{ workspaceId: string }>
  searchParams: Promise<SearchParams>
}

export default async function AIAgentsPage(props: AIAgentsPageProps) {
  const workspaceId = getIdFromParams(await props.params, "workspaceId")
  if (!workspaceId) {
    return notFound()
  }

  const searchParams = await props.searchParams

  const [integrations, [filesRow], openaiCompatibleIntegrations] =
    await Promise.all([
      db
        .select({ integrationType: integrationModel.integrationType })
        .from(integrationModel)
        .where(eq(integrationModel.workspaceId, workspaceId)),
      db
        .select({ total: count() })
        .from(aiFileModel)
        .where(eq(aiFileModel.workspaceId, workspaceId)),
      listIntegrationOpenaiCompatible({ workspaceId }),
    ])

  const connectedTypes = new Set(integrations.map((r) => r.integrationType))

  const aiAgentPromises = Promise.all([
    listAIAgents({
      workspaceId,
      ...listAIAgentsRequest.parse(searchParams),
    }),
    Promise.resolve(openaiCompatibleIntegrations),
    workspaceService.findById({ id: workspaceId }),
  ])

  return (
    <div className="space-y-6">
      <AITab />

      <AIProviderQuickBar
        summary={{
          openrouterConnected: connectedTypes.has("openrouter"),
          deepseekConnected: connectedTypes.has("deepseek"),
          openaiConnected: connectedTypes.has("openai"),
          geminiConnected: connectedTypes.has("gemini"),
          openaiCompatibleCount: openaiCompatibleIntegrations.length,
          knowledgeFilesCount: Number(filesRow?.total ?? 0),
        }}
        workspaceId={workspaceId}
      />

      <Suspense>
        <AIAgentsTable promises={aiAgentPromises} workspaceId={workspaceId} />
      </Suspense>
    </div>
  )
}
