"use client"

import {
  CHANNEL_CAPABILITIES,
  type ChannelType,
  CREATABLE_CHANNELS,
} from "@chatbotx.io/database/partials"
import { Alert, AlertDescription } from "@chatbotx.io/ui/components/ui/alert"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import { ArrowLeftIcon } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { memo, useCallback } from "react"
import type { MessageKey } from "@/features/channel-connect/lib/message-key"
import { InboxIcon } from "./inbox-icon"

type InboxSelectCardProps = {
  configuredChannels: ChannelType[]
  /** Why the previous connect attempt could not start (e.g. the plan's workspace limit); rendered above the channel list. */
  errorMessageKey?: MessageKey
  /**
   * Channels offered on this picker, already filtered to what the caller's
   * platform admin / white-label owner allows. Defaults to every creatable
   * channel so callers that haven't been wired up to channel-visibility yet
   * keep today's behavior unchanged.
   */
  offeredChannels?: ChannelType[]
}

function InboxSelectCard({
  configuredChannels,
  errorMessageKey,
  offeredChannels = CREATABLE_CHANNELS,
}: InboxSelectCardProps) {
  const t = useTranslations()
  const locale = useLocale()
  const isRu = locale.startsWith("ru")
  const router = useRouter()
  const searchParams = useSearchParams()
  const workspaceId = searchParams.get("workspaceId")?.trim() || null
  const backHref = workspaceId
    ? `/space/${workspaceId}/dashboard/contacts`
    : "/"

  const ruTitle = workspaceId
    ? "Подключить канал"
    : "Новое пространство — выберите канал"
  const defaultTitle = t("actions.createFeature", {
    feature: workspaceId
      ? t("fields.inbox.label")
      : t("fields.workspace.label"),
  })
  const title = isRu ? ruTitle : defaultTitle

  const ruDescription = workspaceId
    ? "Выберите мессенджер или виджет для подключения к пространству."
    : "Подключите первый канал, чтобы создать рабочее пространство."
  const description = isRu ? ruDescription : null

  const handleInboxSelect = useCallback(
    (channel: ChannelType) => {
      const params = new URLSearchParams(searchParams.toString())
      // The reason for a stumble does not travel to the next channel:
      // explaining a Messenger failure on the Telegram screen describes
      // something that did not happen there.
      params.delete("error")
      // `set`, not append: concatenating `&channel=` onto a query string that
      // may already carry one yields two, which Next parses into an array
      // while `CreateChannelPageProps` declares `channel?: string | null`.
      params.set("channel", channel)
      router.push(`/channels/create?${params.toString()}`)
    },
    [router, searchParams],
  )

  const isUnconfiguredOAuth = (channel: ChannelType) =>
    CHANNEL_CAPABILITIES[channel].requiresCredential &&
    !configuredChannels.includes(channel)

  const usableChannels = offeredChannels.filter(
    (channel) => !isUnconfiguredOAuth(channel),
  )
  const unconfiguredChannels = offeredChannels.filter((channel) =>
    isUnconfiguredOAuth(channel),
  )

  return (
    <div className="mx-auto my-8 w-full max-w-md px-4 sm:my-16">
      <div className="mb-3">
        <Link
          className="inline-flex items-center gap-1.5 font-medium text-muted-foreground text-sm transition-colors hover:text-foreground"
          href={backHref}
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          <span>{isRu ? "Назад" : "Back"}</span>
        </Link>
      </div>
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="font-bold text-xl leading-snug">
            {title}
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          {errorMessageKey && (
            <Alert className="mb-4" role="alert" variant="destructive">
              <AlertDescription>{t(errorMessageKey)}</AlertDescription>
            </Alert>
          )}
          {usableChannels.length > 0 && (
            <ul
              aria-label="Available inbox types"
              className="flex flex-col gap-3.5"
            >
              {usableChannels.map((channel) => (
                <li className="flex items-center gap-2" key={channel}>
                  <div className="min-w-0 flex-1">
                    <InboxIcon channel={channel} size="large" />
                  </div>
                  <Button
                    onClick={() => handleInboxSelect(channel)}
                    type="button"
                    variant="secondary"
                  >
                    {t("actions.continue")}
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {unconfiguredChannels.length > 0 && (
            <details
              className="mt-4 rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5 text-sm"
              open={usableChannels.length === 0 ? true : undefined}
            >
              <summary className="cursor-pointer select-none font-medium text-muted-foreground text-xs leading-snug hover:text-foreground">
                {isRu
                  ? "Дополнительные зарубежные каналы (требуют OAuth-приложения)"
                  : "Additional external channels (require OAuth app credentials)"}
              </summary>
              <ul
                aria-label={
                  usableChannels.length === 0
                    ? "Available inbox types"
                    : undefined
                }
                className="mt-3 flex flex-col gap-3 border-border/50 border-t pt-3"
              >
                {unconfiguredChannels.map((channel) => (
                  <li
                    className="flex items-center gap-2 opacity-65"
                    key={channel}
                  >
                    <div className="min-w-0 flex-1">
                      <InboxIcon channel={channel} size="large" />
                    </div>
                    <Button
                      disabled
                      onClick={() => handleInboxSelect(channel)}
                      size="sm"
                      type="button"
                      variant="secondary"
                    >
                      {t("actions.continue")}
                    </Button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default memo(InboxSelectCard)
