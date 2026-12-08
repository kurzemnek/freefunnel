"use client"

import type { FlowSpec } from "@chatbotx.io/flow-config"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@chatbotx.io/ui/components/ui/sheet"
import { cn } from "@chatbotx.io/ui/lib/utils"
import {
  ArrowRightIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  ClockIcon,
  CornerDownRightIcon,
  ExternalLinkIcon,
  Loader2Icon,
  MessageSquareTextIcon,
  RepeatIcon,
  ShieldCheckIcon,
  SmartphoneIcon,
  TagIcon,
  WorkflowIcon,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { installStarterTemplateAction } from "./actions"
import {
  RUSSIAN_STARTER_TEMPLATES,
  type StarterTemplateCategory,
  type StarterTemplateDescriptor,
  type StarterTemplateKey,
} from "./starter-pack"

const CATEGORY_TABS: Record<"all" | StarterTemplateCategory, string> = {
  all: `Все связки (${RUSSIAN_STARTER_TEMPLATES.length})`,
  lead_magnets: "Лид-магниты и Reels",
  webinars_courses: "Вебинары и мини-курсы",
  sales_diagnostics: "Продажи, квизы и дожим",
  retention_nps: "Рефералы и отзывы (NPS)",
}

const FULL_LABEL_NORMALIZATION: Record<string, string> = {
  "Передача в Inbox": "Передача в Диалоги",
  "B2B-квалификация → Inbox": "B2B-квалификация → Диалоги",
}

const CONCISE_CARD_BADGES: Record<string, string> = {
  "Telegram + MAX": "TG + MAX",
  "Проверка подписки": "Подписка",
  "Вебинарный календарь": "Вебинар",
  "Мини-лендинг /p/": "Мини-лендинг",
  "Яндекс Метрика": "Метрика",
  "Контроль прогресса": "Прогресс",
  "Онлайн-школа": "Мини-курс",
  "Домашние задания": "Задания",
  "B2B и услуги": "B2B",
  "Передача в Inbox": "Передача в Диалоги",
  "Квиз в мессенджере": "Квиз",
  "Высокая конверсия": "Конверсия",
  "Возврат выручки": "Возврат",
  "Отработка возражений": "Возражения",
  "Сарафанное радио": "Рефералы",
  "Рост рейтинга 5.0": "Рейтинг 5.0",
  "Перехват негатива": "Фильтр отзывов",
}

function normalizeTemplateLabel(label: string): string {
  return FULL_LABEL_NORMALIZATION[label] ?? label
}

function formatCardBadge(badge: string): string {
  return CONCISE_CARD_BADGES[badge] ?? normalizeTemplateLabel(badge)
}

type InstalledBundleReceipt = {
  templateTitle: string
  flowId: string
  webinarEventId: string | null
  miniLandingSlug: string | null
}

type StepSpec = FlowSpec["steps"][number]

function hasSubscriptionCheckStep(steps: readonly StepSpec[]): boolean {
  for (const step of steps) {
    if (step.type === "checkSubscription") {
      return true
    }
    if (
      step.type === "send" &&
      step.buttons?.some((b) => b.then && hasSubscriptionCheckStep(b.then))
    ) {
      return true
    }
    if (
      step.type === "branch" &&
      (step.cases.some((c) => hasSubscriptionCheckStep(c.then)) ||
        (step.otherwise && hasSubscriptionCheckStep(step.otherwise)))
    ) {
      return true
    }
  }
  return false
}

function formatWaitDuration(duration: number, unit: string): string {
  if (unit === "minutes") {
    return `${duration} мин`
  }
  if (unit === "hours") {
    return `${duration} ч`
  }
  if (unit === "days") {
    return `${duration} дн`
  }
  return `${duration} ${unit}`
}

function StepListPreview({
  steps,
  channelOverride,
  depth = 0,
}: {
  steps: readonly StepSpec[]
  channelOverride?: string
  depth?: number
}) {
  return (
    <div
      className={
        depth > 0 ? "space-y-2.5 border-border border-l pl-3" : "space-y-3"
      }
    >
      {steps.map((step, index) => {
        const key = `${step.type}-${"id" in step && step.id ? step.id : index}`

        if (step.type === "send") {
          return (
            <div className="rounded-lg border bg-card p-3 shadow-2xs" key={key}>
              <div className="mb-1.5 flex items-center gap-1.5 font-medium text-muted-foreground text-xs">
                <MessageSquareTextIcon className="size-3.5 text-primary" />
                Сообщение бота
              </div>
              {step.text && (
                <p className="whitespace-pre-wrap text-foreground text-xs leading-relaxed">
                  {step.text}
                </p>
              )}
              {step.buttons && step.buttons.length > 0 && (
                <div className="mt-2.5 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {step.buttons.map((btn) => (
                      <Badge
                        className="font-normal text-[11px]"
                        key={btn.text}
                        variant="secondary"
                      >
                        [{btn.text}]
                      </Badge>
                    ))}
                  </div>
                  {step.buttons.map(
                    (btn) =>
                      btn.then &&
                      btn.then.length > 0 && (
                        <div
                          className="space-y-1.5 pt-1"
                          key={`branch-${btn.text}`}
                        >
                          <div className="flex items-center gap-1 font-medium text-[11px] text-muted-foreground">
                            <CornerDownRightIcon className="size-3" />
                            При нажатии «{btn.text}»:
                          </div>
                          <StepListPreview
                            channelOverride={channelOverride}
                            depth={depth + 1}
                            steps={btn.then}
                          />
                        </div>
                      ),
                  )}
                </div>
              )}
            </div>
          )
        }

        if (step.type === "wait") {
          return (
            <div
              className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs"
              key={key}
            >
              <ClockIcon className="size-3.5 text-muted-foreground" />
              <span>Пауза перед следующим шагом:</span>
              <span className="font-medium">
                {formatWaitDuration(step.duration, step.unit)}
              </span>
            </div>
          )
        }

        if (step.type === "action") {
          let actionLabel = `Действие: ${step.action}`
          if (
            step.action === "addTags" &&
            "tagNames" in step &&
            step.tagNames?.length
          ) {
            actionLabel = `Присвоить теги: ${step.tagNames.join(", ")}`
          } else if (
            step.action === "removeTags" &&
            "tagNames" in step &&
            step.tagNames?.length
          ) {
            actionLabel = `Снять теги: ${step.tagNames.join(", ")}`
          }
          return (
            <div
              className="flex items-center gap-1.5 rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs"
              key={key}
            >
              <TagIcon className="size-3.5 shrink-0 text-primary" />
              <span className="text-muted-foreground">{actionLabel}</span>
            </div>
          )
        }

        if (step.type === "checkSubscription") {
          const effectiveTg =
            channelOverride?.trim() || step.telegramChannelId || null
          return (
            <div
              className="space-y-2.5 rounded-lg border border-primary/30 bg-primary/[0.03] p-3 dark:bg-primary/[0.06]"
              key={key}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-medium text-xs">
                  <ShieldCheckIcon className="size-4 text-primary" />
                  Проверка подписки на канал
                </div>
                <div className="flex flex-wrap gap-1">
                  {effectiveTg && (
                    <Badge className="font-mono text-[10px]" variant="outline">
                      TG: {effectiveTg}
                    </Badge>
                  )}
                  {step.maxChannelId && (
                    <Badge className="font-mono text-[10px]" variant="outline">
                      MAX: {step.maxChannelId}
                    </Badge>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="space-y-1">
                  <div className="font-medium text-[11px] text-emerald-700 dark:text-emerald-400">
                    Если подписан:
                  </div>
                  <StepListPreview
                    channelOverride={channelOverride}
                    depth={depth + 1}
                    steps={step.onSubscribed}
                  />
                </div>

                {step.onNotSubscribed && step.onNotSubscribed.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-medium text-[11px] text-amber-700 dark:text-amber-400">
                      Если не подписан:
                    </div>
                    <StepListPreview
                      channelOverride={channelOverride}
                      depth={depth + 1}
                      steps={step.onNotSubscribed}
                    />
                  </div>
                )}

                {step.onError && step.onError.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-medium text-[11px] text-muted-foreground">
                      Если API недоступен (резервная ветка):
                    </div>
                    <StepListPreview
                      channelOverride={channelOverride}
                      depth={depth + 1}
                      steps={step.onError}
                    />
                  </div>
                )}
              </div>
            </div>
          )
        }

        if (step.type === "goto") {
          return (
            <div
              className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 text-muted-foreground text-xs"
              key={key}
            >
              <RepeatIcon className="size-3.5" />
              Возврат к шагу «{step.targetId}»
            </div>
          )
        }

        return (
          <div
            className="rounded-md border bg-muted/30 px-2.5 py-1.5 text-muted-foreground text-xs"
            key={key}
          >
            Шаг: {step.type}
          </div>
        )
      })}
    </div>
  )
}

