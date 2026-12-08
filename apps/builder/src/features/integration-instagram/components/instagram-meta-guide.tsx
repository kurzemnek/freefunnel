"use client"

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@chatbotx.io/ui/components/ui/alert"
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@chatbotx.io/ui/components/ui/collapsible"
import { cn } from "@chatbotx.io/ui/lib/utils"
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  CopyIcon,
  ExternalLinkIcon,
  ShieldCheckIcon,
} from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { toast } from "sonner"

const APP_REVIEW_JUSTIFICATION_EN = `Our self-hosted customer communication workspace uses Instagram Business Login so the connected Instagram Professional account owner can:
1. Receive comment webhooks on their own Reels and feed posts (instagram_business_manage_comments) when followers comment a specific opt-in keyword requested in the post caption (e.g., "GUIDE").
2. Send a single relevant opt-in reply in Direct Messages via the official Private Replies API and continue customer support conversations within the 24-hour messaging window (instagram_business_manage_messages).
3. Display the connected Instagram username and avatar inside the workspace settings (instagram_business_basic).
We never send unsolicited bulk messages or scrape user data.`

const SCREENCAST_SCRIPT_RU = `План демонстрационного скринкаста (до 90 секунд) для Meta App Review:
- (0:00–0:20) Откройте Настройки → Каналы → Instagram, нажмите «Подключить» и покажите окно авторизации Instagram Login с выбором профессионального аккаунта.
- (0:20–0:45) Откройте Инструменты → Автоответы на комментарии Instagram и покажите настроенное правило на ключевое слово (например, GUIDE) с ответом под публикацией и сообщением в Direct.
- (0:45–1:15) С дополнительного тестового аккаунта оставьте комментарий «GUIDE» под Reels и покажите публичный ответ и входящее сообщение в Direct.
- (1:15–1:30) Перейдите в раздел «Входящие» и покажите открытую карточку диалога с подписчиком.`

