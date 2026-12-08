"use client"

import { useSelectedLayoutSegment } from "next/navigation"
import type { ReactNode } from "react"
import { PageHeader } from "@/components/page-header"
import { AIProviderQuickBar } from "@/features/ai-agents/components/ai-provider-quick-bar"
import { AITab } from "@/features/ai-hub/ai-hub-breadcrumb"

export function NoAIIntegrationFound({
  workspaceId,
  knowledgeFilesCount = 0,
  children,
}: {
  workspaceId: string
  knowledgeFilesCount?: number
  children?: ReactNode
}) {
  const activeSegment = useSelectedLayoutSegment()

  if (children && activeSegment && activeSegment !== "ai-agents") {
    return <>{children}</>
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        description="Выберите удобного провайдера ниже — сразу после сохранения API-ключа откроется конструктор системного промпта, работа с Базой знаний и передача диалогов живому оператору."
        title="Подключите LLM-провайдера для запуска ИИ-ассистентов"
      />

      <AITab />

      <AIProviderQuickBar
        summary={{
          openrouterConnected: false,
          deepseekConnected: false,
          openaiConnected: false,
          geminiConnected: false,
          openaiCompatibleCount: 0,
          knowledgeFilesCount,
        }}
        workspaceId={workspaceId}
      />
    </div>
  )
}
