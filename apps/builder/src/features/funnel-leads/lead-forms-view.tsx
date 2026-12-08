"use client"

import type { FunnelLeadFormStats } from "@chatbotx.io/business"
import type {
  FunnelLeadSubmissionModel,
  WebinarEventModel,
} from "@chatbotx.io/database/types"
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
  ArrowRightIcon,
  CheckCircle2Icon,
  CodeIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileSpreadsheetIcon,
  FilesIcon,
  Loader2Icon,
  MoonIcon,
  PencilIcon,
  PlusCircleIcon,
  SunIcon,
  Trash2Icon,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import { MaxMessengerIcon } from "@/icons/max"
import {
  createFunnelLeadFormAction,
  deleteFunnelLeadFormAction,
  duplicateFunnelLeadFormAction,
  updateFunnelLeadFormAction,
} from "./actions"

const NONE_VALUE = "__none__"
const ALL_FORMS_VALUE = "__all__"
const LEADING_AT_RE = /^@/

type PublicFormItem = {
  id: string
  name: string
  slug: string
  active: boolean
  allowedOrigins: string[]
  telegramInboxId: string | null
  maxInboxId: string | null
  welcomeFlowTelegramId: string | null
  welcomeFlowMaxId: string | null
  webinarEventId: string | null
  metrikaCounterId: string | null
  metrikaGoalLead: string
  metrikaGoalBot: string
  googleSpreadsheetId: string | null
  googleSheetTab: string
  hasMetrikaToken: boolean
  hasGoogleCredentials: boolean
  stats: FunnelLeadFormStats
}

function narrowSelect(val: unknown, emptySentinel = NONE_VALUE): string {
  if (typeof val !== "string" || val === emptySentinel) {
    return ""
  }
  return val
}

function toSelectValue(
  val: string,
  options: Array<{ value: string }>,
  emptySentinel = NONE_VALUE,
): string {
  if (!val) {
    return emptySentinel
  }
  return options.some((o) => o.value === val) ? val : emptySentinel
}

function formatDateTimeRu(date: Date | string): string {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(date))
  } catch {
    return String(date)
  }
}