export function InstagramMetaModerationGuide({
  workspaceId,
  isConfigured,
  isSuperAdmin = false,
}: {
  workspaceId: string
  isConfigured: boolean
  isPlatformAdmin?: boolean
  isSuperAdmin?: boolean
}) {
  const [origin, setOrigin] = useState("https://ваш-домен.ru")
  const [open, setOpen] = useState(!isConfigured)

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin)
    }
  }, [])

  const canManagePlatformCredentials = Boolean(isSuperAdmin)
  const oauthCallbackUrl = `${origin}/integrations/instagram/callback`
  const webhookUrl = `${origin}/integrations/instagram/webhook`

  const copy = async (value: string, label: string) => {
    await navigator.clipboard.writeText(value)
    toast.success(`${label} скопирован`)
  }

  return (
    <Collapsible onOpenChange={setOpen} open={open}>
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={isConfigured ? "secondary" : "default"}>
                  <ShieldCheckIcon className="mr-1 size-3.5" />
                  {isConfigured
                    ? "Meta App подключено к серверу"
                    : "Требуется настройка Meta App"}
                </Badge>
                <Badge variant="outline">Instagram Graph API · Direct</Badge>
              </div>
              <CardTitle className="text-lg">
                Документация подключения Instagram Business Login и Meta App
                Review
              </CardTitle>
              <CardDescription>
                Интеграция работает напрямую через официальный Instagram Graph
                API и Business Login без привязки страницы Facebook.
              </CardDescription>
            </div>

            <CollapsibleTrigger
              render={
                <Button
                  className="shrink-0"
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {open ? "Свернуть руководство" : "Открыть руководство"}
                  <ChevronDownIcon
                    className={cn(
                      "ml-1.5 size-4 transition-transform duration-200",
                      open && "rotate-180",
                    )}
                  />
                </Button>
              }
            />
          </div>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="space-y-4 pt-0">
            <Alert>
              <AlertTriangleIcon className="size-4" />
              <AlertTitle>
                Перевод приложения из Development Mode в Live Mode
              </AlertTitle>
              <AlertDescription className="text-xs leading-relaxed">
                <p>
                  В режиме <strong>Development</strong> Meta доставляет вебхуки
                  комментариев и сообщений только от учётных записей,
                  добавленных в роли приложения на{" "}
                  <code className="rounded bg-muted px-1">
                    developers.facebook.com
                  </code>
                  . Для обработки комментариев внешних подписчиков под Reels и
                  публикациями завершите стандартную проверку разрешений (App
                  Review) и переведите приложение в <strong>Live Mode</strong>.
                </p>
              </AlertDescription>
            </Alert>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-2 rounded-lg border p-3.5">
                <div className="font-medium text-sm">
                  Создание приложения в Meta Developers
                </div>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  В консоли{" "}
                  <code className="rounded bg-muted px-1">
                    developers.facebook.com/apps
                  </code>{" "}
                  выберите <strong>Create App</strong> → тип{" "}
                  <strong>Business</strong> → подключите продукт{" "}
                  <strong>Instagram</strong> (режим{" "}
                  <em>API setup with Instagram login</em>).
                </p>
              </div>

              <div className="space-y-2 rounded-lg border p-3.5">
                <div className="font-medium text-sm">
                  Адреса OAuth Callback и Webhook сервера
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2 rounded bg-muted px-2.5 py-1.5">
                    <code className="truncate">{oauthCallbackUrl}</code>
                    <Button
                      onClick={() =>
                        copy(oauthCallbackUrl, "OAuth Redirect URI")
                      }
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      <CopyIcon className="size-3.5" />
                    </Button>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded bg-muted px-2.5 py-1.5">
                    <code className="truncate">{webhookUrl}</code>
                    <Button
                      onClick={() => copy(webhookUrl, "Webhook URL")}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      <CopyIcon className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border p-3.5">
                <div className="font-medium text-sm">
                  Сохранение Instagram App ID и App Secret
                </div>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Укажите App ID, App Secret и токен верификации вебхука из
                  вкладки Instagram API Setup в конфигурации учётных данных
                  платформы (перезапуск контейнеров не требуется).
                </p>
                {canManagePlatformCredentials ? (
                  <Button
                    nativeButton={false}
                    render={<Link href="/admin/platform-credentials" />}
                    size="sm"
                    variant="secondary"
                  >
                    Открыть учётные данные платформы
                    <ExternalLinkIcon className="ml-1.5 size-3.5" />
                  </Button>
                ) : (
                  <p className="rounded bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                    Ключи сохраняются администратором сервера в разделе
                    «Администрирование → Учётные данные платформы».
                  </p>
                )}
              </div>

              <div className="space-y-2 rounded-lg border p-3.5">
                <div className="font-medium text-sm">
                  Разрешения для Meta App Review
                </div>
                <ul className="space-y-1 text-xs">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2Icon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    <code>instagram_business_basic</code>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2Icon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    <code>instagram_business_manage_comments</code>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2Icon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    <code>instagram_business_manage_messages</code>
                  </li>
                </ul>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-2 rounded-lg border bg-muted/30 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-xs">
                    Описание сценария использования (EN) для анкеты App Review
                  </span>
                  <Button
                    onClick={() =>
                      copy(
                        APP_REVIEW_JUSTIFICATION_EN,
                        "Описание для Meta App Review",
                      )
                    }
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <CopyIcon className="mr-1 size-3.5" />
                    Скопировать
                  </Button>
                </div>
                <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
                  {APP_REVIEW_JUSTIFICATION_EN}
                </pre>
              </div>

              <div className="space-y-2 rounded-lg border bg-muted/30 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-xs">
                    Структура демонстрационного видео для ревьюера
                  </span>
                  <Button
                    onClick={() =>
                      copy(SCREENCAST_SCRIPT_RU, "План скринкаста")
                    }
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <CopyIcon className="mr-1 size-3.5" />
                    Скопировать
                  </Button>
                </div>
                <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap font-sans text-[11px] text-muted-foreground leading-relaxed">
                  {SCREENCAST_SCRIPT_RU}
                </pre>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-3 text-xs">
              <span className="text-muted-foreground">
                Альтернативный сценарий без Meta API: разместите мини-лендинг{" "}
                <code className="rounded bg-muted px-1">/p/...</code> в описании
                профиля Instagram для прямого перевода аудитории в Telegram или
                MAX.
              </span>
              <Button
                nativeButton={false}
                render={<Link href={`/space/${workspaceId}/mini-landings`} />}
                size="sm"
                variant="ghost"
              >
                Открыть мини-лендинги →
              </Button>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}
