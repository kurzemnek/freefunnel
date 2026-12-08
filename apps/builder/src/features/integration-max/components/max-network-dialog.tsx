"use client"

import { InputField } from "@chatbotx.io/ui/components/form/input-field"
import { Button } from "@chatbotx.io/ui/components/ui/button"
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
import { zodResolver } from "@hookform/resolvers/zod"
import { useHookFormAction } from "@next-safe-action/adapter-react-hook-form/hooks"
import { Loader2Icon, NetworkIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { toast } from "sonner"
import { updateMaxNetworkAction } from "../actions/update-network.action"
import type { IntegrationMaxListItem } from "../queries"
import { updateMaxNetworkRequest } from "../schema/request"

export function MaxNetworkDialog({
  integrationMax,
  workspaceId,
}: {
  integrationMax: IntegrationMaxListItem
  workspaceId: string
}) {
  const t = useTranslations()
  const router = useRouter()
  const [open, setOpen] = useState(false)

  const boundAction = updateMaxNetworkAction.bind(
    null,
    workspaceId,
    integrationMax.id,
  )

  const { form, handleSubmitWithAction } = useHookFormAction(
    boundAction,
    zodResolver(updateMaxNetworkRequest),
    {
      actionProps: {
        onSuccess: () => {
          toast.success("Настройки сети для бота MAX обновлены")
          setOpen(false)
          router.refresh()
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
          proxyUrl: "",
          apiBaseUrl: integrationMax.apiBaseUrl ?? "",
        },
      },
    },
  )

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          form.reset({
            proxyUrl: "",
            apiBaseUrl: integrationMax.apiBaseUrl ?? "",
          })
        }
        setOpen(nextOpen)
      }}
      open={open}
    >
      <DialogTrigger
        render={
          <Button size="sm" type="button" variant="outline">
            <NetworkIcon className="mr-1.5 size-3.5" />
            Изменить прокси / сеть
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Настройки сети и прокси — {integrationMax.name}
          </DialogTitle>
          <DialogDescription>
            Обновите SOCKS5/HTTP прокси или адрес API-сервера без отключения
            бота и потери привязанных сценариев. Оставьте поле прокси пустым и
            сохраните, чтобы перейти на прямое соединение.
          </DialogDescription>
        </DialogHeader>

        {integrationMax.hasProxy && integrationMax.maskedProxyHost && (
          <div className="rounded-md border bg-muted/35 px-3 py-2 text-muted-foreground text-xs">
            Текущий прокси:{" "}
            <code className="font-mono text-foreground">
              {integrationMax.maskedProxyHost}
            </code>{" "}
            (учётные данные скрыты)
          </div>
        )}

        <Form {...form}>
          <form
            className="flex flex-col gap-4"
            onSubmit={handleSubmitWithAction}
          >
            <InputField
              label={t("fields.max.proxyUrl")}
              name="proxyUrl"
              placeholder="socks5h://user:pass@host:1080 или http://172.18.0.1:13128"
            />
            <InputField
              label={t("fields.max.apiBaseUrl")}
              name="apiBaseUrl"
              placeholder="https://platform-api.max.ru"
            />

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
                {t("actions.save")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