export function LeadFormsView({
  workspaceId,
  publicBaseUrl,
  forms,
  submissions,
  inboxes,
  flows,
  webinars,
}: {
  workspaceId: string
  publicBaseUrl: string
  forms: PublicFormItem[]
  submissions: FunnelLeadSubmissionModel[]
  inboxes: Array<{ id: string; name: string; channel: string }>
  flows: Array<{ id: string; name: string }>
  webinars: WebinarEventModel[]
}) {
  const t = useTranslations()
  const router = useRouter()

  const telegramInboxes = inboxes.filter((i) => i.channel === "telegram")
  const maxInboxes = inboxes.filter((i) => i.channel === "max")

  // Create / Edit Dialog state
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingForm, setEditingForm] = useState<PublicFormItem | null>(null)

  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [active, setActive] = useState(true)
  const [originsRaw, setOriginsRaw] = useState("")
  const [telegramInboxId, setTelegramInboxId] = useState(
    telegramInboxes[0]?.id ?? "",
  )
  const [maxInboxId, setMaxInboxId] = useState(maxInboxes[0]?.id ?? "")
  const [welcomeFlowTelegramId, setWelcomeFlowTelegramId] = useState("")
  const [welcomeFlowMaxId, setWelcomeFlowMaxId] = useState("")
  const [webinarEventId, setWebinarEventId] = useState("")
  const [metrikaCounterId, setMetrikaCounterId] = useState("")
  const [metrikaOauthToken, setMetrikaOauthToken] = useState("")
  const [clearMetrikaToken, setClearMetrikaToken] = useState(false)
  const [metrikaGoalLead, setMetrikaGoalLead] = useState("ff_site_lead")
  const [metrikaGoalBot, setMetrikaGoalBot] = useState("ff_bot_registered")
  const [googleSpreadsheetId, setGoogleSpreadsheetId] = useState("")
  const [googleSheetTab, setGoogleSheetTab] = useState("Лиды")
  const [googleServiceAccountJson, setGoogleServiceAccountJson] = useState("")
  const [clearGoogleCredentials, setClearGoogleCredentials] = useState(false)

  // Embed Code Modal state (3 tabs)
  const [snippetForm, setSnippetForm] = useState<PublicFormItem | null>(null)
  const [snippetTab, setSnippetTab] = useState<string>("widget")
  const [widgetTheme, setWidgetTheme] = useState<"light" | "dark">("light")
  const [widgetTitle, setWidgetTitle] = useState(
    "Получите материалы в удобном мессенджере",
  )

  // Delete AlertDialog
  const [deleteTarget, setDeleteTarget] = useState<PublicFormItem | null>(null)

  // Submissions table filter
  const [selectedFormFilter, setSelectedFormFilter] = useState<string>("")

  // Bound actions
  const { executeAsync: executeCreate, isPending: isCreating } = useAction(
    createFunnelLeadFormAction.bind(null, workspaceId),
  )
  const { executeAsync: executeUpdate, isPending: isUpdating } = useAction(
    updateFunnelLeadFormAction.bind(null, workspaceId),
  )
  const { executeAsync: executeDuplicate, isPending: isDuplicating } =
    useAction(duplicateFunnelLeadFormAction.bind(null, workspaceId))
  const { executeAsync: executeDelete, isPending: isDeleting } = useAction(
    deleteFunnelLeadFormAction.bind(null, workspaceId),
  )

  const isSaving = isCreating || isUpdating

  // Select options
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
  const flowSelectOptions = [
    { value: NONE_VALUE, label: "— Стандартный сценарий —" },
    ...flows.map((f) => ({ value: f.id, label: f.name })),
  ]
  const webinarSelectOptions = [
    { value: NONE_VALUE, label: "— Без вебинара —" },
    ...webinars.map((w) => ({ value: w.id, label: w.name })),
  ]
  const formFilterOptions = [
    { value: ALL_FORMS_VALUE, label: "Все точки приёма лидов" },
    ...forms.map((f) => ({ value: f.id, label: `${f.name} (${f.slug})` })),
  ]

  const formNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const f of forms) {
      map.set(f.id, f.name)
    }
    return map
  }, [forms])

  const filteredSubmissions = useMemo(() => {
    if (!selectedFormFilter) {
      return submissions
    }
    return submissions.filter((s) => s.formId === selectedFormFilter)
  }, [submissions, selectedFormFilter])

  const openForCreate = () => {
    setEditingForm(null)
    setName("")
    setSlug("")
    setActive(true)
    setOriginsRaw("")
    setTelegramInboxId(telegramInboxes[0]?.id ?? "")
    setMaxInboxId(maxInboxes[0]?.id ?? "")
    setWelcomeFlowTelegramId("")
    setWelcomeFlowMaxId("")
    setWebinarEventId("")
    setMetrikaCounterId("")
    setMetrikaOauthToken("")
    setClearMetrikaToken(false)
    setMetrikaGoalLead("ff_site_lead")
    setMetrikaGoalBot("ff_bot_registered")
    setGoogleSpreadsheetId("")
    setGoogleSheetTab("Лиды")
    setGoogleServiceAccountJson("")
    setClearGoogleCredentials(false)
    setDialogOpen(true)
  }

  const openForEdit = (form: PublicFormItem) => {
    setEditingForm(form)
    setName(form.name)
    setSlug(form.slug)
    setActive(form.active)
    setOriginsRaw(form.allowedOrigins.join(", "))
    setTelegramInboxId(form.telegramInboxId ?? "")
    setMaxInboxId(form.maxInboxId ?? "")
    setWelcomeFlowTelegramId(form.welcomeFlowTelegramId ?? "")
    setWelcomeFlowMaxId(form.welcomeFlowMaxId ?? "")
    setWebinarEventId(form.webinarEventId ?? "")
    setMetrikaCounterId(form.metrikaCounterId ?? "")
    setMetrikaOauthToken("")
    setClearMetrikaToken(false)
    setMetrikaGoalLead(form.metrikaGoalLead || "ff_site_lead")
    setMetrikaGoalBot(form.metrikaGoalBot || "ff_bot_registered")
    setGoogleSpreadsheetId(form.googleSpreadsheetId ?? "")
    setGoogleSheetTab(form.googleSheetTab || "Лиды")
    setGoogleServiceAccountJson("")
    setClearGoogleCredentials(false)
    setDialogOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanSlug = slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")

    if (!(name.trim() && cleanSlug.length >= 2)) {
      toast.error("Укажите название и латинский код формы (минимум 2 символа)")
      return
    }

    const allowedOrigins = originsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    const commonPayload = {
      name: name.trim(),
      slug: cleanSlug,
      kind: "embed_form" as const,
      allowedOrigins,
      telegramInboxId: telegramInboxId || null,
      maxInboxId: maxInboxId || null,
      welcomeFlowTelegramId: welcomeFlowTelegramId || null,
      welcomeFlowMaxId: welcomeFlowMaxId || null,
      webinarEventId: webinarEventId || null,
      metrikaCounterId: metrikaCounterId.trim() || null,
      metrikaGoalLead: metrikaGoalLead.trim() || "ff_site_lead",
      metrikaGoalBot: metrikaGoalBot.trim() || "ff_bot_registered",
      googleSpreadsheetId: googleSpreadsheetId.trim() || null,
      googleSheetTab: googleSheetTab.trim() || "Лиды",
    }

    if (editingForm) {
      const res = await executeUpdate({
        id: editingForm.id,
        active,
        ...commonPayload,
        ...(metrikaOauthToken.trim()
          ? { metrikaOauthToken: metrikaOauthToken.trim() }
          : {}),
        ...(clearMetrikaToken ? { clearMetrikaToken: true } : {}),
        ...(googleServiceAccountJson.trim()
          ? { googleServiceAccountJson: googleServiceAccountJson.trim() }
          : {}),
        ...(clearGoogleCredentials ? { clearGoogleCredentials: true } : {}),
      })
      if (res?.serverError || res?.validationErrors) {
        toast.error(res.serverError ?? "Проверьте поля формы приёма лидов")
        return
      }
      toast.success("Настройки формы обновлены")
    } else {
      const res = await executeCreate({
        ...commonPayload,
        metrikaOauthToken: metrikaOauthToken.trim() || null,
        googleServiceAccountJson: googleServiceAccountJson.trim() || null,
      })
      if (res?.serverError || res?.validationErrors) {
        toast.error(res.serverError ?? "Проверьте поля формы приёма лидов")
        return
      }
      toast.success(t("leadForms.createdToast"))
    }

    setDialogOpen(false)
    setEditingForm(null)
    router.refresh()
  }

  const handleDuplicate = async (form: PublicFormItem) => {
    const res = await executeDuplicate({ id: form.id })
    if (res?.serverError) {
      toast.error(res.serverError)
      return
    }
    toast.success(`Создана копия «${form.name}»`)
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
    toast.success(t("leadForms.deletedToast"))
    setDeleteTarget(null)
    router.refresh()
  }

  const buildWidgetSnippet = (slugValue: string) =>
    `<script src="${publicBaseUrl}/api/public/funnel-leads/${slugValue}/embed.js" defer></script>
<div
  data-ff-widget="${slugValue}"
  data-theme="${widgetTheme}"
  data-title="${widgetTitle.replace(/"/g, "&quot;")}"
></div>`

  const buildTildaSnippet = (slugValue: string) =>
    `<!-- Вставьте в блок T123 (HTML-код) ниже вашей формы Tilda -->
<script src="${publicBaseUrl}/api/public/funnel-leads/${slugValue}/embed.js" defer></script>
<div data-ff-tilda="${slugValue}" data-channel="telegram"></div>`

  const buildHtmlSdkSnippet = (slugValue: string) =>
    `<script src="${publicBaseUrl}/api/public/funnel-leads/${slugValue}/embed.js" defer></script>
<form data-ff-lead-form="${slugValue}">
  <input name="name" placeholder="Ваше имя" required />
  <input name="phone" type="tel" placeholder="+7 (999) 000-00-00" required />
  <input name="_hp" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" />
  <select name="chosenChannel">
    <option value="telegram">Открыть в Telegram</option>
    <option value="max">Открыть в MAX</option>
  </select>
  <button type="submit">Продолжить в мессенджере</button>
</form>

<!-- Или программный вызов из React / Vue / кастомного скрипта:
const out = await window.FreeFunnelLead.submit({ name, phone, chosenChannel: "telegram" });
if (out.ok && out.telegramUrl) window.location.href = out.telegramUrl;
-->`

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        actions={
          <Button onClick={openForCreate} size="sm" type="button">
            <PlusCircleIcon className="mr-1.5 size-4" />
            {t("leadForms.createButton")}
          </Button>
        }
        description={t("leadForms.subtitle")}
        title={t("leadForms.title")}
      />

      {/* Create / Edit Lead Form Dialog */}
      <Dialog onOpenChange={setDialogOpen} open={dialogOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingForm
                ? `Настройки формы «${editingForm.name}»`
                : t("leadForms.createButton")}
            </DialogTitle>
            <DialogDescription>
              {t("leadForms.createDescription")}
            </DialogDescription>
          </DialogHeader>

          <form className="flex flex-col gap-4" onSubmit={handleSave}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="lf-name">{t("leadForms.fields.name")}</Label>
                <Input
                  id="lf-name"
                  onChange={(e) => {
                    setName(e.target.value)
                    if (!(editingForm || slug)) {
                      setSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/^-|-$/g, "") || "webinar-signup",
                      )
                    }
                  }}
                  placeholder="Форма регистрации на вебинар"
                  required
                  value={name}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="lf-slug">{t("leadForms.fields.slug")}</Label>
                <Input
                  id="lf-slug"
                  onChange={(e) => setSlug(e.target.value)}
                  pattern="[a-z0-9\-]+"
                  placeholder="webinar-signup"
                  required
                  value={slug}
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="lf-origins">
                {t("leadForms.fields.allowedOrigins")}
              </Label>
              <Input
                id="lf-origins"
                onChange={(e) => setOriginsRaw(e.target.value)}
                placeholder="https://mysite.ru, https://project.tilda.ws"
                value={originsRaw}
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
                <Label>Сценарий при старте в Telegram</Label>
                <Select
                  items={flowSelectOptions}
                  onValueChange={(val) =>
                    setWelcomeFlowTelegramId(narrowSelect(val))
                  }
                  value={toSelectValue(
                    welcomeFlowTelegramId,
                    flowSelectOptions,
                  )}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {flowSelectOptions.map((o) => (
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

              <div className="grid gap-1.5">
                <Label>Сценарий при старте в MAX</Label>
                <Select
                  items={flowSelectOptions}
                  onValueChange={(val) =>
                    setWelcomeFlowMaxId(narrowSelect(val))
                  }
                  value={toSelectValue(welcomeFlowMaxId, flowSelectOptions)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {flowSelectOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label>{t("leadForms.fields.webinar")}</Label>
              <Select
                items={webinarSelectOptions}
                onValueChange={(val) => setWebinarEventId(narrowSelect(val))}
                value={toSelectValue(webinarEventId, webinarSelectOptions)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {webinarSelectOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Yandex Metrika Offline Conversions */}
            <div className="space-y-3 border-t pt-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="lf-mc">
                    {t("leadForms.fields.metrikaCounterId")}
                  </Label>
                  <Input
                    id="lf-mc"
                    onChange={(e) => setMetrikaCounterId(e.target.value)}
                    placeholder="98765432"
                    value={metrikaCounterId}
                  />
                </div>
                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <Label htmlFor="lf-mt">
                      {t("leadForms.fields.metrikaOauthToken")}
                    </Label>
                    {editingForm?.hasMetrikaToken && !clearMetrikaToken && (
                      <div className="flex items-center gap-1">
                        <Badge variant="secondary">
                          <CheckCircle2Icon className="mr-1 size-3 text-emerald-600 dark:text-emerald-400" />
                          ✓ Токен сохранён
                        </Badge>
                        <Button
                          className="h-5 px-1.5 text-[11px]"
                          onClick={() => setClearMetrikaToken(true)}
                          size="sm"
                          type="button"
                          variant="ghost"
                        >
                          Сбросить
                        </Button>
                      </div>
                    )}
                  </div>
                  <Input
                    id="lf-mt"
                    onChange={(e) => {
                      setMetrikaOauthToken(e.target.value)
                      if (e.target.value.trim()) {
                        setClearMetrikaToken(false)
                      }
                    }}
                    placeholder={
                      editingForm?.hasMetrikaToken && !clearMetrikaToken
                        ? "Оставьте пустым, чтобы сохранить текущий"
                        : "y0_AgAAAA..."
                    }
                    type="password"
                    value={metrikaOauthToken}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label>Цель заявки с сайта</Label>
                  <Input
                    onChange={(e) => setMetrikaGoalLead(e.target.value)}
                    placeholder="ff_site_lead"
                    value={metrikaGoalLead}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label>Цель старта в боте</Label>
                  <Input
                    onChange={(e) => setMetrikaGoalBot(e.target.value)}
                    placeholder="ff_bot_registered"
                    value={metrikaGoalBot}
                  />
                </div>
              </div>
            </div>

            {/* Google Sheets Integration */}
            <div className="space-y-3 border-t pt-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="lf-gs">
                    {t("leadForms.fields.googleSpreadsheetId")}
                  </Label>
                  <Input
                    id="lf-gs"
                    onChange={(e) => setGoogleSpreadsheetId(e.target.value)}
                    placeholder="1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
                    value={googleSpreadsheetId}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="lf-gstab">Лист таблицы</Label>
                  <Input
                    id="lf-gstab"
                    onChange={(e) => setGoogleSheetTab(e.target.value)}
                    placeholder="Лиды"
                    value={googleSheetTab}
                  />
                </div>
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="lf-gsa">
                    {t("leadForms.fields.googleServiceAccountJson")}
                  </Label>
                  {editingForm?.hasGoogleCredentials &&
                    !clearGoogleCredentials && (
                      <div className="flex items-center gap-1.5">
                        <Badge variant="secondary">
                          <CheckCircle2Icon className="mr-1 size-3 text-emerald-600 dark:text-emerald-400" />
                          ✓ Токен сохранён
                        </Badge>
                        <Button
                          className="h-5 px-1.5 text-[11px]"
                          onClick={() => setClearGoogleCredentials(true)}
                          size="sm"
                          type="button"
                          variant="ghost"
                        >
                          Сбросить
                        </Button>
                      </div>
                    )}
                </div>
                <Textarea
                  className="min-h-20 font-mono text-xs"
                  id="lf-gsa"
                  onChange={(e) => {
                    setGoogleServiceAccountJson(e.target.value)
                    if (e.target.value.trim()) {
                      setClearGoogleCredentials(false)
                    }
                  }}
                  placeholder={
                    editingForm?.hasGoogleCredentials && !clearGoogleCredentials
                      ? "Ключ сервисного аккаунта сохранён. Вставьте новый JSON только для замены."
                      : '{"client_email":"...","private_key":"-----BEGIN PRIVATE KEY-----..."}'
                  }
                  value={googleServiceAccountJson}
                />
              </div>
            </div>

            {editingForm && (
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="space-y-0.5 pr-4">
                  <div className="font-medium text-sm">
                    Приём заявок включён
                  </div>
                  <p className="text-muted-foreground text-xs">
                    Отключённая форма временно отклоняет входящие отправки
                  </p>
                </div>
                <Switch checked={active} onCheckedChange={setActive} />
              </div>
            )}

            <DialogFooter>
              <DialogClose
                render={
                  <Button type="button" variant="outline">
                    {t("actions.cancel")}
                  </Button>
                }
              />
              <Button disabled={isSaving} type="submit">
                {isSaving && (
                  <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                )}
                {t("actions.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Active Forms Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSpreadsheetIcon className="size-4" />
            {t("leadForms.activeFormsTitle")}
          </CardTitle>
          <CardDescription>{t("leadForms.metrikaGoalsHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("leadForms.fields.name")}</TableHead>
                  <TableHead>{t("leadForms.stats.siteLeads")}</TableHead>
                  <TableHead>{t("leadForms.stats.claimedInBot")}</TableHead>
                  <TableHead>{t("leadForms.integrationsColumn")}</TableHead>
                  <TableHead className="text-right">
                    {t("webinars.actionsColumn")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {forms.map((form) => {
                  const cr =
                    form.stats.totalSubmissions > 0
                      ? Math.round(
                          (form.stats.claimedInBot /
                            form.stats.totalSubmissions) *
                            100,
                        )
                      : 0
                  return (
                    <TableRow key={form.id}>
                      <TableCell>
                        <div className="flex items-center gap-2 font-medium">
                          <span>{form.name}</span>
                          {!form.active && (
                            <Badge variant="outline">Отключена</Badge>
                          )}
                        </div>
                        <div className="font-mono text-muted-foreground text-xs">
                          /api/public/funnel-leads/{form.slug}
                        </div>
                      </TableCell>
                      <TableCell className="font-medium font-mono tabular-nums">
                        {form.stats.totalSubmissions}
                      </TableCell>
                      <TableCell>
                        <span className="font-medium font-mono tabular-nums">
                          {form.stats.claimedInBot}
                        </span>{" "}
                        <span className="text-muted-foreground text-xs">
                          ({cr}%)
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {form.metrikaCounterId && (
                            <Badge variant="secondary">
                              {form.hasMetrikaToken
                                ? `Метрика Офлайн #${form.metrikaCounterId} ✓`
                                : `Метрика #${form.metrikaCounterId}`}
                            </Badge>
                          )}
                          {form.googleSpreadsheetId && (
                            <Badge variant="secondary">
                              {form.hasGoogleCredentials
                                ? `Sheets (${form.googleSheetTab}) ✓`
                                : "Sheets (без ключа)"}
                            </Badge>
                          )}
                          {!(
                            form.metrikaCounterId || form.googleSpreadsheetId
                          ) && (
                            <span className="text-muted-foreground text-xs">
                              UTM + CRM склейка
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            onClick={() => {
                              setSnippetForm(form)
                              setSnippetTab("widget")
                            }}
                            size="sm"
                            type="button"
                            variant="secondary"
                          >
                            <CodeIcon className="mr-1 size-3.5" />
                            {t("leadForms.embedButton")}
                          </Button>
                          <Button
                            onClick={() => openForEdit(form)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <PencilIcon className="mr-1 size-3.5" />
                            Изменить
                          </Button>
                          <Button
                            disabled={isDuplicating}
                            onClick={() => handleDuplicate(form)}
                            size="sm"
                            title="Дублировать"
                            type="button"
                            variant="ghost"
                          >
                            <FilesIcon className="size-3.5" />
                          </Button>
                          <Button
                            onClick={() => setDeleteTarget(form)}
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
                {forms.length === 0 && (
                  <TableRow>
                    <TableCell
                      className="py-8 text-center text-muted-foreground"
                      colSpan={5}
                    >
                      {t("leadForms.emptyState")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Enriched Recent Submissions Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              {t("leadForms.recentSubmissionsTitle")}
            </CardTitle>
            <CardDescription>
              Заявки с внешних сайтов, статус перехода в мессенджер и отметки о
              выгрузке в Яндекс Метрику и Google Таблицы.
            </CardDescription>
          </div>

          {forms.length > 0 && (
            <Select
              items={formFilterOptions}
              onValueChange={(val) =>
                setSelectedFormFilter(narrowSelect(val, ALL_FORMS_VALUE))
              }
              value={toSelectValue(
                selectedFormFilter,
                formFilterOptions,
                ALL_FORMS_VALUE,
              )}
            >
              <SelectTrigger className="w-full sm:w-64" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {formFilterOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </CardHeader>
        <CardContent>
          {filteredSubmissions.length === 0 ? (
            <div className="rounded-xl border border-border/80 border-dashed bg-muted/30 px-6 py-8 text-center text-muted-foreground text-sm">
              {selectedFormFilter
                ? "По выбранной форме пока нет ни одной заявки."
                : "Заявок с форм пока нет — встройте код на сайт или отправьте тестовую заявку."}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Дата</TableHead>
                    <TableHead>Форма</TableHead>
                    <TableHead>Имя / Контакт</TableHead>
                    <TableHead>UTM / yclid</TableHead>
                    <TableHead>Синхронизация</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSubmissions.slice(0, 50).map((sub) => (
                    <TableRow key={sub.id}>
                      <TableCell className="whitespace-nowrap text-muted-foreground text-xs">
                        {formatDateTimeRu(sub.createdAt)}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-medium">
                          {formNameById.get(sub.formId) ?? "Форма"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-sm">
                          {sub.name || "—"}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {[sub.phone, sub.email].filter(Boolean).join(" · ") ||
                            sub.claimCode}
                        </div>
                        {sub.contactId && (
                          <Link
                            className="mt-0.5 inline-flex items-center gap-1 font-medium text-primary text-xs underline underline-offset-2"
                            href={`/space/${workspaceId}/contacts/${sub.contactId}`}
                          >
                            Открыть контакт
                            <ExternalLinkIcon className="size-3" />
                          </Link>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>
                          {[sub.utmSource, sub.utmMedium, sub.utmCampaign]
                            .filter(Boolean)
                            .join(" / ") || "Прямой заход"}
                        </div>
                        {sub.yclid && (
                          <div className="font-mono text-[11px] text-muted-foreground">
                            yclid: {sub.yclid}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {sub.claimedAt ? (
                            <Badge>
                              В боте (
                              {(
                                sub.claimedChannel ??
                                sub.chosenChannel ??
                                "bot"
                              ).toUpperCase()}
                              ) ✓
                            </Badge>
                          ) : (
                            <Badge variant="outline">Ожидает /start</Badge>
                          )}
                          {(sub.metrikaLeadUploadedAt ||
                            sub.metrikaBotUploadedAt) && (
                            <Badge variant="secondary">Метрика ✓</Badge>
                          )}
                          {sub.sheetsSyncedAt && (
                            <Badge variant="secondary">Sheets ✓</Badge>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3-Tab Embed Code & Live Widget Modal */}
      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setSnippetForm(null)
          }
        }}
        open={Boolean(snippetForm)}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto overflow-x-hidden sm:max-w-3xl">
          <DialogHeader className="min-w-0">
            <DialogTitle>
              Код интеграции для сайта — {snippetForm?.name}
            </DialogTitle>
            <DialogDescription>
              Выберите удобный способ подключения: готовый изолированный Shadow
              DOM виджет, перехват стандартной формы Tilda или собственную
              HTML-верстку.
            </DialogDescription>
          </DialogHeader>

          {snippetForm && (
            <Tabs
              className="w-full min-w-0"
              onValueChange={(val) => setSnippetTab(String(val))}
              value={snippetTab}
            >
              <TabsList className="mb-3 w-full justify-start overflow-x-auto">
                <TabsTrigger className="px-2.5 py-1.5 text-xs" value="widget">
                  Готовый виджет
                </TabsTrigger>
                <TabsTrigger className="px-2.5 py-1.5 text-xs" value="tilda">
                  Тильда (Zero Block / BF)
                </TabsTrigger>
                <TabsTrigger className="px-2.5 py-1.5 text-xs" value="html">
                  Своя HTML-форма / JS SDK
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Shadow DOM Widget + Live Preview */}
              <TabsContent className="min-w-0 space-y-4" value="widget">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-[240px] flex-1 space-y-1">
                    <Label className="text-xs">Заголовок внутри виджета</Label>
                    <Input
                      className="h-8 text-xs"
                      onChange={(e) => setWidgetTitle(e.target.value)}
                      value={widgetTitle}
                    />
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border bg-muted p-0.5">
                    <Button
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setWidgetTheme("light")}
                      size="sm"
                      type="button"
                      variant={widgetTheme === "light" ? "default" : "ghost"}
                    >
                      <SunIcon className="mr-1 size-3.5" />
                      Светлая
                    </Button>
                    <Button
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setWidgetTheme("dark")}
                      size="sm"
                      type="button"
                      variant={widgetTheme === "dark" ? "default" : "ghost"}
                    >
                      <MoonIcon className="mr-1 size-3.5" />
                      Тёмная
                    </Button>
                  </div>
                </div>

                {/* Live Visual Preview of Shadow DOM Widget */}
                <div
                  className={`flex justify-center rounded-2xl border p-6 transition-colors ${
                    widgetTheme === "dark" ? "bg-[#0B0C0F]" : "bg-[#F5F5F3]"
                  }`}
                >
                  <div
                    className={`w-full max-w-[400px] rounded-[22px] border p-7 ${
                      widgetTheme === "dark"
                        ? "border-white/[0.09] bg-[#131519] text-[#F3F4F6] shadow-[0_20px_44px_-16px_rgba(0,0,0,0.6)]"
                        : "border-black/[0.08] bg-white text-[#111315] shadow-[0_1px_2px_rgba(0,0,0,0.03),0_18px_40px_-16px_rgba(15,23,42,0.07)]"
                    }`}
                  >
                    <span
                      className={`block font-medium text-xs ${
                        widgetTheme === "dark"
                          ? "text-[#93A0FF]"
                          : "text-[#3B43D6]"
                      }`}
                    >
                      Мгновенный доступ
                    </span>
                    <div className="mt-2 font-semibold text-lg leading-tight tracking-tight">
                      {widgetTitle}
                    </div>
                    <p
                      className={`mt-1.5 text-xs leading-relaxed ${
                        widgetTheme === "dark"
                          ? "text-[#9CA3AF]"
                          : "text-[#525860]"
                      }`}
                    >
                      Оставьте контакты и выберите мессенджер — бот сразу
                      отправит доступ.
                    </p>
                    <div className="mt-4 space-y-2">
                      <div
                        className={`flex h-11 items-center rounded-xl border px-3.5 text-xs ${
                          widgetTheme === "dark"
                            ? "border-white/[0.12] bg-[#0D0F13] text-[#6B7280]"
                            : "border-black/[0.12] bg-white text-[#8C949E]"
                        }`}
                      >
                        Ваше имя
                      </div>
                      <div
                        className={`flex h-11 items-center rounded-xl border px-3.5 text-xs ${
                          widgetTheme === "dark"
                            ? "border-white/[0.12] bg-[#0D0F13] text-[#6B7280]"
                            : "border-black/[0.12] bg-white text-[#8C949E]"
                        }`}
                      >
                        +7 (999) 000-00-00
                      </div>
                    </div>
                    <div className="mt-4 space-y-2">
                      <div className="flex h-12 items-center justify-between rounded-[13px] bg-[#229ED9] px-4 font-medium text-white text-xs">
                        <span>Продолжить в Telegram</span>
                        <ArrowRightIcon
                          className="size-4 opacity-80"
                          strokeWidth={1.75}
                        />
                      </div>
                      {snippetForm.maxInboxId && (
                        <div className="flex h-12 items-center justify-between rounded-[13px] bg-[#5B4BFF] px-4 font-medium text-white text-xs">
                          <span className="flex items-center gap-2">
                            <MaxMessengerIcon className="size-4 rounded-[4px]" />
                            Продолжить в MAX
                          </span>
                          <ArrowRightIcon
                            className="size-4 opacity-80"
                            strokeWidth={1.75}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <pre className="max-w-full overflow-x-auto rounded-lg border bg-muted p-3.5 font-mono text-xs">
                  {buildWidgetSnippet(snippetForm.slug)}
                </pre>

                <DialogFooter>
                  <Button
                    onClick={() => {
                      navigator.clipboard.writeText(
                        buildWidgetSnippet(snippetForm.slug),
                      )
                      toast.success(t("webinars.copiedToast"))
                    }}
                    type="button"
                  >
                    <CopyIcon className="mr-2 size-4" />
                    Скопировать код виджета
                  </Button>
                </DialogFooter>
              </TabsContent>

              {/* Tab 2: Tilda Native Hook */}
              <TabsContent className="min-w-0 space-y-4" value="tilda">
                <div className="rounded-lg border bg-muted/30 p-3.5 text-xs leading-relaxed">
                  <ol className="list-inside list-decimal space-y-1.5">
                    <li>
                      Создайте обычную форму в <strong>Zero Block</strong> или
                      стандартном блоке <strong>BF</strong> с полями{" "}
                      <code className="rounded bg-muted px-1">Name</code> и{" "}
                      <code className="rounded bg-muted px-1">Phone</code>.
                    </li>
                    <li>
                      Добавьте на страницу блок <strong>T123 (HTML-код)</strong>{" "}
                      и вставьте код ниже.
                    </li>
                    <li>
                      После успешной отправки формы скрипт автоматически
                      перехватит событие{" "}
                      <code className="rounded bg-muted px-1">
                        tildaform:aftersuccess
                      </code>
                      , склеит UTM,{" "}
                      <code className="rounded bg-muted px-1">yclid</code> и{" "}
                      <code className="rounded bg-muted px-1">_ym_uid</code> и
                      переведёт пользователя в бота.
                    </li>
                  </ol>
                </div>

                <pre className="max-w-full overflow-x-auto rounded-lg border bg-muted p-3.5 font-mono text-xs">
                  {buildTildaSnippet(snippetForm.slug)}
                </pre>

                <DialogFooter>
                  <Button
                    onClick={() => {
                      navigator.clipboard.writeText(
                        buildTildaSnippet(snippetForm.slug),
                      )
                      toast.success(t("webinars.copiedToast"))
                    }}
                    type="button"
                  >
                    <CopyIcon className="mr-2 size-4" />
                    Скопировать код для Tilda (T123)
                  </Button>
                </DialogFooter>
              </TabsContent>

              {/* Tab 3: Custom HTML Form / JS SDK */}
              <TabsContent className="min-w-0 space-y-4" value="html">
                <pre className="max-w-full overflow-x-auto rounded-lg border bg-muted p-3.5 font-mono text-xs">
                  {buildHtmlSdkSnippet(snippetForm.slug)}
                </pre>

                <DialogFooter>
                  <Button
                    onClick={() => {
                      navigator.clipboard.writeText(
                        buildHtmlSdkSnippet(snippetForm.slug),
                      )
                      toast.success(t("webinars.copiedToast"))
                    }}
                    type="button"
                  >
                    <CopyIcon className="mr-2 size-4" />
                    Скопировать HTML / SDK код
                  </Button>
                </DialogFooter>
              </TabsContent>
            </Tabs>
          )}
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
              Удалить форму «{deleteTarget?.name}»?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Внешние виджеты и формы с кодом{" "}
              <code className="font-mono text-xs">{deleteTarget?.slug}</code>{" "}
              перестанут принимать заявки. Это действие необратимо.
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
              Удалить форму
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
