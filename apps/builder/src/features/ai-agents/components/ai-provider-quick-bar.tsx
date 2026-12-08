"use client"

import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import { Card, CardContent } from "@chatbotx.io/ui/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@chatbotx.io/ui/components/ui/collapsible"
import { cn } from "@chatbotx.io/ui/lib/utils"
import {
  BookOpenTextIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  CpuIcon,
  ExternalLinkIcon,
  KeyRoundIcon,
} from "lucide-react"
import Link from "next/link"
import { useState } from "react"

export type AIProviderConnectionSummary = {
  openrouterConnected: boolean
  deepseekConnected: boolean
  openaiConnected: boolean
  geminiConnected: boolean
  openaiCompatibleCount: number
  knowledgeFilesCount: number
}

type AIProviderQuickBarProps = {
  workspaceId: string
  summary: AIProviderConnectionSummary
}

export function AIProviderQuickBar({
  workspaceId,
  summary,
}: AIProviderQuickBarProps) {
  const providers = [
    {
      id: "openrouter",
      shortLabel: "OpenRouter",
      title: "OpenRouter (единый ключ)",
      hint: "DeepSeek, GPT, Gemini, Qwen и другие модели в одном API",
      connected: summary.openrouterConnected,
      href: `/space/${workspaceId}/settings/integrations/openrouter`,
    },
    {
      id: "deepseek",
      shortLabel: "DeepSeek",
      title: "DeepSeek напрямую",
      hint: "Быстрые ответы для диалогов и больших баз знаний",
      connected: summary.deepseekConnected,
      href: `/space/${workspaceId}/settings/integrations/deepseek`,
    },
    {
      id: "openai",
      shortLabel: "OpenAI",
      title: "OpenAI",
      hint: "Прямой ключ platform.openai.com + эмбеддинги базы знаний",
      connected: summary.openaiConnected,
      href: `/space/${workspaceId}/settings/integrations/openai`,
    },
    {
      id: "gemini",
      shortLabel: "Gemini",
      title: "Google Gemini",
      hint: "Прямой ключ Google AI Studio + чтение документов",
      connected: summary.geminiConnected,
      href: `/space/${workspaceId}/settings/integrations/gemini`,
    },
    {
      id: "ru-gateways",
      shortLabel: "Шлюзы РФ / Ollama",
      title: "Шлюзы РФ и локальные модели (VseGPT, AITunnel, Ollama)",
      hint:
        summary.openaiCompatibleCount > 0
          ? `Подключено шлюзов: ${summary.openaiCompatibleCount}`
          : "Оплата российской картой или собственный OpenAI-совместимый сервер",
      connected: summary.openaiCompatibleCount > 0,
      href: `/space/${workspaceId}/settings/integrations/openai-compatible`,
    },
  ]

  const connectedProviders = providers.filter((p) => p.connected)
  const hasAnyConnected = connectedProviders.length > 0
  const [open, setOpen] = useState(!hasAnyConnected)

  return (
    <Collapsible onOpenChange={setOpen} open={open}>
      <Card className="py-0">
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CpuIcon className="size-4 text-primary" />
                <span className="font-semibold text-sm">
                  LLM-провайдеры и База знаний
                </span>
                {hasAnyConnected ? (
                  connectedProviders.map((provider) => (
                    <Badge
                      className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                      key={provider.id}
                      variant="outline"
                    >
                      <CheckCircle2Icon className="mr-1 size-3 text-emerald-600 dark:text-emerald-400" />
                      {provider.shortLabel}
                    </Badge>
                  ))
                ) : (
                  <Badge variant="outline">Ключи не подключены</Badge>
                )}
              </div>
              {!hasAnyConnected && (
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Подключите собственные API-ключи без комиссии платформы,
                  добавьте регламенты или прайс в Базу знаний и настройте
                  ассистента.
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                nativeButton={false}
                render={<Link href={`/space/${workspaceId}/ai-files`} />}
                size="sm"
                variant="secondary"
              >
                <BookOpenTextIcon className="mr-1.5 size-4" />
                База знаний ({summary.knowledgeFilesCount})
              </Button>
              <CollapsibleTrigger
                render={
                  <Button size="sm" type="button" variant="outline">
                    Провайдеры ({connectedProviders.length}/{providers.length})
                    <ChevronDownIcon
                      className={cn(
                        "ml-1.5 size-4 transition-transform duration-200",
                        open && "rotate-180",
                      )}
                    />
                  </Button>
                }
              />
            </div>
          </div>

          <CollapsibleContent>
            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-3">
              {providers.map((item) => (
                <Link
                  className="group flex flex-col justify-between gap-3 rounded-xl border border-border/80 bg-background/60 p-4 transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5 hover:border-primary/45 hover:bg-muted/35 hover:shadow-xs"
                  href={item.href}
                  key={item.id}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-sm leading-snug">
                        {item.title}
                      </span>
                      {item.connected ? (
                        <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <KeyRoundIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      )}
                    </div>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      {item.hint}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <Badge
                      className={cn(
                        "text-[11px]",
                        item.connected &&
                          "border-emerald-500/40 text-emerald-700 dark:text-emerald-300",
                      )}
                      variant="outline"
                    >
                      {item.connected ? "Подключено" : "Настроить ключ"}
                    </Badge>
                    <ExternalLinkIcon className="size-3.5 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100" />
                  </div>
                </Link>
              ))}
            </div>
          </CollapsibleContent>
        </CardContent>
      </Card>
    </Collapsible>
  )
}
