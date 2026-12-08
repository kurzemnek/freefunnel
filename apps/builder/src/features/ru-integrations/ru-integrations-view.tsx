"use client"

import {
  type RobokassaAlgorithm,
  RU_CRM_PROVIDERS,
  RU_PAYMENT_PROVIDERS,
  RU_PROVIDER_META,
  type RuCrmProvider,
  type RuIntegrationEventDto,
  type RuIntegrationEventStatus,
  type RuIntegrationProvider,
  type RuIntegrationRuleDto,
  type RuPaymentProvider,
} from "@chatbotx.io/business/ru-integrations/schema"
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
import {
  AlertCircleIcon,
  Building2Icon,
  CheckCircle2Icon,
  CopyIcon,
  CreditCardIcon,
  ExternalLinkIcon,
  HistoryIcon,
  Loader2Icon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useAction } from "next-safe-action/hooks"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import {
  createRuIntegrationRuleAction,
  deleteRuIntegrationRuleAction,
  runRuIntegrationTestAction,
  updateRuIntegrationRuleAction,
} from "./actions"

const NONE_VALUE = "__none__"

type SimpleOption = {
  id: string
  name: string
}

export type RuIntegrationsViewProps = {
  workspaceId: string
  publicBaseUrl: string
  rules: RuIntegrationRuleDto[]
  events: RuIntegrationEventDto[]
  tags: SimpleOption[]
  flows: SimpleOption[]
  compact?: boolean
}

function narrowSelect(val: unknown): string {
  if (typeof val !== "string" || val === NONE_VALUE) {
    return ""
  }
  return val
}

function toSelectValue(val: string, options: { value: string }[]): string {
  if (!val) {
    return NONE_VALUE
  }
  return options.some((o) => o.value === val) ? val : NONE_VALUE
}

function formatDateTimeRu(date: Date | string | null | undefined): string {
  if (!date) {
    return "—"
  }
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) {
    return "—"
  }
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(d)
  } catch {
    return d.toISOString()
  }
}

function formatAmountRu(
  amount: string | null,
  currency: string | null,
): string {
  if (!amount) {
    return "—"
  }
  const num = Number(amount)
  if (Number.isFinite(num)) {
    const formatted = new Intl.NumberFormat("ru-RU", {
      maximumFractionDigits: 2,
    }).format(num)
    return `${formatted} ${(currency || "RUB").toUpperCase()}`
  }
  return `${amount} ${(currency || "RUB").toUpperCase()}`
}

function renderEventStatusBadge(status: RuIntegrationEventStatus) {
  if (status === "processed") {
    return <Badge variant="secondary">Обработано</Badge>
  }
  if (status === "unmatched") {
    return <Badge variant="outline">Контакт не найден</Badge>
  }
  if (status === "duplicate") {
    return <Badge variant="outline">Дубликат</Badge>
  }
  return <Badge variant="destructive">Ошибка</Badge>
}

const ROBOKASSA_ALGO_OPTIONS: {
  value: RobokassaAlgorithm
  label: string
}[] = [
  { value: "auto", label: "Автоопределение (MD5 или SHA256)" },
  { value: "md5", label: "MD5 (по умолчанию в Robokassa)" },
  { value: "sha256", label: "SHA256" },
]

