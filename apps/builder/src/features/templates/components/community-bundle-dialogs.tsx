"use client"

import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Button, buttonVariants } from "@chatbotx.io/ui/components/ui/button"
import { Checkbox } from "@chatbotx.io/ui/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@chatbotx.io/ui/components/ui/dialog"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import { Textarea } from "@chatbotx.io/ui/components/ui/textarea"
import {
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileUpIcon,
  FolderDownIcon,
  Loader2Icon,
  Share2Icon,
  ShieldAlertIcon,
  SmartphoneIcon,
  WorkflowIcon,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useRef, useState } from "react"
import { toast } from "sonner"
import {
  exportCommunityBundleAction,
  importCommunityBundleAction,
  previewCommunityBundleAction,
} from "../actions/community-bundle.action"

export type CommunityBundleSummaryDto = {
  name: string
  description: string
  authorName: string
  flowsCount: number
  miniLandingsCount: number
  aiAgentsCount: number
  tagsCount: number
  customFieldsCount: number
  triggersCount: number
}

export type WorkspaceFlowOption = {
  id: string
  name: string
  folderName?: string
}

export type WorkspaceMiniLandingOption = {
  id: string
  name: string
  slug: string
}

type ImportReceiptState = {
  summary: CommunityBundleSummaryDto
  installedFlowsCount: number
  installedFlowIds: string[]
  createdMiniLandings: Array<{ id: string; name: string; slug: string }>
  strippedScripts: boolean
  warningsCount: number
}

type ExportGeneratedState = {
  code: string
  jsonString: string
  summary: CommunityBundleSummaryDto
}

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
}

const NON_SLUG_RE = /[^a-z0-9-]+/g
const MULTI_DASH_RE = /-+/g
const EDGE_DASH_RE = /^-+|-+$/g

export function downloadBundleJsonFile(name: string, jsonString: string) {
  const slug =
    Array.from(name.trim().toLowerCase())
      .map((ch) => CYRILLIC_TO_LATIN[ch] ?? ch)
      .join("")
      .replace(NON_SLUG_RE, "-")
      .replace(MULTI_DASH_RE, "-")
      .replace(EDGE_DASH_RE, "")
      .slice(0, 60)
      .replace(EDGE_DASH_RE, "") || "freefunnel-bundle"

  const blob = new Blob([jsonString], { type: "application/json" })
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = objectUrl
  anchor.download = `${slug}.freefunnel.json`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(objectUrl)
}

