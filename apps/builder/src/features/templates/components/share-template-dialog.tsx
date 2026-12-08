"use client"

import type { TemplateModel } from "@chatbotx.io/database/types"
import { Button } from "@chatbotx.io/ui/components/ui/button"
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
import { Separator } from "@chatbotx.io/ui/components/ui/separator"
import { Switch } from "@chatbotx.io/ui/components/ui/switch"
import { CheckIcon, CopyIcon, DownloadIcon, Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useClipboard } from "@/hooks/use-clipboard"
import { exportSavedTemplateCodeAction } from "../actions/community-bundle.action"
import { updateShareSettingsAction } from "../actions/update-share-settings.action"
import { downloadBundleJsonFile } from "./community-bundle-dialogs"

type ShareTemplateDialogProps = {
  workspaceId: string
  template: TemplateModel | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ShareTemplateDialog({
  workspaceId,
  template,
  open,
  onOpenChange,
}: ShareTemplateDialogProps) {
  const t = useTranslations()
  const { handleCopy } = useClipboard()
  const [shareEnabled, setShareEnabled] = useState(false)
  const [cachedBundle, setCachedBundle] = useState<{
    templateId: string
    code: string
    jsonString: string
  } | null>(null)
  const [bundleLoadingTarget, setBundleLoadingTarget] = useState<
    "code" | "json" | null
  >(null)
  const [copiedCode, setCopiedCode] = useState(false)

  useEffect(() => {
    if (template) {
      setShareEnabled(template.shareEnabled)
    }
    setCopiedCode(false)
  }, [template])

  const { execute, isPending } = useAction(
    updateShareSettingsAction.bind(null, workspaceId),
    {
      onSuccess: () => {
        toast.success(
          t("messages.updatedSuccess", { feature: t("fields.template.label") }),
        )
      },
      onError: ({ error }) => {
        if (error.serverError) {
          toast.error(error.serverError)
        }
        if (template) {
          setShareEnabled(template.shareEnabled)
        }
      },
    },
  )

  if (!template) {
    return (
      <Dialog onOpenChange={onOpenChange} open={open}>
        <DialogContent className="sm:max-w-lg" />
      </Dialog>
    )
  }

  const shareUrl =
    typeof window === "undefined"
      ? ""
      : `${window.location.origin}/t/${template.shareToken}`

  const toggleShareEnabled = (checked: boolean) => {
    setShareEnabled(checked)
    execute({ templateId: template.id, shareEnabled: checked })
  }

  const ensureTemplateBundleLoaded = async () => {
    if (cachedBundle?.templateId === template.id) {
      return cachedBundle
    }
    const boundExport = exportSavedTemplateCodeAction.bind(null, workspaceId)
    const res = await boundExport({
      templateId: template.id,
    })
    if (res?.serverError || !res?.data) {
      toast.error(res?.serverError ?? "Не удалось подготовить код шаблона")
      return null
    }
    const next = {
      templateId: template.id,
      code: res.data.code,
      jsonString: res.data.jsonString,
    }
    setCachedBundle(next)
    return next
  }

  const handleCopyPortableCode = async () => {
    setBundleLoadingTarget("code")
    try {
      const loaded = await ensureTemplateBundleLoaded()
      if (!loaded) {
        return
      }
      await navigator.clipboard.writeText(loaded.code)
      setCopiedCode(true)
      window.setTimeout(() => setCopiedCode(false), 2000)
      toast.success("Код ff1:... скопирован в буфер обмена")
    } catch {
      toast.error("Не удалось скопировать код связки")
    } finally {
      setBundleLoadingTarget(null)
    }
  }

  const handleDownloadPortableJson = async () => {
    setBundleLoadingTarget("json")
    try {
      const loaded = await ensureTemplateBundleLoaded()
      if (!loaded) {
        return
      }
      downloadBundleJsonFile(template.name, loaded.jsonString)
      toast.success("Файл .freefunnel.json скачан")
    } catch {
      toast.error("Не удалось скачать файл шаблона")
    } finally {
      setBundleLoadingTarget(null)
    }
  }

  let copyCodeIcon = <CopyIcon className="mr-1.5 size-4" />
  if (bundleLoadingTarget === "code") {
    copyCodeIcon = <Loader2Icon className="mr-1.5 size-4 animate-spin" />
  } else if (copiedCode) {
    copyCodeIcon = <CheckIcon className="mr-1.5 size-4" />
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("templates.share.dialogTitle")}</DialogTitle>
          <DialogDescription>
            {t("templates.share.dialogDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="template-share-enabled">
              {t("templates.share.enableLabel")}
            </Label>
            <Switch
              checked={shareEnabled}
              disabled={isPending}
              id="template-share-enabled"
              onCheckedChange={toggleShareEnabled}
            />
          </div>

          {shareEnabled && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="template-share-url">
                {t("templates.share.linkLabel")}
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  className="truncate"
                  id="template-share-url"
                  readOnly
                  value={shareUrl}
                />
                <Button
                  className="flex-none"
                  disabled={!shareUrl}
                  onClick={() => handleCopy(shareUrl)}
                  size="icon"
                  type="button"
                  variant="outline"
                >
                  <CopyIcon className="size-4" />
                </Button>
              </div>
            </div>
          )}

          <Separator />

          <div className="space-y-2.5">
            <div className="space-y-1">
              <p className="font-medium text-foreground text-sm">
                Код для других серверов FreeFunnel
              </p>
              <p className="text-muted-foreground text-xs leading-relaxed">
                Передайте компактный код{" "}
                <code className="font-mono">ff1:...</code> в Telegram или
                выгрузите автономный файл для установки на любом self-hosted
                сервере.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                disabled={bundleLoadingTarget !== null}
                onClick={handleCopyPortableCode}
                size="sm"
                type="button"
                variant="outline"
              >
                {copyCodeIcon}
                Скопировать код ff1:...
              </Button>

              <Button
                disabled={bundleLoadingTarget !== null}
                onClick={handleDownloadPortableJson}
                size="sm"
                type="button"
                variant="outline"
              >
                {bundleLoadingTarget === "json" ? (
                  <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <DownloadIcon className="mr-1.5 size-4" />
                )}
                Скачать .freefunnel.json
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter className="justify-end">
          <DialogClose
            render={
              <Button size="sm" type="button" variant="ghost">
                {isPending && (
                  <Loader2Icon className="me-2 h-4 w-4 animate-spin" />
                )}
                {t("actions.cancel")}
              </Button>
            }
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
