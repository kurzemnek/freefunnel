"use client"

import { InputField } from "@chatbotx.io/ui/components/form/input-field"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@chatbotx.io/ui/components/ui/collapsible"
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
import { Form } from "@chatbotx.io/ui/components/ui/form"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { zodResolver } from "@hookform/resolvers/zod"
import { useHookFormAction } from "@next-safe-action/adapter-react-hook-form/hooks"
import { ChevronDownIcon, Loader2Icon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import type { ReactElement, ReactNode } from "react"
import { useEffect, useState } from "react"
import { useWatch } from "react-hook-form"
import { toast } from "sonner"
import { useInvalidateInboxes } from "@/features/inboxes/provider/inbox-hook"
import { connectTelegramAction } from "../actions/connect.action"
import { connectTelegramRequest } from "../schema/request"

function ConnectStep({
  index,
  children,
}: {
  index: number
  children: ReactNode
}) {
  return (
    <li className="flex items-start gap-3">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted font-medium text-muted-foreground text-sm">
        {index}
      </span>
      <span className="text-muted-foreground text-sm">{children}</span>
    </li>
  )
}

export function TelegramConnect({
  workspaceId,
  children,
  autoOpen = false,
}: {
  workspaceId?: string | null
  children?: ReactElement
  autoOpen?: boolean
}) {
  const t = useTranslations()
  const router = useRouter()
  const invalidateInboxes = useInvalidateInboxes()
  const [open, setOpen] = useState(autoOpen)
  const [networkOpen, setNetworkOpen] = useState(false)

  const { form, handleSubmitWithAction } = useHookFormAction(
    connectTelegramAction,
    zodResolver(connectTelegramRequest),
    {
      actionProps: {
        onSuccess: () => {
          setOpen(false)
          invalidateInboxes()
          if (workspaceId) {
            router.push(`/space/${workspaceId}/settings/channels/telegram`)
          } else {
            router.push("/")
          }
        },
        onError: ({ error }) => {
          if (error.serverError) {
            toast.error(error.serverError)
          }
        },
      },
      formProps: {
        mode: "onChange",
        defaultValues: {
          botToken: "",
          proxyUrl: "",
          apiBaseUrl: "",
          workspaceId,
        },
      },
    },
  )

  const watchedProxy = useWatch({ control: form.control, name: "proxyUrl" })
  const watchedApiBase = useWatch({ control: form.control, name: "apiBaseUrl" })

  useEffect(() => {
    if (watchedProxy?.trim() || watchedApiBase?.trim()) {
      setNetworkOpen(true)
    }
  }, [watchedProxy, watchedApiBase])

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger render={children} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("actions.addFeature", { feature: t("fields.telegram.label") })}
          </DialogTitle>
          <DialogDescription
            render={
              <ol className="mt-2 flex list-none flex-col gap-3">
                <ConnectStep index={1}>
                  {t.rich("fields.telegram.connectInstructions.step1", {
                    link: (chunks) => (
                      <a
                        className="text-primary underline underline-offset-2"
                        href="https://t.me/BotFather"
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        {chunks}
                      </a>
                    ),
                  })}
                </ConnectStep>
                <ConnectStep index={2}>
                  {t.rich("fields.telegram.connectInstructions.step2", {
                    strong: (chunks) => (
                      <strong className="font-semibold">{chunks}</strong>
                    ),
                  })}
                </ConnectStep>
                <ConnectStep index={3}>
                  {t("fields.telegram.connectInstructions.step3")}
                </ConnectStep>
              </ol>
            }
          />
        </DialogHeader>
        <Form {...form}>
          <form
            className="flex flex-col gap-4"
            onSubmit={handleSubmitWithAction}
          >
            <InputField name="workspaceId" type="hidden" />
            <InputField
              label={t("fields.telegram.botToken")}
              name="botToken"
              placeholder="123456789:AABBccdd..."
              required
              type="password"
            />

            <Collapsible
              className="rounded-lg border bg-muted/20 p-3"
              onOpenChange={setNetworkOpen}
              open={networkOpen}
            >
              <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 text-start font-medium text-xs">
                <span>
                  Расширенные настройки сети: SOCKS5/HTTP прокси, свой
                  API-сервер
                </span>
                <ChevronDownIcon
                  className={cn(
                    "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
                    networkOpen && "rotate-180",
                  )}
                />
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-3 flex flex-col gap-3">
                <InputField
                  label={t("fields.telegram.proxyUrl")}
                  name="proxyUrl"
                  placeholder="socks5h://user:pass@host:1080"
                />
                <InputField
                  label={t("fields.telegram.apiBaseUrl")}
                  name="apiBaseUrl"
                  placeholder="https://api.telegram.org"
                />
              </CollapsibleContent>
            </Collapsible>

            <DialogFooter>
              <DialogClose
                render={
                  <Button type="button" variant="secondary">
                    {t("actions.cancel")}
                  </Button>
                }
              />
              <Button
                disabled={
                  !form.formState.isValid || form.formState.isSubmitting
                }
                type="submit"
              >
                {form.formState.isSubmitting && (
                  <Loader2Icon className="animate-spin" />
                )}
                {t("actions.connect")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