function BundleSummaryBlock({
  summary,
}: {
  summary: CommunityBundleSummaryDto
}) {
  const stats = [
    { label: "Сценарии", count: summary.flowsCount },
    { label: "Мини-лендинги", count: summary.miniLandingsCount },
    { label: "ИИ-агенты", count: summary.aiAgentsCount },
    { label: "Теги", count: summary.tagsCount },
    { label: "Поля", count: summary.customFieldsCount },
    ...(summary.triggersCount > 0
      ? [{ label: "Триггеры", count: summary.triggersCount }]
      : []),
  ]

  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3.5">
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-medium text-foreground text-sm">{summary.name}</p>
          {summary.authorName && (
            <span className="text-muted-foreground text-xs">
              Автор: {summary.authorName}
            </span>
          )}
        </div>
        {summary.description && (
          <p className="text-muted-foreground text-xs leading-relaxed">
            {summary.description}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {stats.map((item) => (
          <Badge
            key={item.label}
            variant={item.count > 0 ? "secondary" : "outline"}
          >
            {item.label}: {item.count}
          </Badge>
        ))}
      </div>
    </div>
  )
}

export function ImportBundleDialog({ workspaceId }: { workspaceId: string }) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState("")
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null)
  const [preview, setPreview] = useState<CommunityBundleSummaryDto | null>(null)
  const [receipt, setReceipt] = useState<ImportReceiptState | null>(null)
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [isInstalling, setIsInstalling] = useState(false)

  const resetDialogState = () => {
    setSource("")
    setUploadedFileName(null)
    setPreview(null)
    setReceipt(null)
    setIsPreviewing(false)
    setIsInstalling(false)
  }

  const runPreview = async (rawSource: string) => {
    const trimmed = rawSource.trim()
    if (!trimmed) {
      toast.error("Вставьте код ff1:..., ссылку /t/... или загрузите файл")
      return
    }
    setIsPreviewing(true)
    try {
      const boundPreview = previewCommunityBundleAction.bind(null, workspaceId)
      const res = await boundPreview({
        source: trimmed,
      })
      if (res?.serverError || !res?.data) {
        toast.error(res?.serverError ?? "Не удалось проверить связку")
        setPreview(null)
        return
      }
      setPreview(res.data.summary)
    } catch {
      toast.error("Ошибка при проверке кода или ссылки")
      setPreview(null)
    } finally {
      setIsPreviewing(false)
    }
  }

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) {
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Файл слишком большой (максимум 2 МБ)")
      return
    }
    try {
      const text = await file.text()
      setSource(text)
      setUploadedFileName(file.name)
      setReceipt(null)
      await runPreview(text)
    } catch {
      toast.error("Не удалось прочитать выбранный файл")
    }
  }

  const handleInstall = async () => {
    const trimmed = source.trim()
    if (!trimmed) {
      toast.error("Вставьте код ff1:..., ссылку /t/... или загрузите файл")
      return
    }
    setIsInstalling(true)
    try {
      const boundImport = importCommunityBundleAction.bind(null, workspaceId)
      const res = await boundImport({
        source: trimmed,
      })
      if (res?.serverError || !res?.data) {
        toast.error(res?.serverError ?? "Не удалось установить связку")
        return
      }
      setReceipt(res.data)
      setPreview(res.data.summary)
      toast.success(`Связка «${res.data.summary.name}» установлена`)
      router.refresh()
    } catch {
      toast.error("Не удалось установить связку в воркспейс")
    } finally {
      setIsInstalling(false)
    }
  }

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) {
          resetDialogState()
        }
      }}
      open={open}
    >
      <DialogTrigger
        render={
          <Button size="sm" type="button" variant="outline">
            <FolderDownIcon className="mr-1.5 size-4" />
            Импортировать связку
          </Button>
        }
      />

      <DialogContent className="overflow-x-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Импорт связки воронки</DialogTitle>
          <DialogDescription>
            Вставьте код <code className="font-mono text-xs">ff1:...</code> из
            сообщества, публичную ссылку другого сервера FreeFunnel (
            <code className="font-mono text-xs">https://.../t/...</code>) или
            загрузите файл{" "}
            <code className="font-mono text-xs">.freefunnel.json</code>.
          </DialogDescription>
        </DialogHeader>

        {receipt ? (
          <div className="space-y-4">
            <div className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-4 dark:bg-emerald-500/10">
              <div className="flex items-center gap-2 font-medium text-emerald-700 text-sm dark:text-emerald-300">
                <CheckCircle2Icon className="size-4 shrink-0" />
                Связка «{receipt.summary.name}» развёрнута в воркспейсе
              </div>
              <p className="text-muted-foreground text-xs leading-relaxed">
                Установлено сценариев: {receipt.installedFlowsCount}, создано
                мини-лендингов: {receipt.createdMiniLandings.length}. Проверьте
                подключённые каналы и тексты перед запуском трафика.
              </p>
            </div>

            {receipt.strippedScripts && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs dark:bg-amber-500/10">
                <ShieldAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="text-muted-foreground leading-relaxed">
                  Сторонние <code className="font-mono">&lt;script&gt;</code> и
                  произвольные HTML-вставки в мини-лендинге были автоматически
                  удалены при импорте для защиты воркспейса.
                </span>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {receipt.installedFlowsCount > 0 && (
                <Link
                  className={buttonVariants({ size: "sm", variant: "default" })}
                  href={
                    receipt.installedFlowIds.length === 1
                      ? `/space/${workspaceId}/flows/${receipt.installedFlowIds[0]}`
                      : `/space/${workspaceId}/flows`
                  }
                  onClick={() => setOpen(false)}
                >
                  <WorkflowIcon className="size-4" />
                  {receipt.installedFlowIds.length === 1
                    ? "Открыть сценарий"
                    : `Все сценарии (${receipt.installedFlowsCount})`}
                </Link>
              )}

              {receipt.createdMiniLandings.map((landing) => (
                <Link
                  className={buttonVariants({ size: "sm", variant: "outline" })}
                  href={`/p/${landing.slug}`}
                  key={landing.id}
                  rel="noreferrer"
                  target="_blank"
                >
                  <SmartphoneIcon className="size-4" />
                  /p/{landing.slug}
                  <ExternalLinkIcon className="size-3.5" />
                </Link>
              ))}

              {receipt.createdMiniLandings.length > 0 && (
                <Link
                  className={buttonVariants({ size: "sm", variant: "ghost" })}
                  href={`/space/${workspaceId}/mini-landings`}
                  onClick={() => setOpen(false)}
                >
                  Настройки мини-лендингов
                </Link>
              )}
            </div>

            <DialogFooter>
              <Button
                onClick={resetDialogState}
                size="sm"
                type="button"
                variant="outline"
              >
                Импортировать ещё
              </Button>
              <DialogClose
                render={
                  <Button size="sm" type="button">
                    Готово
                  </Button>
                }
              />
            </DialogFooter>
          </div>
        ) : (
          <>
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="community-bundle-source">
                    Код связки, ссылка или JSON
                  </Label>
                  <div>
                    <input
                      accept=".json,.freefunnel.json,application/json"
                      className="hidden"
                      onChange={handleFileChange}
                      ref={fileInputRef}
                      type="file"
                    />
                    <Button
                      onClick={() => fileInputRef.current?.click()}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      <FileUpIcon className="mr-1.5 size-3.5" />
                      {uploadedFileName
                        ? `Файл: ${uploadedFileName}`
                        : "Загрузить .freefunnel.json"}
                    </Button>
                  </div>
                </div>

                <Textarea
                  className="field-sizing-fixed max-h-40 min-h-24 break-all font-mono text-xs"
                  id="community-bundle-source"
                  onChange={(e) => {
                    setSource(e.target.value)
                    setUploadedFileName(null)
                    if (preview) {
                      setPreview(null)
                    }
                  }}
                  placeholder="ff1:... или https://bot.example.ru/t/..."
                  value={source}
                />
              </div>

              {preview && <BundleSummaryBlock summary={preview} />}
            </div>

            <DialogFooter>
              <DialogClose
                render={
                  <Button size="sm" type="button" variant="ghost">
                    Отмена
                  </Button>
                }
              />
              <Button
                disabled={!source.trim() || isPreviewing || isInstalling}
                onClick={() => runPreview(source)}
                size="sm"
                type="button"
                variant="outline"
              >
                {isPreviewing && (
                  <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                )}
                Проверить содержимое
              </Button>
              <Button
                disabled={!source.trim() || isInstalling || isPreviewing}
                onClick={handleInstall}
                size="sm"
                type="button"
              >
                {isInstalling && (
                  <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                )}
                Установить в воркспейс
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function ExportBundleDialog({
  workspaceId,
  flows,
  miniLandings,
  defaultAuthorName = "",
}: {
  workspaceId: string
  flows: WorkspaceFlowOption[]
  miniLandings: WorkspaceMiniLandingOption[]
  defaultAuthorName?: string
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [authorName, setAuthorName] = useState(defaultAuthorName)
  const [description, setDescription] = useState("")
  const [selectedFlowIds, setSelectedFlowIds] = useState<string[]>([])
  const [selectedLandingIds, setSelectedLandingIds] = useState<string[]>([])
  const [generated, setGenerated] = useState<ExportGeneratedState | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)

  const toggleId = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id]

  const resetDialog = () => {
    setGenerated(null)
    setCopiedCode(false)
    setIsExporting(false)
  }

  const handleGenerate = async () => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      toast.error("Укажите название связки")
      return
    }
    if (selectedFlowIds.length === 0 && selectedLandingIds.length === 0) {
      toast.error("Выберите хотя бы один сценарий или мини-лендинг")
      return
    }

    setIsExporting(true)
    try {
      const boundExport = exportCommunityBundleAction.bind(null, workspaceId)
      const res = await boundExport({
        name: trimmedName,
        authorName: authorName.trim(),
        description: description.trim(),
        flowIds: selectedFlowIds,
        miniLandingIds: selectedLandingIds,
      })

      if (res?.serverError || !res?.data) {
        toast.error(res?.serverError ?? "Не удалось сформировать код связки")
        return
      }

      setGenerated(res.data)
      toast.success("Код связки готов к отправке")
    } catch {
      toast.error("Ошибка при экспорте связки")
    } finally {
      setIsExporting(false)
    }
  }

  const handleCopyGeneratedCode = async () => {
    if (!generated) {
      return
    }
    try {
      await navigator.clipboard.writeText(generated.code)
      setCopiedCode(true)
      window.setTimeout(() => setCopiedCode(false), 2000)
      toast.success("Код ff1:... скопирован в буфер обмена")
    } catch {
      toast.error("Не удалось скопировать код")
    }
  }

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) {
          resetDialog()
        }
      }}
      open={open}
    >
      <DialogTrigger
        render={
          <Button size="sm" type="button">
            <Share2Icon className="mr-1.5 size-4" />
            Поделиться кодом связки
          </Button>
        }
      />

      <DialogContent className="overflow-x-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Поделиться кодом связки</DialogTitle>
          <DialogDescription>
            Упакуйте сценарии, связанные теги, поля и мини-лендинги в единый код{" "}
            <code className="font-mono text-xs">ff1:...</code> или файл{" "}
            <code className="font-mono text-xs">.freefunnel.json</code> без
            токенов и ключей интеграций.
          </DialogDescription>
        </DialogHeader>

        {generated ? (
          <div className="space-y-4">
            <BundleSummaryBlock summary={generated.summary} />

            <div className="space-y-2">
              <Label htmlFor="generated-bundle-code">
                Компактный код связки ({generated.code.length.toLocaleString()}{" "}
                симв.)
              </Label>
              <Textarea
                className="field-sizing-fixed max-h-32 min-h-20 break-all font-mono text-xs"
                id="generated-bundle-code"
                readOnly
                value={generated.code}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={handleCopyGeneratedCode}
                size="sm"
                type="button"
                variant="default"
              >
                {copiedCode ? (
                  <CheckIcon className="mr-1.5 size-4" />
                ) : (
                  <CopyIcon className="mr-1.5 size-4" />
                )}
                Скопировать код для Telegram / соцсетей
              </Button>

              <Button
                onClick={() =>
                  downloadBundleJsonFile(
                    generated.summary.name,
                    generated.jsonString,
                  )
                }
                size="sm"
                type="button"
                variant="outline"
              >
                <DownloadIcon className="mr-1.5 size-4" />
                Скачать .freefunnel.json
              </Button>
            </div>

            <DialogFooter>
              <Button
                onClick={() => setGenerated(null)}
                size="sm"
                type="button"
                variant="outline"
              >
                Изменить состав
              </Button>
              <DialogClose
                render={
                  <Button size="sm" type="button">
                    Закрыть
                  </Button>
                }
              />
            </DialogFooter>
          </div>
        ) : (
          <>
            <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="export-bundle-name">Название связки</Label>
                  <Input
                    id="export-bundle-name"
                    maxLength={160}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Например: Лид-магнит + квалификация"
                    value={name}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="export-bundle-author">
                    Автор / проект (необязательно)
                  </Label>
                  <Input
                    id="export-bundle-author"
                    maxLength={120}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="Имя или Telegram-канал"
                    value={authorName}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="export-bundle-desc">Краткое описание</Label>
                <Textarea
                  className="min-h-16"
                  id="export-bundle-desc"
                  maxLength={2000}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Для какой задачи подходит эта воронка и что настроить после установки"
                  value={description}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>
                    Сценарии ({selectedFlowIds.length} из {flows.length})
                  </Label>
                  {flows.length > 1 && (
                    <button
                      className="text-muted-foreground text-xs underline-offset-4 hover:text-foreground hover:underline"
                      onClick={() =>
                        setSelectedFlowIds(
                          selectedFlowIds.length === flows.length
                            ? []
                            : flows.map((f) => f.id),
                        )
                      }
                      type="button"
                    >
                      {selectedFlowIds.length === flows.length
                        ? "Снять выбор"
                        : "Выбрать все"}
                    </button>
                  )}
                </div>

                {flows.length === 0 ? (
                  <p className="rounded-md border bg-muted/20 px-3 py-2 text-muted-foreground text-xs">
                    В воркспейсе пока нет созданных сценариев.
                  </p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border p-2">
                    {flows.map((flow) => {
                      const checked = selectedFlowIds.includes(flow.id)
                      return (
                        <label
                          className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-sm hover:bg-muted/50"
                          htmlFor={`bundle-flow-${flow.id}`}
                          key={flow.id}
                        >
                          <Checkbox
                            checked={checked}
                            id={`bundle-flow-${flow.id}`}
                            onCheckedChange={() =>
                              setSelectedFlowIds((prev) =>
                                toggleId(prev, flow.id),
                              )
                            }
                          />
                          <span className="truncate">{flow.name}</span>
                          {flow.folderName && (
                            <span className="ml-auto shrink-0 text-muted-foreground text-xs">
                              {flow.folderName}
                            </span>
                          )}
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label>
                  Мини-лендинги ({selectedLandingIds.length} из{" "}
                  {miniLandings.length})
                </Label>
                {miniLandings.length === 0 ? (
                  <p className="rounded-md border bg-muted/20 px-3 py-2 text-muted-foreground text-xs">
                    В воркспейсе пока нет мини-лендингов (/p/slug).
                  </p>
                ) : (
                  <div className="max-h-32 space-y-1 overflow-y-auto rounded-md border p-2">
                    {miniLandings.map((landing) => {
                      const checked = selectedLandingIds.includes(landing.id)
                      return (
                        <label
                          className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-sm hover:bg-muted/50"
                          htmlFor={`bundle-landing-${landing.id}`}
                          key={landing.id}
                        >
                          <Checkbox
                            checked={checked}
                            id={`bundle-landing-${landing.id}`}
                            onCheckedChange={() =>
                              setSelectedLandingIds((prev) =>
                                toggleId(prev, landing.id),
                              )
                            }
                          />
                          <span className="truncate">{landing.name}</span>
                          <span className="ml-auto shrink-0 font-mono text-muted-foreground text-xs">
                            /p/{landing.slug}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            <DialogFooter>
              <DialogClose
                render={
                  <Button size="sm" type="button" variant="ghost">
                    Отмена
                  </Button>
                }
              />
              <Button
                disabled={
                  isExporting ||
                  !name.trim() ||
                  (selectedFlowIds.length === 0 &&
                    selectedLandingIds.length === 0)
                }
                onClick={handleGenerate}
                size="sm"
                type="button"
              >
                {isExporting && (
                  <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                )}
                Сформировать код связки
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
