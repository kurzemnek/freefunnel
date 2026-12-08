"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  Link2Icon,
  Loader2Icon,
} from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

const MAX_CLIPBOARD_CODE_CHARS = 120_000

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

function toSafeFilenameSlug(title: string, fallbackToken: string): string {
  const transliterated = Array.from(title.trim().toLowerCase())
    .map((ch) => CYRILLIC_TO_LATIN[ch] ?? ch)
    .join("")
    .replace(NON_SLUG_RE, "-")
    .replace(MULTI_DASH_RE, "-")
    .replace(EDGE_DASH_RE, "")
    .slice(0, 60)
    .replace(EDGE_DASH_RE, "")

  return transliterated.length >= 2
    ? transliterated
    : `bundle-${fallbackToken.slice(0, 8).toLowerCase()}`
}

type PublicBundleActionsProps = {
  shareToken: string
  templateName: string
  bundleCode: string | null
}

export function PublicBundleActions({
  shareToken,
  templateName,
  bundleCode,
}: PublicBundleActionsProps) {
  const [copiedTarget, setCopiedTarget] = useState<"code" | "link" | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)

  const getShareUrl = () =>
    typeof window === "undefined"
      ? `/t/${shareToken}`
      : `${window.location.origin}/t/${shareToken}`

  const markCopied = (target: "code" | "link") => {
    setCopiedTarget(target)
    window.setTimeout(() => {
      setCopiedTarget((prev) => (prev === target ? null : prev))
    }, 2000)
  }

  const handleCopyCode = async () => {
    try {
      const canUseCompactCode =
        Boolean(bundleCode) &&
        (bundleCode?.length ?? 0) <= MAX_CLIPBOARD_CODE_CHARS
      const textToCopy =
        canUseCompactCode && bundleCode ? bundleCode : getShareUrl()

      await navigator.clipboard.writeText(textToCopy)
      markCopied("code")
      toast.success(
        canUseCompactCode
          ? "Код связки (ff1:...) скопирован"
          : "Связка крупная — скопирована прямая ссылка для импорта",
      )
    } catch {
      toast.error("Не удалось скопировать в буфер обмена")
    }
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(getShareUrl())
      markCopied("link")
      toast.success("Ссылка для импорта скопирована")
    } catch {
      toast.error("Не удалось скопировать ссылку")
    }
  }

  const handleDownloadJson = async () => {
    setIsDownloading(true)
    try {
      const response = await fetch(
        `/api/public/templates/${encodeURIComponent(shareToken)}`,
      )
      if (!response.ok) {
        throw new Error("Download failed")
      }
      const jsonText = await response.text()
      const blob = new Blob([jsonText], { type: "application/json" })
      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = objectUrl
      anchor.download = `${toSafeFilenameSlug(templateName, shareToken)}.freefunnel.json`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(objectUrl)
      toast.success("Файл .freefunnel.json скачан")
    } catch {
      toast.error("Не удалось скачать файл связки")
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <div className="space-y-3 rounded-lg border bg-background p-4">
      <div className="space-y-1">
        <p className="font-medium text-foreground text-sm">
          Перенос на свой сервер FreeFunnel
        </p>
        <p className="text-muted-foreground text-xs leading-relaxed">
          Чтобы развернуть связку на своём сервере FreeFunnel, откройте раздел
          Шаблоны → Импорт связки и вставьте код или ссылку.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={handleCopyCode}
          size="sm"
          type="button"
          variant="default"
        >
          {copiedTarget === "code" ? (
            <CheckIcon className="mr-1.5 size-4" />
          ) : (
            <CopyIcon className="mr-1.5 size-4" />
          )}
          Скопировать код связки
        </Button>

        <Button
          disabled={isDownloading}
          onClick={handleDownloadJson}
          size="sm"
          type="button"
          variant="outline"
        >
          {isDownloading ? (
            <Loader2Icon className="mr-1.5 size-4 animate-spin" />
          ) : (
            <DownloadIcon className="mr-1.5 size-4" />
          )}
          Скачать файл (.freefunnel.json)
        </Button>

        <Button
          onClick={handleCopyLink}
          size="sm"
          type="button"
          variant="ghost"
        >
          {copiedTarget === "link" ? (
            <CheckIcon className="mr-1.5 size-4" />
          ) : (
            <Link2Icon className="mr-1.5 size-4" />
          )}
          Скопировать ссылку для импорта
        </Button>
      </div>
    </div>
  )
}
