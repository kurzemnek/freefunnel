"use client"

import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@chatbotx.io/ui/components/ui/tabs"
import {
  CheckCircle2Icon,
  Code2Icon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  KeyRoundIcon,
  WorkflowIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import { ManageWorkspaceTokens } from "@/features/workspaces/manage-workspace-tokens"
import type { WorkspaceApiTokenDto } from "@/features/workspaces/schema/workspace-token-dto"

type ClientTab = "claude_code" | "cursor_ide" | "codex_cli" | "rest_curl"

type AIControlViewProps = {
  workspaceId: string
  publicBaseUrl: string
  tokens: WorkspaceApiTokenDto[]
}

const TOKEN_PLACEHOLDER = "<ВСТАВЬТЕ_ТОКЕН_ВОРКСПЕЙСА>"

const MCP_FUNNEL_PLAYBOOKS = [
  {
    id: "lead-magnet-slug",
    title: "Лид-магнит за подписку + /p/slug",
    badge: "Подписка TG / MAX",
    prompt:
      "Через MCP вызови capabilities_get и schemas_flow_spec. Проверь наши подключённые каналы Telegram и MAX, собери и провалидируй (flows_validate) сценарий выдачи PDF-лид-магнита с шагом checkSubscription и тегами сегментации, опубликуй его и создай посадочный мини-лендинг /p/guide с привязкой к этому сценарию.",
  },
  {
    id: "webinar-slot-compression",
    title: "Вебинарная воронка с авто-сжатием окон",
    badge: "Вебинарный календарь",
    prompt:
      "Через MCP создай эфир в Вебинарном календаре (прогрев 10:00–21:00, сервисные напоминания T-24ч, утро эфира, T-60м, T-15м, Старт и пост-дожим с пропуском прошедших слотов для опоздавших). Собери сценарий дожима после эфира на диагностику, привяжи мини-лендинг /p/webinar и верни готовую ссылку под трафик.",
  },
  {
    id: "quiz-qualification-handoff",
    title: "Квиз-квалификация + передача менеджеру",
    titleHint: "B2B / услуги",
    badge: "Квиз → Диалоги",
    prompt:
      "Вызови capabilities_get, создай недостающие пользовательские поля и теги сегментации, затем собери по FlowSpec квиз-квалификацию из 3 быстрых вопросов на кнопках. В финале сохраняй ответы в карточку контакта, ставь тег приоритета и переводи диалог живому менеджеру в раздел «Диалоги».",
  },
  {
    id: "ai-first-line-pricelist",
    title: "ИИ-ассистент первой линии по прайсу",
    badge: "База знаний + оператор",
    prompt:
      "Проверь подключённых LLM-провайдеров и файлы Базы знаний через ai_files_list. Создай ИИ-ассистента первой линии со строгим запретом придумывать цены вне документов и включённым системным инструментом sys:connect_user_to_human при запросе счёта, оплаты или живого специалиста.",
  },
  {
    id: "funnel-conversion-audit",
    title: "Аудит воронки и конверсий",
    badge: "Аналитика узлов",
    prompt:
      "Выгрузи через MCP динамику новых подписчиков, отписок (analytics_blocked_contacts_per_day) и пошаговую воронку прохождения активных сценариев (analytics_flow_stats). Найди узел с максимальной потерей конверсии и предложи точечную правку текста и кнопок.",
  },
] as const

const CODE_CUSTOMIZATION_PLAYBOOKS = [
  {
    id: "whitelabel-brand",
    title: "White-label: свой бренд, логотип и палитра",
    badge: "UI / Темизация",
    prompt:
      "Прочитай руководство docs/freefunnel/customizing-with-ai.md. Адаптируй интерфейс конструктора и публичных мини-лендингов /p/* под наш бренд: обнови название продукта, логотип BrandIcon, favicon и токены цветовой палитры в packages/ui (Light и Dark темы), проверив сборку и тесты.",
  },
  {
    id: "ru-payments-metrika",
    title:
      "Оплаты РФ: ЮKassa / Prodamus / Robokassa → тег + офлайн-конверсия Метрики",
    badge: "Платежи + Метрика",
    prompt:
      "Опираясь на архитектуру из docs/freefunnel/customizing-with-ai.md, добавь защищённый webhook-обработчик входящих уведомлений об оплате (ЮKassa / Prodamus / Robokassa с проверкой подписи): при успешном платеже находи контакт, присваивай тег оплаты, запускай сценарий выдачи продукта и отправляй офлайн-конверсию с сохранённым yclid в Яндекс Метрику.",
  },
  {
    id: "amocrm-bitrix24-sync",
    title: "Двусторонняя интеграция с amoCRM / Битрикс24",
    badge: "CRM-синхронизация",
    prompt:
      "Изучи docs/freefunnel/customizing-with-ai.md и сервисный слой packages/business. Реализуй двустороннюю связку с нашей воронкой amoCRM / Битрикс24: при квалификации контакта в боте создавай или обновляй сделку с UTM/yclid-метками, а при смене этапа сделки в CRM по исходящему вебхуку переводи подписчика на нужный шаг сценария в FreeFunnel.",
  },
  {
    id: "custom-flowspec-step",
    title: "Новый шаг сценария в конструкторе и FlowSpec",
    badge: "FlowSpec + Runtime",
    prompt:
      "По инструкции docs/freefunnel/customizing-with-ai.md добавь новый типизированный шаг сценария одновременно в Zod-схему packages/flow-config (включая компиляцию FlowSpec DSL для MCP-агентов), визуальный редактор узла в apps/builder и обработчик исполнения в воркере с покрытием unit-тестами Vitest.",
  },
] as const

export function AIControlView({
  workspaceId,
  publicBaseUrl,
  tokens,
}: AIControlViewProps) {
  const [activeTab, setActiveTab] = useState<ClientTab>("claude_code")
  const [localToken, setLocalToken] = useState("")
  const [showToken, setShowToken] = useState(false)

  const mcpMessagesUrl = `${publicBaseUrl}/mcp/messages`
  const llmsTxtUrl = `${publicBaseUrl}/llms.txt`
  const effectiveToken = localToken.trim() || TOKEN_PLACEHOLDER

  const snippet = useMemo(() => {
    if (activeTab === "claude_code") {
      return `claude mcp add --transport http freefunnel "${mcpMessagesUrl}" \\
  --header "Authorization: Bearer ${effectiveToken}"`
    }
    if (activeTab === "cursor_ide") {
      return JSON.stringify(
        {
          mcpServers: {
            freefunnel: {
              url: mcpMessagesUrl,
              headers: {
                Authorization: `Bearer ${effectiveToken}`,
              },
            },
          },
        },
        null,
        2,
      )
    }
    if (activeTab === "codex_cli") {
      return `[mcp_servers.freefunnel]
url = "${mcpMessagesUrl}"
http_headers = { "Authorization" = "Bearer ${effectiveToken}" }`
    }
    return `# 1. Карта возможностей для ИИ-агента:
curl -s "${llmsTxtUrl}"

# 2. Проверка каналов, полей, тегов и сценариев воркспейса:
curl -s "${publicBaseUrl}/api/v1/capabilities" \\
  -H "Authorization: Bearer ${effectiveToken}"

# 3. JSON-схема декларативного конструктора сценариев (FlowSpec DSL):
curl -s "${publicBaseUrl}/api/v1/schemas/flow-spec" \\
  -H "Authorization: Bearer ${effectiveToken}"`
  }, [activeTab, effectiveToken, llmsTxtUrl, mcpMessagesUrl, publicBaseUrl])

  const copyText = async (text: string, label: string) => {
    await navigator.clipboard.writeText(text)
    toast.success(`${label} скопирован в буфер обмена`)
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        description="Выпустите токен доступа и подключите Claude Code, Cursor, Antigravity или Codex по протоколу Streamable HTTP MCP. Агент видит подключённые каналы, проверяет и публикует схемы сценариев, создаёт мини-лендинги, вебинары и читает аналитику."
        title="MCP и API: управление пространством через ИИ-агентов"
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="py-0">
          <CardContent className="space-y-1.5 p-5">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <CheckCircle2Icon className="size-4 text-emerald-600 dark:text-emerald-400" />
              Выпустите токен воркспейса
            </div>
            <p className="text-muted-foreground text-xs leading-relaxed">
              Создайте ключ в таблице ниже. Для сборки воронок используйте
              полный доступ, для аналитики и аудита — режим «Только чтение».
            </p>
          </CardContent>
        </Card>

        <Card className="py-0">
          <CardContent className="space-y-1.5 p-5">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <WrenchIcon className="size-4 text-primary" />
              Подставьте ключ и скопируйте конфиг
            </div>
            <p className="text-muted-foreground text-xs leading-relaxed">
              Авторизация передаётся строго через заголовок{" "}
              <code className="rounded bg-muted px-1">
                Authorization: Bearer
              </code>{" "}
              без утечки токена в URL-параметрах.
            </p>
          </CardContent>
        </Card>

        <Card className="py-0">
          <CardContent className="space-y-1.5 p-5">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <WorkflowIcon className="size-4 text-primary" />
              Собирайте воронки или кастомизируйте код
            </div>
            <p className="text-muted-foreground text-xs leading-relaxed">
              Агент проверяет окружение через{" "}
              <code className="rounded bg-muted px-1">capabilities_get</code>,
              валидирует граф в{" "}
              <code className="rounded bg-muted px-1">flows_validate</code> и
              публикует сценарий на холст.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            Ключи доступа пространства (MCP и REST API v1)
          </CardTitle>
          <CardDescription>
            Единый токен подходит для MCP-эндпоинта{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
              {mcpMessagesUrl}
            </code>{" "}
            и всех методов{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
              /api/v1/*
            </code>
            . Храните его в секрете.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ManageWorkspaceTokens
            hideDescription
            tokens={tokens}
            workspaceId={workspaceId}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <CardTitle className="text-lg">
                Подключение ИИ-клиента (Streamable HTTP)
              </CardTitle>
              <CardDescription>
                Эндпоинт MCP:{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  {mcpMessagesUrl}
                </code>{" "}
                · документация агента:{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  {llmsTxtUrl}
                </code>
              </CardDescription>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <Button
                className="text-xs sm:text-sm"
                onClick={() => setActiveTab("claude_code")}
                size="sm"
                type="button"
                variant={activeTab === "claude_code" ? "default" : "outline"}
              >
                Claude Code
              </Button>
              <Button
                className="text-xs sm:text-sm"
                onClick={() => setActiveTab("cursor_ide")}
                size="sm"
                type="button"
                variant={activeTab === "cursor_ide" ? "default" : "outline"}
              >
                Cursor / Antigravity
              </Button>
              <Button
                className="text-xs sm:text-sm"
                onClick={() => setActiveTab("codex_cli")}
                size="sm"
                type="button"
                variant={activeTab === "codex_cli" ? "default" : "outline"}
              >
                Codex
              </Button>
              <Button
                className="text-xs sm:text-sm"
                onClick={() => setActiveTab("rest_curl")}
                size="sm"
                type="button"
                variant={activeTab === "rest_curl" ? "default" : "outline"}
              >
                REST API / curl
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="rounded-lg border bg-muted/25 p-3">
            <Label
              className="flex items-center gap-1.5 text-xs"
              htmlFor="local-mcp-token-preview"
            >
              <KeyRoundIcon className="size-3.5 text-muted-foreground" />
              Подставить токен в команды (локально в браузере)
            </Label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Input
                autoComplete="off"
                className="w-full max-w-xl font-mono text-xs"
                id="local-mcp-token-preview"
                onChange={(e) => setLocalToken(e.target.value)}
                placeholder="Вставьте созданный токен для подстановки в команды..."
                type={showToken ? "text" : "password"}
                value={localToken}
              />
              <Button
                aria-label={showToken ? "Скрыть токен" : "Показать токен"}
                onClick={() => setShowToken((prev) => !prev)}
                size="sm"
                type="button"
                variant="ghost"
              >
                {showToken ? (
                  <EyeOffIcon className="size-4" />
                ) : (
                  <EyeIcon className="size-4" />
                )}
              </Button>
              {localToken && (
                <Button
                  onClick={() => setLocalToken("")}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <XIcon className="mr-1 size-3.5" />
                  Очистить
                </Button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Значение никуда не отправляется и очищается при закрытии вкладки.
            </p>
          </div>

          <div className="relative rounded-lg border bg-muted/50 p-4">
            <pre className="overflow-x-auto font-mono text-xs leading-relaxed">
              {snippet}
            </pre>
            <Button
              className="mt-3"
              onClick={() => copyText(snippet, "Конфиг подключения")}
              size="sm"
              type="button"
              variant="secondary"
            >
              <CopyIcon className="mr-1.5 size-3.5" />
              Скопировать команду
            </Button>
          </div>
        </CardContent>
      </Card>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-semibold text-lg">
            Плейбуки промптов для ИИ-агентов
          </h2>
          <p className="text-muted-foreground text-xs">
            Готовые структурированные задания: от сборки воронок по MCP без кода
            до инженерной доработки исходников платформы под ваши процессы.
          </p>
        </div>

        <Tabs className="gap-4" defaultValue="mcp_funnels">
          <TabsList className="max-w-full overflow-x-auto">
            <TabsTrigger value="mcp_funnels">
              <WorkflowIcon className="size-4" />
              Собрать воронку через MCP (без кода)
            </TabsTrigger>
            <TabsTrigger value="customize_code">
              <Code2Icon className="size-4" />
              Кастомизировать код FreeFunnel под себя (Claude Code / Cursor /
              Codex / Antigravity)
            </TabsTrigger>
          </TabsList>

          <TabsContent value="mcp_funnels">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {MCP_FUNNEL_PLAYBOOKS.map((item) => (
                <Card className="py-0" key={item.id}>
                  <CardContent className="flex h-full flex-col justify-between gap-3 p-5">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-sm">
                          {item.title}
                        </span>
                        <Badge variant="secondary">{item.badge}</Badge>
                      </div>
                      <p className="text-muted-foreground text-xs leading-relaxed">
                        {item.prompt}
                      </p>
                    </div>
                    <div>
                      <Button
                        onClick={() => copyText(item.prompt, "Промпт для MCP")}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <CopyIcon className="mr-1.5 size-3.5" />
                        Скопировать промпт
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent className="space-y-3" value="customize_code">
            <div className="rounded-lg border bg-muted/30 px-3.5 py-2.5 text-muted-foreground text-xs">
              Откройте корень репозитория в Claude Code, Cursor, Codex или
              Antigravity — агент автоматически опирается на архитектурный гид{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">
                docs/freefunnel/customizing-with-ai.md
              </code>
              .
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {CODE_CUSTOMIZATION_PLAYBOOKS.map((item) => (
                <Card className="py-0" key={item.id}>
                  <CardContent className="flex h-full flex-col justify-between gap-3 p-5">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-sm">
                          {item.title}
                        </span>
                        <Badge variant="outline">{item.badge}</Badge>
                      </div>
                      <p className="text-muted-foreground text-xs leading-relaxed">
                        {item.prompt}
                      </p>
                    </div>
                    <div>
                      <Button
                        onClick={() =>
                          copyText(item.prompt, "Инженерный промпт")
                        }
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <CopyIcon className="mr-1.5 size-3.5" />
                        Скопировать задание
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </section>
    </div>
  )
}
