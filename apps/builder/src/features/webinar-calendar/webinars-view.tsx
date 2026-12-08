"use client"

import type { WebinarEventStats } from "@chatbotx.io/business"
import {
  DEFAULT_WEBINAR_LATE_POLICY,
  DEFAULT_WEBINAR_REMINDERS,
  DEFAULT_WEBINAR_WARMUP,
} from "@chatbotx.io/business/webinar-calendar/defaults"
import type {
  WebinarLatePolicy,
  WebinarReminderStep,
  WebinarWarmupStep,
} from "@chatbotx.io/database/schema"
import type { WebinarEventModel } from "@chatbotx.io/database/types"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@chatbotx.io/ui/components/ui/alert-dialog"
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
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chatbotx.io/ui/components/ui/dialog"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chatbotx.io/ui/components/ui/select"
import { Switch } from "@chatbotx.io/ui/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@chatbotx.io/ui/components/ui/table"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@chatbotx.io/ui/components/ui/tabs"
import { Textarea } from "@chatbotx.io/ui/components/ui/textarea"
import {
  CalendarClockIcon,
  CopyIcon,
  ExternalLinkIcon,
  Loader2Icon,
  PencilIcon,
  PlusCircleIcon,
  PlusIcon,
  RefreshCwIcon,
  SparklesIcon,
  Trash2Icon,
  UsersIcon,
  XIcon,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import {
  createWebinarEventAction,
  deleteWebinarEventAction,
  listWebinarEnrollmentsAction,
  rescheduleWebinarEventAction,
  updateWebinarEventAction,
} from "./actions"

const NONE_VALUE = "__none__"
const LEADING_AT_RE = /^@/

type EventRow = WebinarEventModel & { stats: WebinarEventStats }

type EnrollmentItem = {
  id: string
  eventId: string
  contactId: string
  contactName: string | null
  contactPhone: string | null
  channel: string
  status: string
  effectiveStartsAt: Date | string
  nextDueAt: Date | string | null
  sentCount: number
  totalSlots: number
  createdAt: Date | string
}

const CIS_TIMEZONE_OPTIONS = [
  { value: "Europe/Kaliningrad", label: "Калининград (UTC+2, МСК−1)" },
  { value: "Europe/Minsk", label: "Минск (UTC+3)" },
  { value: "Europe/Moscow", label: "Москва (UTC+3, МСК)" },
  { value: "Europe/Samara", label: "Самара (UTC+4, МСК+1)" },
  { value: "Asia/Yekaterinburg", label: "Екатеринбург (UTC+5, МСК+2)" },
  { value: "Asia/Almaty", label: "Алматы (UTC+5)" },
  { value: "Asia/Novosibirsk", label: "Новосибирск (UTC+7, МСК+4)" },
  { value: "Asia/Krasnoyarsk", label: "Красноярск (UTC+7, МСК+4)" },
  { value: "Asia/Irkutsk", label: "Иркутск (UTC+8, МСК+5)" },
  { value: "Asia/Vladivostok", label: "Владивосток (UTC+10, МСК+7)" },
  { value: "UTC", label: "UTC (Всемирное время)" },
]

function toLocalDatetimeInputValue(
  date: Date | string | null | undefined,
): string {
  if (!date) {
    return ""
  }
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) {
    return ""
  }
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatEventDateTimeSafe(
  date: Date | string | null | undefined,
  timeZone: string,
): string {
  if (!date) {
    return "—"
  }
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) {
    return "—"
  }
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(d)
  } catch {
    try {
      return new Intl.DateTimeFormat("ru-RU", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(d)
    } catch {
      return d.toISOString()
    }
  }
}

function narrowSelect(val: unknown): string {
  if (typeof val !== "string" || val === NONE_VALUE) {
    return ""
  }
  return val
}

function toSelectValue(val: string, options: Array<{ value: string }>): string {
  if (!val) {
    return NONE_VALUE
  }
  return options.some((o) => o.value === val) ? val : NONE_VALUE
}

