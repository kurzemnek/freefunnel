"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Dialog,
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
import { FileTextIcon, Loader2Icon } from "lucide-react"
import { useAction } from "next-safe-action/hooks"
import { useState } from "react"
import { toast } from "sonner"
import { useWorkspaceId } from "@/hooks/routing"
import { createAIFileAction } from "./actions/create-ai-file.action"

function sanitizeDocSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .slice(0, 60)
  return cleaned || "knowledge-note"
}

export function PasteKnowledgeTextDialog({
  onSuccess,
}: {
  onSuccess?: () => void
}) {
  const workspaceId = useWorkspaceId()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [content, setContent] = useState("")
  const [uploading, setUploading] = useState(false)

  const { executeAsync } = useAction(createAIFileAction.bind(null, workspaceId))

  const handleSaveText = async () => {
    const trimmedTitle = title.trim()
    const trimmedContent = content.trim()
    if (!(trimmedTitle && trimmedContent)) {
      toast.error("Укажите название документа и вставьте текст базы знаний")
      return
    }

    setUploading(true)
    try {
      const fileName = `${sanitizeDocSlug(trimmedTitle)}.md`
      const markdownBody = `# ${trimmedTitle}\n\n${trimmedContent}\n`
      const blob = new Blob([markdownBody], { type: "text/markdown" })
      const randomToken = Math.random().toString(36).slice(2, 14)
      const filePath = `workspaces/${workspaceId}/ai-files/${randomToken}${Date.now()}`

      const presignRes = await fetch("/api/presigned-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: filePath,
          workspaceId,
          fileName,
          type: "generic",
          subType: "generic",
          mimeType: "text/markdown",
        }),
      })

      if (!presignRes.ok) {
        throw new Error("Не удалось подготовить загрузку в хранилище")
      }

      const presigned = (await presignRes.json()) as {
        path: string
        presignedPostUrl: string
      }

      const putRes = await fetch(presigned.presignedPostUrl, {
        method: "PUT",
        body: blob,
      })

      if (!putRes.ok) {
        throw new Error("Ошибка сохранения текста в хранилище файлов")
      }

      const result = await executeAsync({
        name: fileName,
        path: presigned.path,
        mimeType: "text/markdown",
        size: blob.size,
      })

      if (result?.serverError) {
        throw new Error(result.serverError)
      }

      toast.success("Текст добавлен в Базу знаний и отправлен на индексацию")
      setTitle("")
      setContent("")
      setOpen(false)
      onSuccess?.()
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Не удалось сохранить текст в Базу знаний",
      )
    } finally {
      setUploading(false)
    }
  }

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger
        render={
          <Button size="sm" type="button" variant="outline">
            <FileTextIcon className="mr-1.5 size-4" />
            Вставить текст / прайс
          </Button>
        }
      />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Добавить текст напрямую в Базу знаний</DialogTitle>
          <DialogDescription>
            Скопируйте сюда прайс-лист, ответы на частые вопросы, условия
            доставки или регламент — система сама сохранит его как Markdown-файл
            и проиндексирует для ИИ-ассистента.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="kb-paste-title">Название раздела знаний</Label>
            <Input
              id="kb-paste-title"
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Напр.: Актуальные тарифы, рассрочка и частые вопросы"
              value={title}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="kb-paste-content">
                Текст регламента / прайса / FAQ
              </Label>
              <span className="text-[11px] text-muted-foreground">
                Markdown · {content.length} симв.
              </span>
            </div>
            <Textarea
              className="min-h-60 font-mono text-xs"
              id="kb-paste-content"
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                "## Тарифы\n- Базовый: 14 900 ₽ (доступ на 3 месяца)\n- С куратором: 29 900 ₽ (разбор ДЗ + чат)\n\n## Частые вопросы\nВ: Есть ли рассрочка?\nО: Да, беспроцентная на 3 и 6 месяцев..."
              }
              value={content}
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            onClick={() => setOpen(false)}
            size="sm"
            type="button"
            variant="ghost"
          >
            Отмена
          </Button>
          <Button
            disabled={uploading}
            onClick={handleSaveText}
            size="sm"
            type="button"
          >
            {uploading && (
              <Loader2Icon className="mr-1.5 size-4 animate-spin" />
            )}
            Сохранить в Базу знаний
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