export function TemplatePreviewSheet({
  template,
  open,
  onOpenChange,
  installingKey,
  onInstall,
}: {
  template: StarterTemplateDescriptor | null
  open: boolean
  onOpenChange: (open: boolean) => void
  installingKey: StarterTemplateKey | null
  onInstall: (key: StarterTemplateKey, telegramChannelId?: string) => void
}) {
  const [channelInput, setChannelInput] = useState("")

  const needsChannel = useMemo(
    () =>
      template ? hasSubscriptionCheckStep(template.flowSpec.steps) : false,
    [template],
  )

  const isInstalling = Boolean(template && installingKey === template.key)

  return (
    <Sheet
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setChannelInput("")
        }
        onOpenChange(nextOpen)
      }}
      open={open}
    >
      {template && (
        <SheetContent
          className="w-full overflow-y-auto sm:max-w-xl"
          side="right"
        >
          <SheetHeader className="border-b pb-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {template.badges.map((badge) => (
                <Badge key={badge} variant="secondary">
                  {normalizeTemplateLabel(badge)}
                </Badge>
              ))}
              <span className="text-muted-foreground text-xs">
                · {normalizeTemplateLabel(template.sourceInspiration)}
              </span>
            </div>
            <SheetTitle className="mt-1 text-lg leading-snug">
              {template.title}
            </SheetTitle>
            <SheetDescription className="text-xs leading-relaxed">
              {template.subtitle}
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 space-y-5 px-4 py-2">
            <div className="space-y-2 rounded-lg border bg-muted/30 p-3.5">
              <div className="font-medium text-xs">
                Создаваемые объекты в пространстве
              </div>
              <ul className="space-y-1.5 text-xs">
                <li className="flex items-center gap-2">
                  <WorkflowIcon className="size-3.5 shrink-0 text-primary" />
                  <span>Черновик сценария «{template.flowSpec.name}»</span>
                </li>
                {template.createsWebinarAndLeadForm && (
                  <>
                    <li className="flex items-center gap-2">
                      <CalendarClockIcon className="size-3.5 shrink-0 text-primary" />
                      <span>
                        Эфир в Вебинарном календаре (слоты прогрева и
                        напоминаний)
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <SmartphoneIcon className="size-3.5 shrink-0 text-primary" />
                      <span>
                        Посадочный мини-лендинг /p/webinar-reg-... с целями
                        Метрики
                      </span>
                    </li>
                  </>
                )}
              </ul>
            </div>

            {needsChannel && (
              <div className="space-y-1.5 rounded-lg border p-3.5">
                <Label className="text-xs" htmlFor="tpl-channel-override">
                  Ваш Telegram-канал для проверки подписки (необязательно)
                </Label>
                <Input
                  id="tpl-channel-override"
                  onChange={(e) => setChannelInput(e.target.value)}
                  placeholder="@your_channel или -1001234567890"
                  value={channelInput}
                />
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Если указать сейчас, адрес сразу подставится в узел проверки
                  подписки. Для работы проверки бот должен быть администратором
                  канала.
                </p>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-medium text-sm">Схема шагов и веток</span>
                <Badge variant="outline">
                  FlowSpec v{template.flowSpec.formatVersion}
                </Badge>
              </div>
              <StepListPreview
                channelOverride={channelInput}
                steps={template.flowSpec.steps}
              />
            </div>
          </div>

          <SheetFooter className="border-t sm:flex-row sm:justify-between">
            <Button
              onClick={() => onOpenChange(false)}
              size="sm"
              type="button"
              variant="outline"
            >
              Закрыть
            </Button>
            <Button
              disabled={Boolean(installingKey)}
              onClick={() =>
                onInstall(template.key, channelInput.trim() || undefined)
              }
              size="sm"
              type="button"
            >
              {isInstalling && (
                <Loader2Icon className="mr-1.5 size-4 animate-spin" />
              )}
              Развернуть в пространстве
            </Button>
          </SheetFooter>
        </SheetContent>
      )}
    </Sheet>
  )
}

