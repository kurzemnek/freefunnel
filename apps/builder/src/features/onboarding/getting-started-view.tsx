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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chatbotx.io/ui/components/ui/dialog"
import { cn } from "@chatbotx.io/ui/lib/utils"
import {
  ArrowRightIcon,
  BookOpenIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  CircleIcon,
  CopyIcon,
  ExternalLinkIcon,
  LockIcon,
  PlayCircleIcon,
  TerminalIcon,
} from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import {
  ONBOARDING_VIDEO_LESSONS,
  type OnboardingChecklistItem,
  type OnboardingVideoCategory,
  type OnboardingVideoLesson,
} from "./video-catalog"

type GettingStartedViewProps = {
  workspaceId: string
  publicBaseUrl: string
  checklist: OnboardingChecklistItem[]
  isSuperAdmin?: boolean
}

const VIDEO_EXT_RE = /\.[^/.]+$/

function parseTimecodeSeconds(tc: string): number {
  const parts = tc.split(":").map((n) => Number.parseInt(n, 10))
  if (parts.some((n) => Number.isNaN(n))) {
    return 0
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2]
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1]
  }
  return parts[0] ?? 0
}

const CATEGORY_LABELS: Record<"all" | OnboardingVideoCategory, string> = {
  all: "Все разборы (8)",
  quickstart: "Быстрый старт",
  traffic: "Трафик и Метрика",
  ai_and_funnels: "ИИ, вебинары и MCP",
}

function isOwnerOnlyDestination(hrefOrSegment: string): boolean {
  return (
    hrefOrSegment.startsWith("/channels/create") ||
    hrefOrSegment.includes("/settings/") ||
    hrefOrSegment.startsWith("settings/") ||
    hrefOrSegment.endsWith("/ai-control") ||
    hrefOrSegment === "ai-control"
  )
}

function resolveLessonHref(workspaceId: string, actionSegment: string): string {
  return actionSegment.startsWith("/")
    ? `${actionSegment}?workspaceId=${workspaceId}`
    : `/space/${workspaceId}/${actionSegment}`
}

function ChecklistStepIcon({
  completed,
  isActiveNext,
  stepNumber,
}: {
  completed: boolean
  isActiveNext: boolean
  stepNumber: number
}) {
  if (completed) {
    return (
      <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
    )
  }
  if (isActiveNext) {
    return (
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-[11px] text-primary-foreground">
        {stepNumber}
      </span>
    )
  }
  return <CircleIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
}