export function RuIntegrationsView({
  workspaceId,
  publicBaseUrl,
  rules,
  events,
  tags,
  flows,
  compact = false,
}: RuIntegrationsViewProps) {
  const router = useRouter()

  const paymentRules = useMemo(
    () => rules.filter((r) => r.kind === "payment_inbound"),
    [rules],
  )
  const crmRules = useMemo(
    () => rules.filter((r) => r.kind === "crm_outbound"),
    [rules],
  )

  const tagNameById = useMemo(
    () => new Map(tags.map((tag) => [tag.id, tag.name])),
    [tags],
  )
  const flowNameById = useMemo(
    () => new Map(flows.map((flow) => [flow.id, flow.name])),
    [flows],
  )

  const tagSelectOptions = useMemo(
    () => [
      { value: NONE_VALUE, label: "— Не присваивать тег —" },
      ...tags.map((tag) => ({ value: tag.id, label: tag.name })),
    ],
    [tags],
  )
  const flowSelectOptions = useMemo(
    () => [
      { value: NONE_VALUE, label: "— Не запускать сценарий —" },
      ...flows.map((flow) => ({ value: flow.id, label: flow.name })),
    ],
    [flows],
  )

  const paymentProviderOptions = useMemo(
    () =>
      RU_PAYMENT_PROVIDERS.map((id) => ({
        value: id,
        label: `${RU_PROVIDER_META[id].label} — ${RU_PROVIDER_META[id].subtitle}`,
      })),
    [],
  )
  const crmProviderOptions = useMemo(
    () =>
      RU_CRM_PROVIDERS.map((id) => ({
        value: id,
        label: `${RU_PROVIDER_META[id].label} — ${RU_PROVIDER_META[id].subtitle}`,
      })),
    [],
  )

  // Payment Dialog State
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [editingPaymentRule, setEditingPaymentRule] =
    useState<RuIntegrationRuleDto | null>(null)
  const [payProvider, setPayProvider] = useState<RuPaymentProvider>("yookassa")
  const [payName, setPayName] = useState("Оплаты ЮKassa")
  const [paySecret, setPaySecret] = useState("")
  const [payAssignTagId, setPayAssignTagId] = useState("")
  const [payTriggerFlowId, setPayTriggerFlowId] = useState("")
  const [payRobokassaAlgo, setPayRobokassaAlgo] =
    useState<RobokassaAlgorithm>("auto")

  // CRM Dialog State
  const [crmModalOpen, setCrmModalOpen] = useState(false)
  const [editingCrmRule, setEditingCrmRule] =
    useState<RuIntegrationRuleDto | null>(null)
  const [crmProvider, setCrmProvider] = useState<RuCrmProvider>("bitrix24")
  const [crmName, setCrmName] = useState("Основной Битрикс24")
  const [crmSecret, setCrmSecret] = useState("")
  const [crmSubdomain, setCrmSubdomain] = useState("")
  const [crmPipelineId, setCrmPipelineId] = useState("")
  const [crmStatusId, setCrmStatusId] = useState("")
  const [crmSyncPayments, setCrmSyncPayments] = useState(true)

  // Delete & Test State
  const [deleteTarget, setDeleteTarget] = useState<RuIntegrationRuleDto | null>(
    null,
  )
  const [testingRuleId, setTestingRuleId] = useState<string | null>(null)
  const [togglingRuleId, setTogglingRuleId] = useState<string | null>(null)

  const { executeAsync: executeCreate, isPending: isCreating } = useAction(
    createRuIntegrationRuleAction.bind(null, workspaceId),
  )
  const { executeAsync: executeUpdate, isPending: isUpdating } = useAction(
    updateRuIntegrationRuleAction.bind(null, workspaceId),
  )
  const { executeAsync: executeDelete, isPending: isDeleting } = useAction(
    deleteRuIntegrationRuleAction.bind(null, workspaceId),
  )
  const { executeAsync: executeTest } = useAction(
    runRuIntegrationTestAction.bind(null, workspaceId),
  )

  const buildWebhookUrl = (token: string) =>
    `${publicBaseUrl}/api/public/ru-webhooks/${token}`

  const copyText = (value: string, label = "Адрес вебхука скопирован") => {
    navigator.clipboard.writeText(value)
    toast.success(label)
  }

  const openCreatePaymentModal = () => {
    setEditingPaymentRule(null)
    setPayProvider("yookassa")
    setPayName("Оплаты ЮKassa")
    setPaySecret("")
    setPayAssignTagId("")
    setPayTriggerFlowId("")
    setPayRobokassaAlgo("auto")
    setPaymentModalOpen(true)
  }

  const openEditPaymentModal = (rule: RuIntegrationRuleDto) => {
    setEditingPaymentRule(rule)
    setPayProvider(rule.provider as RuPaymentProvider)
    setPayName(rule.name)
    setPaySecret("")
    setPayAssignTagId(rule.assignTagId ?? "")
    setPayTriggerFlowId(rule.triggerFlowId ?? "")
    setPayRobokassaAlgo(rule.config.robokassaAlgorithm ?? "auto")
    setPaymentModalOpen(true)
  }

  const openCreateCrmModal = () => {
    setEditingCrmRule(null)
    setCrmProvider("bitrix24")
    setCrmName("Основной Битрикс24")
    setCrmSecret("")
    setCrmSubdomain("")
    setCrmPipelineId("")
    setCrmStatusId("")
    setCrmSyncPayments(true)
    setCrmModalOpen(true)
  }

  const openEditCrmModal = (rule: RuIntegrationRuleDto) => {
    setEditingCrmRule(rule)
    setCrmProvider(rule.provider as RuCrmProvider)
    setCrmName(rule.name)
    setCrmSecret("")
    setCrmSubdomain(rule.config.subdomain ?? "")
    setCrmPipelineId(
      rule.config.pipelineId ? String(rule.config.pipelineId) : "",
    )
    setCrmStatusId(rule.config.statusId ? String(rule.config.statusId) : "")
    setCrmSyncPayments(rule.config.syncPayments !== false)
    setCrmModalOpen(true)
  }

  const handlePaymentProviderChange = (nextVal: unknown) => {
    if (typeof nextVal !== "string") {
      return
    }
    const nextProvider = nextVal as RuPaymentProvider
    setPayProvider(nextProvider)
    if (!editingPaymentRule) {
      setPayName(`Оплаты ${RU_PROVIDER_META[nextProvider].label}`)
    }
  }

  const handleCrmProviderChange = (nextVal: unknown) => {
    if (typeof nextVal !== "string") {
      return
    }
    const nextProvider = nextVal as RuCrmProvider
    setCrmProvider(nextProvider)
    if (!editingCrmRule) {
      setCrmName(`Основной ${RU_PROVIDER_META[nextProvider].label}`)
    }
  }

  const handleSavePaymentRule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!payName.trim()) {
      toast.error("Укажите название подключения")
      return
    }

    const config =
      payProvider === "robokassa"
        ? { robokassaAlgorithm: payRobokassaAlgo }
        : {}

    if (editingPaymentRule) {
      const res = await executeUpdate({
        id: editingPaymentRule.id,
        name: payName.trim(),
        secretValue: paySecret.trim() || null,
        assignTagId: payAssignTagId || null,
        triggerFlowId: payTriggerFlowId || null,
        config,
      })
      if (res?.serverError || res?.validationErrors) {
        toast.error(
          res.serverError ?? "Проверьте корректность настроек подключения",
        )
        return
      }
      toast.success("Настройки платёжной системы сохранены")
      setPaymentModalOpen(false)
      router.refresh()
      return
    }

    if (!paySecret.trim()) {
      toast.error("Укажите секретный ключ платёжной системы")
      return
    }

    const res = await executeCreate({
      kind: "payment_inbound",
      provider: payProvider,
      name: payName.trim(),
      active: true,
      secretValue: paySecret.trim(),
      assignTagId: payAssignTagId || null,
      triggerFlowId: payTriggerFlowId || null,
      config,
    })

    if (res?.serverError || res?.validationErrors || !res?.data) {
      toast.error(res?.serverError ?? "Не удалось создать подключение")
      return
    }

    toast.success(
      "Платёжная система подключена — скопируйте персональный URL вебхука",
    )
    setEditingPaymentRule(res.data)
    setPaySecret("")
    router.refresh()
  }

  const handleSaveCrmRule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!crmName.trim()) {
      toast.error("Укажите название CRM-подключения")
      return
    }

    const parsedPipeline = crmPipelineId.trim()
      ? Number.parseInt(crmPipelineId.trim(), 10)
      : null
    const parsedStatus = crmStatusId.trim()
      ? Number.parseInt(crmStatusId.trim(), 10)
      : null

    if (
      (parsedPipeline !== null &&
        (!Number.isFinite(parsedPipeline) || parsedPipeline <= 0)) ||
      (parsedStatus !== null &&
        (!Number.isFinite(parsedStatus) || parsedStatus <= 0))
    ) {
      toast.error("ID воронки и ID этапа должны быть положительными числами")
      return
    }

    const config = {
      subdomain: crmProvider === "amocrm" ? crmSubdomain.trim() : undefined,
      pipelineId: crmProvider === "amocrm" ? parsedPipeline : null,
      statusId: crmProvider === "amocrm" ? parsedStatus : null,
      syncPayments: crmSyncPayments,
    }

    if (editingCrmRule) {
      const res = await executeUpdate({
        id: editingCrmRule.id,
        name: crmName.trim(),
        secretValue: crmSecret.trim() || null,
        config,
      })
      if (res?.serverError || res?.validationErrors) {
        toast.error(res.serverError ?? "Проверьте настройки CRM")
        return
      }
      toast.success("Настройки CRM сохранены")
      setCrmModalOpen(false)
      router.refresh()
      return
    }

    if (!crmSecret.trim()) {
      toast.error("Укажите URL вебхука или токен доступа CRM")
      return
    }

    const res = await executeCreate({
      kind: "crm_outbound",
      provider: crmProvider,
      name: crmName.trim(),
      active: true,
      secretValue: crmSecret.trim(),
      config,
    })

    if (res?.serverError || res?.validationErrors) {
      toast.error(res?.serverError ?? "Не удалось подключить CRM")
      return
    }

    toast.success("CRM подключена")
    setCrmModalOpen(false)
    router.refresh()
  }

  const handleToggleActive = async (
    rule: RuIntegrationRuleDto,
    nextActive: boolean,
  ) => {
    setTogglingRuleId(rule.id)
    try {
      const res = await executeUpdate({
        id: rule.id,
        active: nextActive,
      })
      if (res?.serverError) {
        toast.error(res.serverError)
        return
      }
      toast.success(
        nextActive ? "Подключение включено" : "Подключение приостановлено",
      )
      router.refresh()
    } finally {
      setTogglingRuleId(null)
    }
  }

  const handleRunTest = async (rule: RuIntegrationRuleDto) => {
    setTestingRuleId(rule.id)
    try {
      const res = await executeTest({ ruleId: rule.id })
      if (res?.serverError || !res?.data) {
        toast.error(res?.serverError ?? "Проверка завершилась с ошибкой")
        router.refresh()
        return
      }
      toast.success(res.data.message)
      router.refresh()
    } finally {
      setTestingRuleId(null)
    }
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
    toast.success("Подключение удалено")
    setDeleteTarget(null)
    router.refresh()
  }

  const currentPayMeta = RU_PROVIDER_META[payProvider]
  const currentCrmMeta = RU_PROVIDER_META[crmProvider]
  const modalWebhookUrl = editingPaymentRule
    ? buildWebhookUrl(editingPaymentRule.webhookToken)
    : `${publicBaseUrl}/api/public/ru-webhooks/<создастся-после-сохранения>`

  return (
    <div className="flex w-full flex-col gap-6">
      {!compact && (
        <PageHeader
          description="Прямой приём уведомлений об оплате из ЮKassa, Prodamus, GetCourse, Robokassa и Т-Кассы с автоматической выдачей тега и запуском сценария в боте, а также передача лидов и оплат в Битрикс24 и amoCRM."
          title="Оплаты и CRM РФ"
        />
      )}

      <Tabs className="w-full gap-5" defaultValue="payments">
        <TabsList className="w-fit max-w-full overflow-x-auto">
          <TabsTrigger value="payments">
            <CreditCardIcon className="size-4" />
            Приём оплат РФ
          </TabsTrigger>
          <TabsTrigger value="crm">
            <Building2Icon className="size-4" />
            CRM-системы РФ
          </TabsTrigger>
          <TabsTrigger value="events">
            <HistoryIcon className="size-4" />
            Журнал событий ({events.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: INBOUND PAYMENTS */}
        <TabsContent className="flex flex-col gap-4" value="payments">
          <Card>
            <CardHeader className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <CardTitle className="text-base">
                  Платёжные вебхуки и выдача доступов в боте
                </CardTitle>
                <CardDescription className="mt-1">
                  Каждое подключение получает изолированный адрес с проверкой
                  криптографической подписи и защитой от повторной отправки
                  сценария при дублях уведомлений.
                </CardDescription>
              </div>
              <Button
                className="shrink-0"
                onClick={openCreatePaymentModal}
                type="button"
              >
                <PlusIcon className="mr-1.5 size-4" />
                Подключить платёжную систему
              </Button>
            </CardHeader>

            <CardContent>
              {paymentRules.length === 0 ? (
                <div className="space-y-3 rounded-lg border bg-muted/20 p-5">
                  <div className="space-y-1">
                    <div className="font-medium text-sm">
                      Платёжные системы пока не подключены
                    </div>
                    <p className="max-w-2xl text-muted-foreground text-sm">
                      Подключите кассу за 2 минуты без сторонних коннекторов:
                      бот сам найдёт покупателя по Telegram ID, телефону или
                      email и отправит сценарий после оплаты.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {RU_PAYMENT_PROVIDERS.map((providerId) => (
                      <Badge key={providerId} variant="secondary">
                        {RU_PROVIDER_META[providerId].label}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {paymentRules.map((rule) => {
                    const meta =
                      RU_PROVIDER_META[rule.provider as RuIntegrationProvider]
                    const webhookUrl = buildWebhookUrl(rule.webhookToken)
                    const tagName = rule.assignTagId
                      ? tagNameById.get(rule.assignTagId)
                      : null
                    const flowName = rule.triggerFlowId
                      ? flowNameById.get(rule.triggerFlowId)
                      : null
                    const isTesting = testingRuleId === rule.id

                    return (
                      <div
                        className="flex flex-col gap-3 rounded-lg border p-4"
                        key={rule.id}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-base">
                                {rule.name}
                              </span>
                              <Badge variant="secondary">
                                {meta?.label ?? rule.provider}
                              </Badge>
                              {!rule.active && (
                                <Badge variant="outline">Приостановлено</Badge>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-xs">
                              {rule.secretHint && (
                                <span>Ключ: {rule.secretHint}</span>
                              )}
                              <span className="tabular-nums">
                                Событий: {rule.eventsCount}
                              </span>
                              <span>
                                Последнее: {formatDateTimeRu(rule.lastEventAt)}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div className="mr-1 flex items-center gap-2 text-muted-foreground text-xs">
                              <Switch
                                checked={rule.active}
                                disabled={togglingRuleId === rule.id}
                                onCheckedChange={(checked) =>
                                  handleToggleActive(rule, checked)
                                }
                              />
                              <span>{rule.active ? "Активно" : "Выкл."}</span>
                            </div>

                            <Button
                              disabled={isTesting}
                              onClick={() => handleRunTest(rule)}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              {isTesting ? (
                                <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                              ) : (
                                <PlayIcon className="mr-1.5 size-3.5" />
                              )}
                              Проверить подпись (тест)
                            </Button>

                            <Button
                              onClick={() => openEditPaymentModal(rule)}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              <PencilIcon className="mr-1.5 size-3.5" />
                              Настроить
                            </Button>

                            <Button
                              onClick={() => setDeleteTarget(rule)}
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              <Trash2Icon className="size-4 text-muted-foreground" />
                            </Button>
                          </div>
                        </div>

                        <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-2.5 sm:flex-row sm:items-center sm:justify-between">
                          <div className="truncate font-mono text-xs">
                            {webhookUrl}
                          </div>
                          <Button
                            className="shrink-0"
                            onClick={() => copyText(webhookUrl)}
                            size="sm"
                            type="button"
                            variant="secondary"
                          >
                            <CopyIcon className="mr-1.5 size-3.5" />
                            Скопировать URL
                          </Button>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                          <span className="text-muted-foreground">
                            Тег после оплаты:{" "}
                            <strong className="font-medium text-foreground">
                              {tagName ?? "не выбран"}
                            </strong>
                          </span>
                          <span className="text-muted-foreground">
                            Сценарий бота:{" "}
                            <strong className="font-medium text-foreground">
                              {flowName ?? "не выбран"}
                            </strong>
                          </span>
                        </div>

                        {rule.lastError && (
                          <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive text-xs">
                            <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
                            <span>{rule.lastError}</span>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: OUTBOUND CRM */}
        <TabsContent className="flex flex-col gap-4" value="crm">
          <Card>
            <CardHeader className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <CardTitle className="text-base">
                  Передача сделок и оплат в Битрикс24 и amoCRM
                </CardTitle>
                <CardDescription className="mt-1">
                  Отправляйте входящие оплаты и тестовые заявки напрямую в
                  воронку отдела продаж по защищённому соединению.
                </CardDescription>
              </div>
              <Button
                className="shrink-0"
                onClick={openCreateCrmModal}
                type="button"
              >
                <PlusIcon className="mr-1.5 size-4" />
                Подключить CRM
              </Button>
            </CardHeader>

            <CardContent>
              {crmRules.length === 0 ? (
                <div className="space-y-3 rounded-lg border bg-muted/20 p-5">
                  <div className="space-y-1">
                    <div className="font-medium text-sm">
                      CRM-системы пока не подключены
                    </div>
                    <p className="max-w-2xl text-muted-foreground text-sm">
                      Добавьте входящий вебхук Битрикс24 или долгосрочный токен
                      amoCRM, чтобы автоматически создавать сделки с контактами,
                      суммой заказа и UTM-метками.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {RU_CRM_PROVIDERS.map((providerId) => (
                      <Badge key={providerId} variant="secondary">
                        {RU_PROVIDER_META[providerId].label}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {crmRules.map((rule) => {
                    const meta =
                      RU_PROVIDER_META[rule.provider as RuIntegrationProvider]
                    const isTesting = testingRuleId === rule.id

                    return (
                      <div
                        className="flex flex-col gap-3 rounded-lg border p-4"
                        key={rule.id}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-base">
                                {rule.name}
                              </span>
                              <Badge variant="secondary">
                                {meta?.label ?? rule.provider}
                              </Badge>
                              {!rule.active && (
                                <Badge variant="outline">Приостановлено</Badge>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-xs">
                              {rule.provider === "amocrm" &&
                                rule.config.subdomain && (
                                  <span>Аккаунт: {rule.config.subdomain}</span>
                                )}
                              {rule.secretHint && (
                                <span>Доступ: {rule.secretHint}</span>
                              )}
                              {rule.config.pipelineId && (
                                <span className="tabular-nums">
                                  Воронка: #{rule.config.pipelineId}
                                </span>
                              )}
                              {rule.config.statusId && (
                                <span className="tabular-nums">
                                  Этап: #{rule.config.statusId}
                                </span>
                              )}
                              <span className="tabular-nums">
                                Выгружено: {rule.eventsCount}
                              </span>
                              <span>
                                Последнее: {formatDateTimeRu(rule.lastEventAt)}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div className="mr-1 flex items-center gap-2 text-muted-foreground text-xs">
                              <Switch
                                checked={rule.active}
                                disabled={togglingRuleId === rule.id}
                                onCheckedChange={(checked) =>
                                  handleToggleActive(rule, checked)
                                }
                              />
                              <span>{rule.active ? "Активно" : "Выкл."}</span>
                            </div>

                            <Button
                              disabled={isTesting}
                              onClick={() => handleRunTest(rule)}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              {isTesting ? (
                                <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2Icon className="mr-1.5 size-3.5" />
                              )}
                              Отправить тестовый лид
                            </Button>

                            <Button
                              onClick={() => openEditCrmModal(rule)}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              <PencilIcon className="mr-1.5 size-3.5" />
                              Настроить
                            </Button>

                            <Button
                              onClick={() => setDeleteTarget(rule)}
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              <Trash2Icon className="size-4 text-muted-foreground" />
                            </Button>
                          </div>
                        </div>

                        {rule.lastError && (
                          <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive text-xs">
                            <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
                            <span>{rule.lastError}</span>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: EVENT LOG */}
        <TabsContent className="flex flex-col gap-4" value="events">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Журнал оплат и синхронизации с CRM
              </CardTitle>
              <CardDescription>
                Последние обработанные уведомления платёжных систем, тестовые
                проверки подписи и выгрузки лидов в CRM.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {events.length === 0 ? (
                <div className="rounded-lg border bg-muted/20 p-6 text-center text-muted-foreground text-sm">
                  Событий пока нет. Подключите платёжную систему или CRM и
                  нажмите кнопку тестовой проверки.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Время</TableHead>
                        <TableHead>Система</TableHead>
                        <TableHead>Заказ / ID</TableHead>
                        <TableHead>Сумма</TableHead>
                        <TableHead>Покупатель / Контакт</TableHead>
                        <TableHead>Статус</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {events.map((ev) => {
                        const providerLabel = ev.provider
                          ? RU_PROVIDER_META[ev.provider]?.label
                          : null

                        return (
                          <TableRow key={ev.id}>
                            <TableCell className="whitespace-nowrap text-muted-foreground text-xs tabular-nums">
                              {formatDateTimeRu(ev.createdAt)}
                            </TableCell>
                            <TableCell className="text-sm">
                              <div className="font-medium">
                                {providerLabel ?? "Интеграция"}
                              </div>
                              {ev.ruleName && (
                                <div className="text-muted-foreground text-xs">
                                  {ev.ruleName}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="font-mono text-xs">
                              {ev.externalId}
                            </TableCell>
                            <TableCell className="whitespace-nowrap font-medium text-sm tabular-nums">
                              {formatAmountRu(ev.amount, ev.currency)}
                            </TableCell>
                            <TableCell className="text-xs">
                              <div>
                                {ev.contactName || ev.buyerIdentifier || "—"}
                              </div>
                              {ev.contactId && (
                                <Link
                                  className="mt-0.5 inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
                                  href={`/space/${workspaceId}/contacts/${ev.contactId}`}
                                >
                                  Карточка контакта
                                  <ExternalLinkIcon className="size-3" />
                                </Link>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-col items-start gap-1">
                                {renderEventStatusBadge(ev.status)}
                                <span className="max-w-xs text-muted-foreground text-xs">
                                  {ev.summary}
                                </span>
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* PAYMENT CONNECT / EDIT MODAL */}
      <Dialog onOpenChange={setPaymentModalOpen} open={paymentModalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto overflow-x-hidden sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingPaymentRule
                ? `Настройка: ${editingPaymentRule.name}`
                : "Подключить платёжную систему"}
            </DialogTitle>
            <DialogDescription>
              Настройте приём HTTP-уведомлений об оплате и автоматические
              действия с контактом в боте.
            </DialogDescription>
          </DialogHeader>

          <form
            className="flex flex-col gap-4"
            onSubmit={handleSavePaymentRule}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid min-w-0 gap-1.5">
                <Label>Платёжная система</Label>
                <Select
                  disabled={Boolean(editingPaymentRule)}
                  items={paymentProviderOptions}
                  onValueChange={handlePaymentProviderChange}
                  value={payProvider}
                >
                  <SelectTrigger className="w-full min-w-0 overflow-hidden">
                    <SelectValue className="truncate" />
                  </SelectTrigger>
                  <SelectContent>
                    {paymentProviderOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor="ru-pay-name">Название в проекте</Label>
                <Input
                  id="ru-pay-name"
                  onChange={(e) => setPayName(e.target.value)}
                  placeholder="Основная касса курса"
                  required
                  value={payName}
                />
              </div>
            </div>

            {/* 3-Step Russian Setup Guide inside Modal */}
            <div className="rounded-lg border bg-muted/30 p-3.5 text-sm">
              <div className="font-medium">
                Пошаговая настройка {currentPayMeta.label} (3 шага)
              </div>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground text-xs leading-relaxed">
                {currentPayMeta.setupSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>

              <div className="mt-3 flex flex-col gap-2 rounded-md border bg-background p-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="truncate font-mono text-xs">
                  {modalWebhookUrl}
                </div>
                {editingPaymentRule && (
                  <Button
                    className="shrink-0"
                    onClick={() => copyText(modalWebhookUrl)}
                    size="sm"
                    type="button"
                    variant="secondary"
                  >
                    <CopyIcon className="mr-1.5 size-3.5" />
                    Скопировать
                  </Button>
                )}
              </div>

              <p className="mt-2 text-muted-foreground text-xs">
                {currentPayMeta.buyerMappingHint}
              </p>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="ru-pay-secret">
                {currentPayMeta.secretLabel}
              </Label>
              <Input
                autoComplete="off"
                id="ru-pay-secret"
                onChange={(e) => setPaySecret(e.target.value)}
                placeholder={
                  editingPaymentRule
                    ? `Оставьте пустым, чтобы сохранить текущий (${editingPaymentRule.secretHint ?? "сохранён"})`
                    : currentPayMeta.secretPlaceholder
                }
                required={!editingPaymentRule}
                type="password"
                value={paySecret}
              />
              <p className="text-muted-foreground text-xs">
                {currentPayMeta.secretHelp}
              </p>
            </div>

            {payProvider === "robokassa" && (
              <div className="grid gap-1.5">
                <Label>Алгоритм контрольной подписи Robokassa</Label>
                <Select
                  items={ROBOKASSA_ALGO_OPTIONS}
                  onValueChange={(val) => {
                    if (val === "auto" || val === "md5" || val === "sha256") {
                      setPayRobokassaAlgo(val)
                    }
                  }}
                  value={payRobokassaAlgo}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROBOKASSA_ALGO_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid min-w-0 gap-1.5">
                <Label>Присвоить тег после оплаты</Label>
                <Select
                  items={tagSelectOptions}
                  onValueChange={(val) => setPayAssignTagId(narrowSelect(val))}
                  value={toSelectValue(payAssignTagId, tagSelectOptions)}
                >
                  <SelectTrigger className="w-full min-w-0 overflow-hidden">
                    <SelectValue className="truncate" />
                  </SelectTrigger>
                  <SelectContent>
                    {tagSelectOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid min-w-0 gap-1.5">
                <Label>Запустить сценарий бота после оплаты</Label>
                <Select
                  items={flowSelectOptions}
                  onValueChange={(val) =>
                    setPayTriggerFlowId(narrowSelect(val))
                  }
                  value={toSelectValue(payTriggerFlowId, flowSelectOptions)}
                >
                  <SelectTrigger className="w-full min-w-0 overflow-hidden">
                    <SelectValue className="truncate" />
                  </SelectTrigger>
                  <SelectContent>
                    {flowSelectOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter className="gap-2">
              {editingPaymentRule && (
                <Button
                  disabled={testingRuleId === editingPaymentRule.id}
                  onClick={() => handleRunTest(editingPaymentRule)}
                  type="button"
                  variant="secondary"
                >
                  {testingRuleId === editingPaymentRule.id ? (
                    <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                  ) : (
                    <PlayIcon className="mr-1.5 size-4" />
                  )}
                  Проверить подпись (тест)
                </Button>
              )}
              <DialogClose
                render={
                  <Button type="button" variant="outline">
                    Закрыть
                  </Button>
                }
              />
              <Button disabled={isCreating || isUpdating} type="submit">
                {(isCreating || isUpdating) && (
                  <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                )}
                {editingPaymentRule
                  ? "Сохранить изменения"
                  : "Сохранить и получить URL"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CRM CONNECT / EDIT MODAL */}
      <Dialog onOpenChange={setCrmModalOpen} open={crmModalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto overflow-x-hidden sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingCrmRule
                ? `Настройка CRM: ${editingCrmRule.name}`
                : "Подключить CRM-систему"}
            </DialogTitle>
            <DialogDescription>
              Настройте автоматическую выгрузку сделок и оплат в отдел продаж.
            </DialogDescription>
          </DialogHeader>

          <form className="flex flex-col gap-4" onSubmit={handleSaveCrmRule}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid min-w-0 gap-1.5">
                <Label>CRM-система</Label>
                <Select
                  disabled={Boolean(editingCrmRule)}
                  items={crmProviderOptions}
                  onValueChange={handleCrmProviderChange}
                  value={crmProvider}
                >
                  <SelectTrigger className="w-full min-w-0 overflow-hidden">
                    <SelectValue className="truncate" />
                  </SelectTrigger>
                  <SelectContent>
                    {crmProviderOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor="ru-crm-name">Название подключения</Label>
                <Input
                  id="ru-crm-name"
                  onChange={(e) => setCrmName(e.target.value)}
                  placeholder="Отдел продаж"
                  required
                  value={crmName}
                />
              </div>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3.5 text-sm">
              <div className="font-medium">
                Как подключить {currentCrmMeta.label}
              </div>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground text-xs leading-relaxed">
                {currentCrmMeta.setupSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>

            {crmProvider === "amocrm" && (
              <>
                <div className="grid gap-1.5">
                  <Label htmlFor="ru-amo-subdomain">
                    Адрес аккаунта amoCRM
                  </Label>
                  <Input
                    id="ru-amo-subdomain"
                    onChange={(e) => setCrmSubdomain(e.target.value)}
                    placeholder="company.amocrm.ru"
                    required
                    value={crmSubdomain}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="ru-amo-pipeline">
                      ID воронки (необязательно)
                    </Label>
                    <Input
                      id="ru-amo-pipeline"
                      inputMode="numeric"
                      onChange={(e) => setCrmPipelineId(e.target.value)}
                      placeholder="Например 7412301"
                      value={crmPipelineId}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="ru-amo-status">
                      ID этапа (необязательно)
                    </Label>
                    <Input
                      id="ru-amo-status"
                      inputMode="numeric"
                      onChange={(e) => setCrmStatusId(e.target.value)}
                      placeholder="Например 61590214"
                      value={crmStatusId}
                    />
                  </div>
                </div>
              </>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor="ru-crm-secret">
                {currentCrmMeta.secretLabel}
              </Label>
              <Input
                autoComplete="off"
                id="ru-crm-secret"
                onChange={(e) => setCrmSecret(e.target.value)}
                placeholder={
                  editingCrmRule
                    ? `Оставьте пустым, чтобы сохранить текущий (${editingCrmRule.secretHint ?? "сохранён"})`
                    : currentCrmMeta.secretPlaceholder
                }
                required={!editingCrmRule}
                type={crmProvider === "amocrm" ? "password" : "url"}
                value={crmSecret}
              />
              <p className="text-muted-foreground text-xs">
                {currentCrmMeta.secretHelp}
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-md border p-3">
              <div className="space-y-0.5">
                <div className="font-medium text-sm">
                  Передавать успешные оплаты в эту CRM
                </div>
                <div className="text-muted-foreground text-xs">
                  Автоматически создавать сделку при получении подтверждённой
                  оплаты из подключённых касс.
                </div>
              </div>
              <Switch
                checked={crmSyncPayments}
                onCheckedChange={setCrmSyncPayments}
              />
            </div>

            <DialogFooter>
              <DialogClose
                render={
                  <Button type="button" variant="outline">
                    Отмена
                  </Button>
                }
              />
              <Button disabled={isCreating || isUpdating} type="submit">
                {(isCreating || isUpdating) && (
                  <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                )}
                Сохранить
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DELETE CONFIRMATION */}
      <AlertDialog
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
          }
        }}
        open={Boolean(deleteTarget)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить подключение?</AlertDialogTitle>
            <AlertDialogDescription>
              Подключение «{deleteTarget?.name}» и связанный журнал событий
              будут удалены. Входящие вебхуки по старому адресу перестанут
              приниматься.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={handleConfirmDelete}
            >
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