export function StarterTemplatesBanner({
  workspaceId,
}: {
  workspaceId: string
}) {
  const router = useRouter()
  const [installingKey, setInstallingKey] = useState<StarterTemplateKey | null>(
    null,
  )
  const [previewTemplate, setPreviewTemplate] =
    useState<StarterTemplateDescriptor | null>(null)
  const [installedBundle, setInstalledBundle] =
    useState<InstalledBundleReceipt | null>(null)
  const [activeCategory, setActiveCategory] = useState<
    "all" | StarterTemplateCategory
  >("all")

  const filtered = useMemo(() => {
    if (activeCategory === "all") {
      return RUSSIAN_STARTER_TEMPLATES
    }
    return RUSSIAN_STARTER_TEMPLATES.filter(
      (item) => item.category === activeCategory,
    )
  }, [activeCategory])

  const handleInstall = async (
    templateKey: StarterTemplateKey,
    telegramChannelId?: string,
  ) => {
    setInstallingKey(templateKey)
    try {
      const boundInstall = installStarterTemplateAction.bind(null, workspaceId)
      const res = await boundInstall({
        templateKey,
        telegramChannelId,
      })
      if (res?.serverError || !res?.data) {
        toast.error(res?.serverError ?? "Не удалось развернуть шаблон")
        return
      }

      const descriptor = RUSSIAN_STARTER_TEMPLATES.find(
        (item) => item.key === templateKey,
      )
      setPreviewTemplate(null)

      if (res.data.webinarEventId || res.data.miniLandingSlug) {
        setInstalledBundle({
          templateTitle: descriptor?.title ?? "Вебинарная связка",
          flowId: res.data.flowId,
          webinarEventId: res.data.webinarEventId,
          miniLandingSlug: res.data.miniLandingSlug,
        })
        toast.success(
          "Связка развёрнута: созданы сценарий, вебинар и мини-лендинг",
        )
        return
      }

      toast.success("Сценарий создан и открыт в конструкторе")
      router.push(`/space/${workspaceId}/flows/${res.data.flowId}`)
    } finally {
      setInstallingKey(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {installedBundle && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4 dark:bg-emerald-500/10">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-medium text-emerald-700 text-sm dark:text-emerald-300">
                <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                Связка «{installedBundle.templateTitle}» развёрнута (3 связанных
                объекта)
              </div>
              <p className="text-muted-foreground text-xs">
                Все элементы уже связаны между собой — проверьте тексты
                сценария, дату эфира и посадочную страницу:
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                nativeButton={false}
                render={
                  <Link
                    href={`/space/${workspaceId}/flows/${installedBundle.flowId}`}
                  />
                }
                size="sm"
              >
                <WorkflowIcon className="mr-1.5 size-3.5" />
                Сценарий на холсте
              </Button>
              {installedBundle.webinarEventId && (
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={`/space/${workspaceId}/webinars?eventId=${installedBundle.webinarEventId}`}
                    />
                  }
                  size="sm"
                  variant="outline"
                >
                  <CalendarClockIcon className="mr-1.5 size-3.5" />
                  Вебинар в календаре
                </Button>
              )}
              {installedBundle.miniLandingSlug && (
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={`/p/${installedBundle.miniLandingSlug}`}
                      target="_blank"
                    />
                  }
                  size="sm"
                  variant="outline"
                >
                  <SmartphoneIcon className="mr-1.5 size-3.5" />
                  /p/{installedBundle.miniLandingSlug}
                  <ExternalLinkIcon className="ml-1 size-3" />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {(
          Object.keys(CATEGORY_TABS) as Array<"all" | StarterTemplateCategory>
        ).map((cat) => {
          const isActive = activeCategory === cat
          return (
            <button
              aria-pressed={isActive}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1.5 font-medium text-xs transition-colors",
                isActive
                  ? "bg-foreground text-background shadow-2xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
              key={cat}
              onClick={() => setActiveCategory(cat)}
              type="button"
            >
              {CATEGORY_TABS[cat]}
            </button>
          )
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((tpl) => {
          const isCardInstalling = installingKey === tpl.key
          return (
            <Card
              className="flex flex-col justify-between transition-colors hover:border-foreground/25"
              key={tpl.key}
            >
              <CardHeader
                className="cursor-pointer pb-3"
                onClick={() => setPreviewTemplate(tpl)}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-[11px] text-muted-foreground">
                    {normalizeTemplateLabel(tpl.sourceInspiration)}
                  </span>
                </div>
                <div className="mb-2 flex flex-nowrap items-center gap-1 overflow-hidden">
                  {tpl.badges.map((badge) => (
                    <Badge
                      className="shrink-0 px-2 py-0 text-[11px]"
                      key={badge}
                      variant="secondary"
                    >
                      {formatCardBadge(badge)}
                    </Badge>
                  ))}
                </div>
                <CardTitle className="line-clamp-2 min-h-[2.75rem] text-base leading-snug">
                  {tpl.title}
                </CardTitle>
                <CardDescription className="mt-1 text-xs leading-relaxed">
                  {tpl.subtitle}
                </CardDescription>
              </CardHeader>
              <CardFooter className="flex items-center gap-2 pt-0">
                <Button
                  className="flex-1"
                  onClick={() => setPreviewTemplate(tpl)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Схема шагов
                </Button>
                <Button
                  className="flex-1"
                  disabled={Boolean(installingKey)}
                  onClick={() => handleInstall(tpl.key)}
                  size="sm"
                  type="button"
                >
                  {isCardInstalling ? (
                    <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                  ) : (
                    <ArrowRightIcon className="mr-1.5 size-3.5" />
                  )}
                  Использовать
                </Button>
              </CardFooter>
            </Card>
          )
        })}
      </div>

      <TemplatePreviewSheet
        installingKey={installingKey}
        onInstall={handleInstall}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewTemplate(null)
          }
        }}
        open={Boolean(previewTemplate)}
        template={previewTemplate}
      />
    </div>
  )
}