export function GettingStartedView({
  workspaceId,
  publicBaseUrl,
  checklist,
  isSuperAdmin = false,
}: GettingStartedViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<
    "all" | OnboardingVideoCategory
  >("all")
  const [activeLesson, setActiveLesson] =
    useState<OnboardingVideoLesson | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  const handleSeekTimecode = (tc: string) => {
    const el = videoRef.current
    if (!el) {
      return
    }
    el.currentTime = parseTimecodeSeconds(tc)
    el.play().catch(() => undefined)
  }

  const completedCount = useMemo(
    () => checklist.filter((item) => item.completed).length,
    [checklist],
  )
  const progressPercent = Math.round((completedCount / checklist.length) * 100)

  const firstIncompleteStepId = useMemo(
    () => checklist.find((item) => !item.completed)?.id ?? null,
    [checklist],
  )

  const filteredLessons = useMemo(() => {
    if (selectedCategory === "all") {
      return ONBOARDING_VIDEO_LESSONS
    }
    return ONBOARDING_VIDEO_LESSONS.filter(
      (lesson) => lesson.category === selectedCategory,
    )
  }, [selectedCategory])

  const agentBootstrapPrompt = useMemo(
    () =>
      `Подключись к нашему серверу FreeFunnel (${publicBaseUrl}) по MCP или REST API (инструкция: ${publicBaseUrl}/llms.txt). Выпусти или используй токен из раздела «MCP и API», проверь подключённые каналы через capabilities_get, разверни воронку под нашу задачу и создай мини-лендинг /p/... для приёма трафика.`,
    [publicBaseUrl],
  )

  const handleCopyPrompt = async () => {
    await navigator.clipboard.writeText(agentBootstrapPrompt)
    toast.success("Промпт для ИИ-агента скопирован")
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        actions={
          <>
            <Button
              nativeButton={false}
              render={<Link href={`/space/${workspaceId}/templates`} />}
              size="sm"
            >
              Готовые связки (10)
            </Button>
            {isSuperAdmin ? (
              <Button
                nativeButton={false}
                render={<Link href={`/space/${workspaceId}/ai-control`} />}
                size="sm"
                variant="outline"
              >
                <TerminalIcon className="mr-1.5 size-4" />
                MCP и API
              </Button>
            ) : (
              <Badge
                className="h-8 px-2.5 text-muted-foreground"
                variant="outline"
              >
                <LockIcon className="mr-1.5 size-3.5" />
                MCP: доступно владельцу воркспейса
              </Badge>
            )}
          </>
        }
        description="Пройдите 5 коротких шагов вручную или поручите сборку своему ИИ-агенту (Claude Code, Cursor, Codex) по протоколу MCP — он сам создаст сценарий, подключит проверку подписки и выдаст готовую ссылку мини-лендинга для трафика."
        title="С чего начать: от чистого пространства до первых лидов в боте"
      />

      <Card className="py-0">
        <CardContent className="space-y-4 p-5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                Выполнено {completedCount} из {checklist.length} шагов
              </span>
              <span className="font-medium text-foreground tabular-nums">
                {progressPercent}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${Math.max(progressPercent, 6)}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-muted/40 p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-medium text-sm">
                  <TerminalIcon className="size-4 text-primary" />
                  Быстрый старт через Claude Code, Cursor или Codex:
                </div>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Скопируйте готовое поручение для ИИ-клиента — он изучит
                  возможности FreeFunnel и соберёт схему сценария без ручной
                  вёрстки узлов.
                </p>
              </div>
              <Button
                className="shrink-0"
                onClick={handleCopyPrompt}
                size="sm"
                type="button"
                variant="secondary"
              >
                <CopyIcon className="mr-1.5 size-3.5" />
                Скопировать задачу для ИИ
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-lg">
            Чек-лист готовности воркспейса
          </h2>
          <span className="text-muted-foreground text-xs">
            Статусы обновляются автоматически
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {checklist.map((item) => {
            const isActiveNext = item.id === firstIncompleteStepId
            const primaryRestricted =
              !isSuperAdmin && isOwnerOnlyDestination(item.primaryHref)
            const secondaryRestricted = Boolean(
              item.secondaryHref &&
                !isSuperAdmin &&
                isOwnerOnlyDestination(item.secondaryHref),
            )

            return (
              <Card
                className={cn(
                  "py-0 transition-colors",
                  item.completed &&
                    "border-emerald-500/30 bg-emerald-500/[0.04] dark:bg-emerald-500/10",
                  isActiveNext &&
                    "border-primary/45 bg-primary/[0.03] ring-1 ring-primary/15 dark:bg-primary/[0.06]",
                )}
                key={item.id}
              >
                <CardContent className="flex flex-col gap-4 px-5 py-4 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-start gap-3">
                    <ChecklistStepIcon
                      completed={item.completed}
                      isActiveNext={isActiveNext}
                      stepNumber={item.stepNumber}
                    />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-sm">
                          Шаг {item.stepNumber}. {item.title}
                        </span>
                        {item.completed && (
                          <Badge
                            className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                            variant="outline"
                          >
                            Готово
                          </Badge>
                        )}
                        {isActiveNext && (
                          <Badge variant="default">Следующий шаг</Badge>
                        )}
                      </div>
                      <p className="text-muted-foreground text-xs leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 pl-8 md:pl-0">
                    {primaryRestricted ? (
                      <Badge
                        className="h-8 px-2.5 text-muted-foreground"
                        variant="outline"
                      >
                        <LockIcon className="mr-1.5 size-3.5" />
                        Доступно владельцу воркспейса
                      </Badge>
                    ) : (
                      <>
                        {item.secondaryHref &&
                          item.secondaryLabel &&
                          (secondaryRestricted ? (
                            <span className="px-2 text-muted-foreground text-xs">
                              MCP: доступно владельцу воркспейса
                            </span>
                          ) : (
                            <Link
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/70 bg-background px-3 py-1.5 font-medium text-foreground text-xs transition-colors hover:bg-muted/60"
                              href={item.secondaryHref}
                            >
                              {item.secondaryLabel}
                              <ChevronRightIcon className="size-3.5 text-muted-foreground" />
                            </Link>
                          ))}
                        <Button
                          nativeButton={false}
                          render={<Link href={item.primaryHref} />}
                          size="sm"
                          variant={isActiveNext ? "default" : "outline"}
                        >
                          {item.primaryLabel}
                          {isActiveNext && (
                            <ArrowRightIcon className="ml-1.5 size-3.5" />
                          )}
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-lg">
              Видеоакадемия быстрого старта (8 коротких уроков)
            </h2>
            <p className="text-muted-foreground text-xs">
              Наглядные минутные видеоразборы ключевых механик с таймкодами и
              прямым переходом в нужный раздел пространства
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              Object.keys(CATEGORY_LABELS) as Array<
                "all" | OnboardingVideoCategory
              >
            ).map((cat) => (
              <Button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                size="sm"
                type="button"
                variant={selectedCategory === cat ? "default" : "outline"}
              >
                {CATEGORY_LABELS[cat]}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredLessons.map((lesson) => {
            const hasVideo = Boolean(lesson.videoUrl)
            const readingLabel = lesson.readingEstimateLabel ?? "~2 мин"
            const actionRestricted =
              !isSuperAdmin && isOwnerOnlyDestination(lesson.actionSegment)

            return (
              <Card
                className={cn(
                  "flex flex-col justify-between overflow-hidden",
                  hasVideo && lesson.posterUrl && "pt-0",
                )}
                key={lesson.id}
              >
                {hasVideo && lesson.posterUrl && (
                  <button
                    className="group relative block aspect-video w-full cursor-pointer overflow-hidden border-b bg-slate-950 text-left"
                    onClick={() => setActiveLesson(lesson)}
                    type="button"
                  >
                    <Image
                      alt={lesson.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      height={540}
                      src={lesson.posterUrl}
                      unoptimized
                      width={960}
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/25 transition-colors group-hover:bg-slate-950/35">
                      <span className="flex size-11 items-center justify-center rounded-full bg-background/95 text-foreground shadow-md transition-transform group-hover:scale-105">
                        <PlayCircleIcon className="size-6 text-primary" />
                      </span>
                    </div>
                    <span className="absolute right-2.5 bottom-2.5 rounded-md bg-slate-950/85 px-2 py-0.5 font-medium text-[11px] text-white tabular-nums">
                      {lesson.durationLabel}
                    </span>
                  </button>
                )}
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary">Урок {lesson.order}</Badge>
                    <span className="inline-flex items-center gap-1 text-muted-foreground text-xs">
                      {hasVideo ? (
                        <>
                          <PlayCircleIcon className="size-3.5" />
                          {lesson.durationLabel}
                        </>
                      ) : (
                        <>
                          <BookOpenIcon className="size-3.5" />
                          {readingLabel}
                        </>
                      )}
                    </span>
                  </div>
                  <CardTitle className="mt-2 text-base leading-snug">
                    {lesson.title}
                  </CardTitle>
                  <CardDescription className="text-xs leading-relaxed">
                    {lesson.summary}
                  </CardDescription>
                </CardHeader>

                <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-0">
                  <Button
                    onClick={() => setActiveLesson(lesson)}
                    size="sm"
                    type="button"
                    variant="secondary"
                  >
                    {hasVideo ? (
                      <>
                        <PlayCircleIcon className="mr-1.5 size-4" />
                        Смотреть видео и разбор
                      </>
                    ) : (
                      <>
                        <BookOpenIcon className="mr-1.5 size-4" />
                        Открыть плейбук
                      </>
                    )}
                  </Button>

                  {actionRestricted ? (
                    <span className="inline-flex items-center gap-1 text-muted-foreground text-xs">
                      <LockIcon className="size-3.5" />
                      Доступно владельцу воркспейса
                    </span>
                  ) : (
                    <Link
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/70 bg-background px-3 py-1.5 font-medium text-foreground text-xs transition-colors hover:bg-muted/60"
                      href={resolveLessonHref(
                        workspaceId,
                        lesson.actionSegment,
                      )}
                    >
                      {lesson.actionLabel}
                      <ExternalLinkIcon className="size-3.5 text-muted-foreground" />
                    </Link>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>

      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setActiveLesson(null)
          }
        }}
        open={Boolean(activeLesson)}
      >
        {activeLesson && (
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <div className="flex items-center gap-2">
                <Badge variant="secondary">Разбор {activeLesson.order}</Badge>
                <span className="inline-flex items-center gap-1 text-muted-foreground text-xs">
                  {activeLesson.videoUrl ? (
                    <>
                      <PlayCircleIcon className="size-3.5" />
                      Видео · {activeLesson.durationLabel}
                    </>
                  ) : (
                    <>
                      <BookOpenIcon className="size-3.5" />
                      Чтение {activeLesson.readingEstimateLabel ?? "~2 мин"}
                    </>
                  )}
                </span>
              </div>
              <DialogTitle className="mt-1">{activeLesson.title}</DialogTitle>
              <DialogDescription>{activeLesson.summary}</DialogDescription>
            </DialogHeader>

            {activeLesson.videoUrl && (
              <div className="overflow-hidden rounded-lg border bg-black">
                <video
                  className="aspect-video w-full"
                  controls
                  playsInline
                  poster={activeLesson.posterUrl ?? undefined}
                  preload="metadata"
                  ref={videoRef}
                  src={activeLesson.videoUrl}
                >
                  <track
                    default
                    kind="captions"
                    label="Русский"
                    src={
                      activeLesson.captionsUrl ??
                      `${activeLesson.videoUrl.replace(VIDEO_EXT_RE, "")}.vtt`
                    }
                    srcLang="ru"
                  />
                </video>
              </div>
            )}

            <div className="rounded-lg border bg-muted/30 p-4">
              <div className="flex items-center justify-between gap-2 border-b pb-3">
                <div className="flex items-center gap-2 font-medium text-sm">
                  <BookOpenIcon className="size-4 text-primary" />
                  Архитектура и порядок настройки
                </div>
                <Badge variant="outline">
                  {activeLesson.frames.length} ключевых этапа
                </Badge>
              </div>

              <ol className="relative mt-4 ml-3 space-y-4 border-border border-l pl-6">
                {activeLesson.frames.map((frame, idx) => (
                  <li className="relative" key={frame.heading}>
                    <span className="absolute top-0.5 -left-[35px] flex size-5 items-center justify-center rounded-full border bg-background font-semibold text-[11px] text-foreground">
                      {idx + 1}
                    </span>
                    <div className="rounded-md border bg-background p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-medium text-sm">
                          {frame.heading}
                        </div>
                        {activeLesson.videoUrl && (
                          <button
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-secondary px-2 py-0.5 font-medium text-secondary-foreground text-xs tabular-nums transition-colors hover:bg-primary hover:text-primary-foreground"
                            onClick={() => handleSeekTimecode(frame.timecode)}
                            title="Перейти к этому моменту на видео"
                            type="button"
                          >
                            <PlayCircleIcon className="size-3" />
                            {frame.timecode}
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-muted-foreground text-xs leading-relaxed">
                        {frame.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <DialogFooter className="gap-2 sm:justify-between">
              <Button
                onClick={() => setActiveLesson(null)}
                size="sm"
                type="button"
                variant="outline"
              >
                Закрыть
              </Button>
              {!isSuperAdmin &&
              isOwnerOnlyDestination(activeLesson.actionSegment) ? (
                <Badge
                  className="h-8 px-3 text-muted-foreground"
                  variant="outline"
                >
                  <LockIcon className="mr-1.5 size-3.5" />
                  Доступно владельцу воркспейса
                </Badge>
              ) : (
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={resolveLessonHref(
                        workspaceId,
                        activeLesson.actionSegment,
                      )}
                    />
                  }
                  size="sm"
                >
                  {activeLesson.actionLabel}
                  <ArrowRightIcon className="ml-1.5 size-3.5" />
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}