export function WebinarsView({
  workspaceId,
  events,
  inboxes,
}: {
  workspaceId: string
  events: EventRow[]
  inboxes: Array<{ id: string; name: string; channel: string }>
}) {
  const t = useTranslations()
  const locale = useLocale()
  const router = useRouter()

  const telegramInboxes = inboxes.filter((i) => i.channel === "telegram")
  const maxInboxes = inboxes.filter((i) => i.channel === "max")

  // Create Dialog State
  const [createOpen, setCreateOpen] = useState(false)
  const defaultStart = new Date(Date.now() + 3 * 24 * 3600 * 1000)
  defaultStart.setHours(19, 0, 0, 0)

  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [mode, setMode] = useState<"live" | "autowebinar">("live")
  const [startsAtStr, setStartsAtStr] = useState(
    toLocalDatetimeInputValue(defaultStart),
  )
  const [timezone, setTimezone] = useState("Europe/Moscow")
  const [roomUrl, setRoomUrl] = useState("")
  const [telegramInboxId, setTelegramInboxId] = useState(
    telegramInboxes[0]?.id ?? "",
  )
  const [maxInboxId, setMaxInboxId] = useState(maxInboxes[0]?.id ?? "")

  // 1-Click Reschedule Dialog State
  const [rescheduleTarget, setRescheduleTarget] = useState<EventRow | null>(
    null,
  )
  const [rescheduleStartsAt, setRescheduleStartsAt] = useState("")
  const [rescheduleRoomUrl, setRescheduleRoomUrl] = useState("")

  // Full 3-Tab Edit Studio Dialog State
  const [editTarget, setEditTarget] = useState<EventRow | null>(null)
  const [editTab, setEditTab] = useState<string>("main")
  const [editName, setEditName] = useState("")
  const [editMode, setEditMode] = useState<"live" | "autowebinar">("live")
  const [editStatus, setEditStatus] = useState<
    "scheduled" | "live" | "completed" | "paused"
  >("scheduled")
  const [editStartsAt, setEditStartsAt] = useState("")
  const [editTimezone, setEditTimezone] = useState("Europe/Moscow")
  const [editRoomUrl, setEditRoomUrl] = useState("")
  const [editTelegramInboxId, setEditTelegramInboxId] = useState("")
  const [editMaxInboxId, setEditMaxInboxId] = useState("")
  const [editReplayStartsAt, setEditReplayStartsAt] = useState("")
  const [editReplayRoomUrl, setEditReplayRoomUrl] = useState("")
  const [editReplayInviteText, setEditReplayInviteText] = useState("")
  const [editWarmupSteps, setEditWarmupSteps] = useState<WebinarWarmupStep[]>(
    [],
  )
  const [editReminders, setEditReminders] = useState<WebinarReminderStep[]>([])
  const [editLatePolicy, setEditLatePolicy] = useState<WebinarLatePolicy>(
    DEFAULT_WEBINAR_LATE_POLICY,
  )
  const [enrollments, setEnrollments] = useState<EnrollmentItem[]>([])

  // Delete AlertDialog State
  const [deleteTarget, setDeleteTarget] = useState<EventRow | null>(null)

  // Bound server actions
  const { executeAsync: executeCreate, isPending: isCreating } = useAction(
    createWebinarEventAction.bind(null, workspaceId),
  )
  const { executeAsync: executeUpdate, isPending: isUpdating } = useAction(
    updateWebinarEventAction.bind(null, workspaceId),
  )
  const { executeAsync: executeReschedule, isPending: isRescheduling } =
    useAction(rescheduleWebinarEventAction.bind(null, workspaceId))
  const { executeAsync: executeDelete, isPending: isDeleting } = useAction(
    deleteWebinarEventAction.bind(null, workspaceId),
  )
  const {
    executeAsync: executeListEnrollments,
    isPending: isLoadingEnrollments,
  } = useAction(listWebinarEnrollmentsAction.bind(null, workspaceId))

  // Select options
  const modeOptions = [
    { value: "live", label: t("webinars.modes.live") },
    { value: "autowebinar", label: t("webinars.modes.autowebinar") },
  ]
  const statusOptions = [
    { value: "scheduled", label: "Запланирован (регистрация открыта)" },
    { value: "live", label: "В эфире" },
    { value: "paused", label: "На паузе" },
    { value: "completed", label: "Завершён" },
  ]
  const tgSelectOptions = [
    { value: NONE_VALUE, label: "— Не выбран —" },
    ...telegramInboxes.map((i) => ({
      value: i.id,
      label: `@${i.name.replace(LEADING_AT_RE, "")}`,
    })),
  ]
  const maxSelectOptions = [
    { value: NONE_VALUE, label: "— Не выбран —" },
    ...maxInboxes.map((i) => ({ value: i.id, label: i.name })),
  ]

  const editTimezoneOptions = useMemo(() => {
    if (
      editTimezone &&
      !CIS_TIMEZONE_OPTIONS.some((o) => o.value === editTimezone)
    ) {
      return [
        ...CIS_TIMEZONE_OPTIONS,
        { value: editTimezone, label: `${editTimezone} (пользовательский)` },
      ]
    }
    return CIS_TIMEZONE_OPTIONS
  }, [editTimezone])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanSlug = slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")

    const res = await executeCreate({
      name: name.trim(),
      slug: cleanSlug,
      mode,
      startsAt: new Date(startsAtStr),
      timezone,
      roomUrl: roomUrl.trim(),
      telegramInboxId: telegramInboxId || null,
      maxInboxId: maxInboxId || null,
      warmupSteps: DEFAULT_WEBINAR_WARMUP,
      serviceReminders: DEFAULT_WEBINAR_REMINDERS,
      latePolicy: DEFAULT_WEBINAR_LATE_POLICY,
    })

    if (res?.serverError || res?.validationErrors) {
      toast.error(res.serverError ?? "Проверьте корректность полей эфира")
      return
    }
    toast.success(t("webinars.createdToast"))
    setCreateOpen(false)
    setName("")
    setSlug("")
    setRoomUrl("")
    router.refresh()
  }

  const openReschedule = (ev: EventRow) => {
    setRescheduleTarget(ev)
    setRescheduleStartsAt(toLocalDatetimeInputValue(ev.startsAt))
    setRescheduleRoomUrl(ev.roomUrl)
  }

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rescheduleTarget) {
      return
    }
    const res = await executeReschedule({
      id: rescheduleTarget.id,
      startsAt: new Date(rescheduleStartsAt),
      roomUrl: rescheduleRoomUrl.trim(),
    })
    if (res?.serverError || !res?.data) {
      toast.error(res?.serverError ?? "Не удалось перенести эфир")
      return
    }
    toast.success(
      `${t("webinars.rescheduledToast")} (${res.data.updatedEnrollments})`,
    )
    setRescheduleTarget(null)
    router.refresh()
  }

  const loadEventEnrollments = async (eventId: string) => {
    const res = await executeListEnrollments({
      workspaceId,
      eventId,
      limit: 200,
    })
    if (res?.data) {
      setEnrollments(res.data as EnrollmentItem[])
    }
  }

  const openEditStudio = (ev: EventRow, initialTab = "main") => {
    setEditTarget(ev)
    setEditTab(initialTab)
    setEditName(ev.name)
    setEditMode(ev.mode === "autowebinar" ? "autowebinar" : "live")
    let normalizedStatus: "scheduled" | "live" | "completed" | "paused" =
      "scheduled"
    if (
      ev.status === "live" ||
      ev.status === "completed" ||
      ev.status === "paused"
    ) {
      normalizedStatus = ev.status
    }
    setEditStatus(normalizedStatus)
    setEditStartsAt(toLocalDatetimeInputValue(ev.startsAt))
    setEditTimezone(ev.timezone || "Europe/Moscow")
    setEditRoomUrl(ev.roomUrl)
    setEditTelegramInboxId(ev.telegramInboxId ?? "")
    setEditMaxInboxId(ev.maxInboxId ?? "")
    setEditReplayStartsAt(toLocalDatetimeInputValue(ev.replayStartsAt))
    setEditReplayRoomUrl(ev.replayRoomUrl ?? "")
    setEditReplayInviteText(ev.replayInviteText ?? "")
    setEditWarmupSteps(
      ev.warmupSteps?.length ? ev.warmupSteps : DEFAULT_WEBINAR_WARMUP,
    )
    setEditReminders(
      ev.serviceReminders?.length
        ? ev.serviceReminders
        : DEFAULT_WEBINAR_REMINDERS,
    )
    setEditLatePolicy({
      ...DEFAULT_WEBINAR_LATE_POLICY,
      ...(ev.latePolicy ?? {}),
    })
    setEnrollments([])
    loadEventEnrollments(ev.id)
  }

  const handleSaveEdit = async () => {
    if (!editTarget) {
      return
    }
    if (!(editName.trim() && editRoomUrl.trim() && editStartsAt)) {
      toast.error("Заполните название, дату старта и ссылку на комнату")
      return
    }

    const res = await executeUpdate({
      id: editTarget.id,
      name: editName.trim(),
      mode: editMode,
      status: editStatus,
      startsAt: new Date(editStartsAt),
      timezone: editTimezone,
      roomUrl: editRoomUrl.trim(),
      telegramInboxId: editTelegramInboxId || null,
      maxInboxId: editMaxInboxId || null,
      replayStartsAt: editReplayStartsAt ? new Date(editReplayStartsAt) : null,
      replayRoomUrl: editReplayRoomUrl.trim() || null,
      replayInviteText: editReplayInviteText.trim() || null,
      warmupSteps: editWarmupSteps.filter(
        (s) => s.title.trim() && s.text.trim(),
      ),
      serviceReminders: editReminders.filter((r) => r.text.trim()),
      latePolicy: editLatePolicy,
    })

    if (res?.serverError || res?.validationErrors) {
      toast.error(res.serverError ?? "Проверьте корректность настроек вебинара")
      return
    }

    toast.success("Настройки вебинара сохранены")
    setEditTarget(null)
    router.refresh()
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return
    }
    const res = await executeDelete({ id: deleteTarget.id })
    if (res?.serverError) {
      toast.error(res.serverError)
      return
    }
    toast.success(t("webinars.deletedToast"))
    setDeleteTarget(null)
    router.refresh()
  }

  const resolveDeepLink = (
    ev: EventRow,
    channel: "telegram" | "max",
  ): string | null => {
    const inboxId = channel === "telegram" ? ev.telegramInboxId : ev.maxInboxId
    if (!inboxId) {
      return null
    }
    const inbox = inboxes.find((i) => i.id === inboxId)
    const cleanBot = inbox?.name?.replace(LEADING_AT_RE, "").trim()
    if (!cleanBot) {
      return null
    }
    return channel === "telegram"
      ? `https://t.me/${cleanBot}?start=webinar_${ev.slug}`
      : `https://max.ru/${cleanBot}?start=webinar_${ev.slug}`
  }

  const copyStartDeepLink = (ev: EventRow, channel: "telegram" | "max") => {
    const link = resolveDeepLink(ev, channel)
    if (!link) {
      toast.error("Сначала привяжите бота этого канала в настройках вебинара")
      return
    }
    navigator.clipboard.writeText(link)
    toast.success(`${t("webinars.copiedToast")}: ${link}`)
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        actions={
          <Button onClick={() => setCreateOpen(true)} size="sm" type="button">
            <PlusCircleIcon className="mr-1.5 size-4" />
            {t("webinars.createButton")}
          </Button>
        }
        description={
          locale === "ru"
            ? "Автоматическое сжатие прогрева для поздних регистраций, дневное окно 10:00–21:00 и перенос даты эфира в\u00a01\u00a0клик без повторной отправки уже ушедших писем."
            : t("webinars.subtitle")
        }
        title={t("webinars.title")}
      />

      {/* Create Webinar Dialog */}
      <Dialog onOpenChange={setCreateOpen} open={createOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("webinars.createButton")}</DialogTitle>
            <DialogDescription>
              {t("webinars.createDescription")}
            </DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={handleCreate}>
            <div className="grid gap-1.5">
              <Label htmlFor="wb-name">{t("webinars.fields.name")}</Label>
              <Input
                id="wb-name"
                onChange={(e) => {
                  setName(e.target.value)
                  if (!slug) {
                    setSlug(
                      e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/^-|-$/g, "") || "spring-live",
                    )
                  }
                }}
                placeholder="Живой разбор системы продаж"
                required
                value={name}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="wb-slug">{t("webinars.fields.slug")}</Label>
                <Input
                  id="wb-slug"
                  onChange={(e) => setSlug(e.target.value)}
                  pattern="[a-z0-9\-]+"
                  placeholder="spring-live"
                  required
                  value={slug}
                />
              </div>
              <div className="grid gap-1.5">
                <Label>{t("webinars.fields.mode")}</Label>
                <Select
                  items={modeOptions}
                  onValueChange={(val) =>
                    setMode(val === "autowebinar" ? "autowebinar" : "live")
                  }
                  value={mode}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {modeOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="wb-starts">
                  {t("webinars.fields.startsAt")}
                </Label>
                <Input
                  className="dark:[color-scheme:dark]"
                  id="wb-starts"
                  onChange={(e) => setStartsAtStr(e.target.value)}
                  required
                  type="datetime-local"
                  value={startsAtStr}
                />
              </div>
              <div className="grid gap-1.5">
                <Label>{t("webinars.fields.timezone")}</Label>
                <Select
                  items={CIS_TIMEZONE_OPTIONS}
                  onValueChange={(val) => {
                    if (typeof val === "string" && val) {
                      setTimezone(val)
                    }
                  }}
                  value={timezone}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CIS_TIMEZONE_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="wb-room">{t("webinars.fields.roomUrl")}</Label>
              <Input
                id="wb-room"
                onChange={(e) => setRoomUrl(e.target.value)}
                placeholder="https://pruffme.com/..."
                required
                type="url"
                value={roomUrl}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Telegram-бот</Label>
                <Select
                  items={tgSelectOptions}
                  onValueChange={(val) => setTelegramInboxId(narrowSelect(val))}
                  value={toSelectValue(telegramInboxId, tgSelectOptions)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {tgSelectOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>MAX-бот</Label>
                <Select
                  items={maxSelectOptions}
                  onValueChange={(val) => setMaxInboxId(narrowSelect(val))}
                  value={toSelectValue(maxInboxId, maxSelectOptions)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {maxSelectOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <DialogClose
                render={
                  <Button type="button" variant="outline">
                    {t("actions.cancel")}
                  </Button>
                }
              />
              <Button disabled={isCreating} type="submit">
                {isCreating && (
                  <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                )}
                {t("actions.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Active Webinars List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarClockIcon className="size-4" />
            {t("webinars.activeListTitle")}
          </CardTitle>
          <CardDescription>
            {locale === "ru"
              ? "Поздние участники (менее 36\u00a0ч до эфира) получают сжатый прогрев с паузой от 2\u00a0часов в окне 10:00–21:00, а при входе за 90\u00a0минут и менее до старта — сразу кнопку входа в комнату."
              : t("webinars.latePolicyHint")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("webinars.fields.name")}</TableHead>
                  <TableHead>{t("webinars.fields.startsAt")}</TableHead>
                  <TableHead>{t("webinars.stats.enrolled")}</TableHead>
                  <TableHead>{t("webinars.stats.sent")}</TableHead>
                  <TableHead>{t("webinars.deepLinks")}</TableHead>
                  <TableHead className="text-right">
                    {t("webinars.actionsColumn")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map((ev) => {
                  const tgLink = resolveDeepLink(ev, "telegram")
                  const maxLink = resolveDeepLink(ev, "max")

                  return (
                    <TableRow key={ev.id}>
                      <TableCell>
                        <div className="flex items-center gap-2 font-medium">
                          <span>{ev.name}</span>
                          {ev.status === "paused" && (
                            <Badge variant="outline">Пауза</Badge>
                          )}
                          {ev.status === "completed" && (
                            <Badge variant="secondary">Завершён</Badge>
                          )}
                          {ev.status === "live" && <Badge>В эфире</Badge>}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
                          <span className="font-mono">slug: {ev.slug}</span>
                          <Badge variant="secondary">
                            {ev.mode === "autowebinar"
                              ? t("webinars.modes.autowebinar")
                              : t("webinars.modes.live")}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        <div>
                          {formatEventDateTimeSafe(ev.startsAt, ev.timezone)}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {ev.timezone}
                        </div>
                      </TableCell>
                      <TableCell>
                        <button
                          className="cursor-pointer text-left hover:underline"
                          onClick={() => openEditStudio(ev, "enrollments")}
                          type="button"
                        >
                          <div className="font-medium font-mono tabular-nums">
                            {ev.stats.totalEnrollments}
                          </div>
                          <div className="text-muted-foreground text-xs">
                            в очереди: {ev.stats.pendingEnrollments}
                          </div>
                        </button>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium font-mono tabular-nums">
                          {ev.stats.sentMessages}
                        </div>
                        {ev.stats.heldBlockedMessages > 0 && (
                          <div className="text-amber-600 text-xs dark:text-amber-400">
                            блок бота: {ev.stats.heldBlockedMessages}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            title={
                              tgLink
                                ? `Скопировать ${tgLink}`
                                : "Не привязан Telegram-бот — откройте «Настроить»"
                            }
                          >
                            <Button
                              disabled={!tgLink}
                              onClick={() => copyStartDeepLink(ev, "telegram")}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              <CopyIcon className="mr-1 size-3" />
                              TG
                            </Button>
                          </span>
                          <span
                            title={
                              maxLink
                                ? `Скопировать ${maxLink}`
                                : "Не привязан MAX-бот — откройте «Настроить»"
                            }
                          >
                            <Button
                              disabled={!maxLink}
                              onClick={() => copyStartDeepLink(ev, "max")}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              <CopyIcon className="mr-1 size-3" />
                              MAX
                            </Button>
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            onClick={() => openEditStudio(ev, "main")}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <PencilIcon className="mr-1 size-3.5" />
                            Настроить
                          </Button>
                          <Button
                            onClick={() => openReschedule(ev)}
                            size="sm"
                            type="button"
                            variant="secondary"
                          >
                            <RefreshCwIcon className="mr-1 size-3.5" />
                            {t("webinars.rescheduleButton")}
                          </Button>
                          <Button
                            onClick={() => setDeleteTarget(ev)}
                            size="sm"
                            title="Удалить"
                            type="button"
                            variant="ghost"
                          >
                            <Trash2Icon className="size-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
                {events.length === 0 && (
                  <TableRow>
                    <TableCell
                      className="py-8 text-center text-muted-foreground"
                      colSpan={6}
                    >
                      {t("webinars.emptyState")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Full 3-Tab Edit Webinar Studio Dialog */}
      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setEditTarget(null)
          }
        }}
        open={Boolean(editTarget)}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Управление эфиром — {editTarget?.name}</DialogTitle>
            <DialogDescription>
              Настройка расписания, автоповтора, цепочки прогрева и просмотр
              зарегистрированных участников.
            </DialogDescription>
          </DialogHeader>

          {editTarget && (
            <Tabs
              className="w-full"
              onValueChange={(val) => {
                const nextTab = String(val)
                setEditTab(nextTab)
                if (nextTab === "enrollments" && editTarget) {
                  loadEventEnrollments(editTarget.id)
                }
              }}
              value={editTab}
            >
              <TabsList className="mb-4 w-full justify-start overflow-x-auto">
                <TabsTrigger className="px-2.5 py-1.5 text-xs" value="main">
                  Основное и автоповтор
                </TabsTrigger>
                <TabsTrigger className="px-2.5 py-1.5 text-xs" value="sequence">
                  Цепочка прогрева и напоминаний
                </TabsTrigger>
                <TabsTrigger
                  className="px-2.5 py-1.5 text-xs"
                  value="enrollments"
                >
                  <UsersIcon className="mr-1 size-3.5" />
                  Участники ({editTarget.stats.totalEnrollments})
                </TabsTrigger>
              </TabsList>

              {/* TAB 1: MAIN & REPLAY */}
              <TabsContent className="space-y-4" value="main">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label>{t("webinars.fields.name")}</Label>
                    <Input
                      onChange={(e) => setEditName(e.target.value)}
                      value={editName}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Статус эфира</Label>
                    <Select
                      items={statusOptions}
                      onValueChange={(val) => {
                        if (
                          val === "scheduled" ||
                          val === "live" ||
                          val === "completed" ||
                          val === "paused"
                        ) {
                          setEditStatus(val)
                        }
                      }}
                      value={editStatus}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {statusOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>{t("webinars.fields.mode")}</Label>
                    <Select
                      items={modeOptions}
                      onValueChange={(val) =>
                        setEditMode(
                          val === "autowebinar" ? "autowebinar" : "live",
                        )
                      }
                      value={editMode}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {modeOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>{t("webinars.fields.startsAt")}</Label>
                    <Input
                      className="dark:[color-scheme:dark]"
                      onChange={(e) => setEditStartsAt(e.target.value)}
                      type="datetime-local"
                      value={editStartsAt}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>{t("webinars.fields.timezone")}</Label>
                    <Select
                      items={editTimezoneOptions}
                      onValueChange={(val) => {
                        if (typeof val === "string" && val) {
                          setEditTimezone(val)
                        }
                      }}
                      value={editTimezone}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {editTimezoneOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>{t("webinars.fields.roomUrl")}</Label>
                  <Input
                    onChange={(e) => setEditRoomUrl(e.target.value)}
                    placeholder="https://pruffme.com/..."
                    type="url"
                    value={editRoomUrl}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Telegram-бот рассылки</Label>
                    <Select
                      items={tgSelectOptions}
                      onValueChange={(val) =>
                        setEditTelegramInboxId(narrowSelect(val))
                      }
                      value={toSelectValue(
                        editTelegramInboxId,
                        tgSelectOptions,
                      )}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {tgSelectOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>MAX-бот рассылки</Label>
                    <Select
                      items={maxSelectOptions}
                      onValueChange={(val) =>
                        setEditMaxInboxId(narrowSelect(val))
                      }
                      value={toSelectValue(editMaxInboxId, maxSelectOptions)}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {maxSelectOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Replay / Autoreplay Block */}
                <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
                  <div className="font-medium text-sm">
                    Запись эфира / Автоповтор (необязательно)
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">
                        Дата и время автоповтора
                      </Label>
                      <Input
                        className="dark:[color-scheme:dark]"
                        onChange={(e) => setEditReplayStartsAt(e.target.value)}
                        type="datetime-local"
                        value={editReplayStartsAt}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">
                        Ссылка на комнату повтора / запись
                      </Label>
                      <Input
                        onChange={(e) => setEditReplayRoomUrl(e.target.value)}
                        placeholder="https://..."
                        type="url"
                        value={editReplayRoomUrl}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Текст приглашения на повтор / запись
                    </Label>
                    <Textarea
                      className="min-h-16 text-xs"
                      onChange={(e) => setEditReplayInviteText(e.target.value)}
                      placeholder="Если не успели на прямой эфир — открываем доступ к записи на 24 часа:"
                      value={editReplayInviteText}
                    />
                  </div>
                </div>
              </TabsContent>

              {/* TAB 2: WARMUP, REMINDERS & LATE POLICY PREVIEW */}
              <TabsContent className="space-y-5" value="sequence">
                {/* Visual Late-Joiner Window Compression Preview */}
                <div className="space-y-2.5 rounded-xl border bg-muted/30 p-4">
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <SparklesIcon className="size-4 text-primary" />
                    Как сжимается цепочка для опоздавших подписчиков
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 text-xs md:grid-cols-3">
                    <div className="rounded-lg border bg-background p-3">
                      <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Более {editLatePolicy.compressBelowHours}&nbsp;ч до
                        эфира
                      </div>
                      <p className="mt-1 text-muted-foreground leading-relaxed">
                        Уходит стандартное приветствие, все{" "}
                        <strong>{editWarmupSteps.length}</strong> шагов прогрева
                        по расписанию строго в окно{" "}
                        <strong>
                          {String(editLatePolicy.quietWindowStartHour).padStart(
                            2,
                            "0",
                          )}
                          :00–
                          {String(editLatePolicy.quietWindowEndHour).padStart(
                            2,
                            "0",
                          )}
                          :00
                        </strong>{" "}
                        и {editReminders.length} напоминаний.
                      </p>
                    </div>
                    <div className="rounded-lg border bg-background p-3">
                      <div className="font-semibold text-amber-600 dark:text-amber-400">
                        Окно {editLatePolicy.ultraLateMinutes} мин –{" "}
                        {editLatePolicy.compressBelowHours} ч
                      </div>
                      <p className="mt-1 text-muted-foreground leading-relaxed">
                        Прогрев автоматически уплотняется с паузой от{" "}
                        <strong>
                          {editLatePolicy.minWarmupSpacingMinutes}&nbsp;мин
                        </strong>{" "}
                        без ночных сообщений вне разрешённых часов.
                      </p>
                    </div>
                    <div className="rounded-lg border bg-background p-3">
                      <div className="font-semibold text-blue-600 dark:text-blue-400">
                        За {editLatePolicy.ultraLateMinutes}&nbsp;минут и менее
                        до старта
                      </div>
                      <p className="mt-1 text-muted-foreground leading-relaxed">
                        Длинный прогрев пропускается: бот мгновенно присылает
                        короткое сообщение с прямой кнопкой входа в комнату и
                        финальные напоминания.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Quiet Hours & Compression Policy Controls */}
                <div className="space-y-3 rounded-xl border p-4">
                  <div className="font-medium text-sm">
                    Дневное окно отправки и политика опоздавших
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="space-y-1">
                      <Label className="text-xs">Разрешено с (час)</Label>
                      <Input
                        max={23}
                        min={0}
                        onChange={(e) =>
                          setEditLatePolicy((prev) => ({
                            ...prev,
                            quietWindowStartHour: Math.max(
                              0,
                              Math.min(23, Number(e.target.value) || 0),
                            ),
                          }))
                        }
                        type="number"
                        value={editLatePolicy.quietWindowStartHour}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Разрешено до (час)</Label>
                      <Input
                        max={24}
                        min={1}
                        onChange={(e) =>
                          setEditLatePolicy((prev) => ({
                            ...prev,
                            quietWindowEndHour: Math.max(
                              1,
                              Math.min(24, Number(e.target.value) || 21),
                            ),
                          }))
                        }
                        type="number"
                        value={editLatePolicy.quietWindowEndHour}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">
                        Сжимать менее чем за (ч)
                      </Label>
                      <Input
                        max={168}
                        min={2}
                        onChange={(e) =>
                          setEditLatePolicy((prev) => ({
                            ...prev,
                            compressBelowHours: Math.max(
                              2,
                              Math.min(168, Number(e.target.value) || 36),
                            ),
                          }))
                        }
                        type="number"
                        value={editLatePolicy.compressBelowHours}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Экспресс-вход за (мин)</Label>
                      <Input
                        max={360}
                        min={5}
                        onChange={(e) =>
                          setEditLatePolicy((prev) => ({
                            ...prev,
                            ultraLateMinutes: Math.max(
                              5,
                              Math.min(360, Number(e.target.value) || 90),
                            ),
                          }))
                        }
                        type="number"
                        value={editLatePolicy.ultraLateMinutes}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-xs">
                        Приветствие сразу после регистрации
                      </Label>
                      <Textarea
                        className="min-h-16 text-xs"
                        onChange={(e) =>
                          setEditLatePolicy((prev) => ({
                            ...prev,
                            welcomeText: e.target.value,
                          }))
                        }
                        value={editLatePolicy.welcomeText}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">
                        Приветствие при экспресс-входе перед эфиром
                      </Label>
                      <Textarea
                        className="min-h-16 text-xs"
                        onChange={(e) =>
                          setEditLatePolicy((prev) => ({
                            ...prev,
                            ultraLateWelcomeText: e.target.value,
                          }))
                        }
                        value={editLatePolicy.ultraLateWelcomeText}
                      />
                    </div>
                  </div>
                </div>

                {/* Warmup Steps Editor */}
                <div className="space-y-2.5 rounded-xl border p-4">
                  <div className="flex items-center justify-between">
                    <div className="font-medium text-sm">
                      Шаги контентного прогрева до эфира (
                      {editWarmupSteps.length}
                      /12)
                    </div>
                    <Button
                      disabled={editWarmupSteps.length >= 12}
                      onClick={() =>
                        setEditWarmupSteps((prev) => [
                          ...prev,
                          {
                            id: `warmup_${Date.now()}`,
                            title: `Шаг прогрева #${prev.length + 1}`,
                            text: "",
                            preferredHourLocal: 14,
                          },
                        ])
                      }
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      <PlusIcon className="mr-1 size-3.5" />
                      Добавить шаг
                    </Button>
                  </div>

                  <div className="space-y-2.5">
                    {editWarmupSteps.map((step, idx) => (
                      <div
                        className="space-y-2 rounded-lg border bg-muted/20 p-3"
                        key={step.id}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            className="h-8 min-w-[200px] flex-1 text-xs"
                            onChange={(e) => {
                              const next = [...editWarmupSteps]
                              next[idx] = { ...step, title: e.target.value }
                              setEditWarmupSteps(next)
                            }}
                            placeholder="Заголовок шага"
                            value={step.title}
                          />
                          <div className="flex items-center gap-1.5">
                            <span className="text-muted-foreground text-xs">
                              Час:
                            </span>
                            <Input
                              className="h-8 w-16 text-xs"
                              max={23}
                              min={0}
                              onChange={(e) => {
                                const next = [...editWarmupSteps]
                                next[idx] = {
                                  ...step,
                                  preferredHourLocal: Math.max(
                                    0,
                                    Math.min(23, Number(e.target.value) || 12),
                                  ),
                                }
                                setEditWarmupSteps(next)
                              }}
                              type="number"
                              value={step.preferredHourLocal ?? 12}
                            />
                          </div>
                          <Button
                            onClick={() =>
                              setEditWarmupSteps((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            size="icon"
                            type="button"
                            variant="ghost"
                          >
                            <XIcon className="size-3.5" />
                          </Button>
                        </div>
                        <Textarea
                          className="min-h-14 text-xs"
                          onChange={(e) => {
                            const next = [...editWarmupSteps]
                            next[idx] = { ...step, text: e.target.value }
                            setEditWarmupSteps(next)
                          }}
                          placeholder="Текст сообщения прогрева..."
                          value={step.text}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Service Reminders Editor */}
                <div className="space-y-2.5 rounded-xl border p-4">
                  <div className="flex items-center justify-between">
                    <div className="font-medium text-sm">
                      Сервисные напоминания относительно старта (
                      {editReminders.length}/12)
                    </div>
                    <Button
                      disabled={editReminders.length >= 12}
                      onClick={() =>
                        setEditReminders((prev) => [
                          ...prev,
                          {
                            id: `rem_${Date.now()}`,
                            offsetMinutes: -30,
                            text: "Через 30 минут начинаем эфир!",
                            includeRoomButton: true,
                            roomButtonLabel: "Войти в комнату",
                          },
                        ])
                      }
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      <PlusIcon className="mr-1 size-3.5" />
                      Добавить напоминание
                    </Button>
                  </div>

                  <div className="space-y-2.5">
                    {editReminders.map((rem, idx) => (
                      <div
                        className="space-y-2 rounded-lg border bg-muted/20 p-3"
                        key={rem.id}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground text-xs">
                              Смещение (мин, -60 = за час):
                            </span>
                            <Input
                              className="h-8 w-24 font-mono text-xs"
                              onChange={(e) => {
                                const next = [...editReminders]
                                next[idx] = {
                                  ...rem,
                                  offsetMinutes: Number(e.target.value) || 0,
                                }
                                setEditReminders(next)
                              }}
                              type="number"
                              value={rem.offsetMinutes}
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs">Кнопка комнаты</span>
                            <Switch
                              checked={rem.includeRoomButton !== false}
                              onCheckedChange={(checked) => {
                                const next = [...editReminders]
                                next[idx] = {
                                  ...rem,
                                  includeRoomButton: checked,
                                }
                                setEditReminders(next)
                              }}
                            />
                            <Button
                              onClick={() =>
                                setEditReminders((prev) =>
                                  prev.filter((_, i) => i !== idx),
                                )
                              }
                              size="icon"
                              type="button"
                              variant="ghost"
                            >
                              <XIcon className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                        <Textarea
                          className="min-h-14 text-xs"
                          onChange={(e) => {
                            const next = [...editReminders]
                            next[idx] = { ...rem, text: e.target.value }
                            setEditReminders(next)
                          }}
                          value={rem.text}
                        />
                        {rem.includeRoomButton !== false && (
                          <Input
                            className="h-8 text-xs"
                            onChange={(e) => {
                              const next = [...editReminders]
                              next[idx] = {
                                ...rem,
                                roomButtonLabel: e.target.value,
                              }
                              setEditReminders(next)
                            }}
                            placeholder="Текст кнопки входа (например: Подключиться к эфиру)"
                            value={rem.roomButtonLabel ?? ""}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </TabsContent>

              {/* TAB 3: ENROLLMENTS */}
              <TabsContent className="space-y-3" value="enrollments">
                <div className="flex items-center justify-between">
                  <div className="text-muted-foreground text-xs">
                    Показаны зарегистрированные участники, прогресс отправки
                    цепочки и время следующего слота.
                  </div>
                  <Button
                    disabled={isLoadingEnrollments}
                    onClick={() => loadEventEnrollments(editTarget.id)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {isLoadingEnrollments ? (
                      <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                    ) : (
                      <RefreshCwIcon className="mr-1.5 size-3.5" />
                    )}
                    Обновить
                  </Button>
                </div>

                {enrollments.length === 0 && !isLoadingEnrollments ? (
                  <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground text-sm">
                    На этот вебинар пока нет зарегистрированных участников.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Участник</TableHead>
                          <TableHead>Канал</TableHead>
                          <TableHead>Прогресс слотов</TableHead>
                          <TableHead>Следующее сообщение</TableHead>
                          <TableHead>Статус</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {enrollments.map((enr) => {
                          const pct =
                            enr.totalSlots > 0
                              ? Math.round(
                                  (enr.sentCount / enr.totalSlots) * 100,
                                )
                              : 0
                          return (
                            <TableRow key={enr.id}>
                              <TableCell className="text-xs">
                                <div className="font-medium text-sm">
                                  {enr.contactName || "Подписчик"}
                                </div>
                                {enr.contactPhone && (
                                  <div className="text-muted-foreground">
                                    {enr.contactPhone}
                                  </div>
                                )}
                                {enr.contactId && (
                                  <Link
                                    className="mt-0.5 inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
                                    href={`/space/${workspaceId}/contacts/${enr.contactId}`}
                                  >
                                    Карточка CRM
                                    <ExternalLinkIcon className="size-3" />
                                  </Link>
                                )}
                              </TableCell>
                              <TableCell>
                                <Badge variant="outline">
                                  {enr.channel.toUpperCase()}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-xs tabular-nums">
                                    {enr.sentCount} / {enr.totalSlots}
                                  </span>
                                  <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                                    <div
                                      className="h-full rounded-full bg-emerald-500"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell className="text-xs">
                                {enr.nextDueAt
                                  ? formatEventDateTimeSafe(
                                      enr.nextDueAt,
                                      editTarget.timezone,
                                    )
                                  : "Все отправлены"}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    enr.status === "active"
                                      ? "default"
                                      : "secondary"
                                  }
                                >
                                  {enr.status === "active"
                                    ? "В цепочке"
                                    : "Завершён"}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          )}

          <DialogFooter>
            <Button
              onClick={() => setEditTarget(null)}
              type="button"
              variant="outline"
            >
              Закрыть
            </Button>
            {editTab !== "enrollments" && (
              <Button
                disabled={isUpdating}
                onClick={handleSaveEdit}
                type="button"
              >
                {isUpdating && (
                  <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                )}
                Сохранить изменения
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 1-Click Reschedule Dialog */}
      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setRescheduleTarget(null)
          }
        }}
        open={Boolean(rescheduleTarget)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("webinars.rescheduleButton")}</DialogTitle>
            <DialogDescription>
              {t("webinars.rescheduleDescription")}
            </DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={handleReschedule}>
            <div className="grid gap-1.5">
              <Label htmlFor="rs-starts">{t("webinars.fields.startsAt")}</Label>
              <Input
                className="dark:[color-scheme:dark]"
                id="rs-starts"
                onChange={(e) => setRescheduleStartsAt(e.target.value)}
                required
                type="datetime-local"
                value={rescheduleStartsAt}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rs-room">{t("webinars.fields.roomUrl")}</Label>
              <Input
                id="rs-room"
                onChange={(e) => setRescheduleRoomUrl(e.target.value)}
                required
                type="url"
                value={rescheduleRoomUrl}
              />
            </div>
            <DialogFooter>
              <DialogClose
                render={
                  <Button type="button" variant="outline">
                    {t("actions.cancel")}
                  </Button>
                }
              />
              <Button disabled={isRescheduling} type="submit">
                {isRescheduling && (
                  <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                )}
                {t("webinars.applyReschedule")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setDeleteTarget(null)
          }
        }}
        open={Boolean(deleteTarget)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Удалить вебинар «{deleteTarget?.name}»?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Все запланированные неотправленные напоминания участникам эфира{" "}
              <code className="font-mono text-xs">{deleteTarget?.slug}</code>{" "}
              будут отменены и удалены.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
            >
              {isDeleting && (
                <Loader2Icon className="mr-1.5 size-4 animate-spin" />
              )}
              Удалить вебинар
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
