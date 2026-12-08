"use client"

import {
  type CheckChannelSubscriptionStepSchema,
  checkChannelSubscriptionStepSchema,
} from "@chatbotx.io/flow-config"
import { InputField } from "@chatbotx.io/ui/components/form/input-field"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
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
import { AlertTriangleIcon, ShieldCheckIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { useForm, useFormContext, useWatch } from "react-hook-form"
import { CustomFieldSelect } from "@/features/custom-fields/custom-field-select"
import { BaseStepEditor } from "../base/editor"

function formatChannelSummary(data?: {
  telegramChannelId?: string | null
  maxChannelId?: string | null
}): { needsChannel: boolean; summary: string | null } {
  const tg = data?.telegramChannelId?.trim() || ""
  const max = data?.maxChannelId?.trim() || ""
  const hasPlaceholderTg = tg === "@your_channel"
  const hasPlaceholderMax = max === "-6800000000" && (!tg || hasPlaceholderTg)

  if (!(tg || max) || hasPlaceholderTg || hasPlaceholderMax) {
    return { needsChannel: true, summary: null }
  }

  const parts = [
    tg ? `TG: ${tg}` : null,
    max && max !== "-6800000000" ? `MAX: ${max}` : null,
  ].filter(Boolean)

  return {
    needsChannel: parts.length === 0,
    summary: parts.length > 0 ? parts.join(" · ") : null,
  }
}

const CheckChannelSubscriptionStepEditor = ({
  parentName,
}: {
  parentName: string
}) => {
  const t = useTranslations()
  const { control } = useFormContext()
  const stepValues = useWatch({
    control,
    name: parentName,
  }) as CheckChannelSubscriptionStepSchema | undefined

  const { needsChannel, summary } = formatChannelSummary(stepValues)

  return (
    <BaseStepEditor
      icon={ShieldCheckIcon}
      title={t("flows.actions.checkChannelSubscription")}
    >
      <div className="flex flex-col items-center gap-2">
        {needsChannel ? (
          <Badge
            className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
            variant="outline"
          >
            <AlertTriangleIcon className="mr-1 size-3" />
            Укажите @канал
          </Badge>
        ) : (
          summary && (
            <p className="max-w-full truncate font-mono text-muted-foreground text-xs">
              {summary}
            </p>
          )
        )}
        <CheckChannelSubscriptionDialog parentName={parentName} />
      </div>
    </BaseStepEditor>
  )
}

const CheckChannelSubscriptionDialog = ({
  parentName,
}: {
  parentName: string
}) => {
  const t = useTranslations()
  const [open, setOpen] = useState(false)
  const { setValue, getValues } = useFormContext()

  const form = useForm<CheckChannelSubscriptionStepSchema>({
    resolver: zodResolver(checkChannelSubscriptionStepSchema),
    defaultValues: {
      ...getValues(parentName),
    },
    mode: "onChange",
  })

  const onSubmit = (data: CheckChannelSubscriptionStepSchema) => {
    setValue(`${parentName}.telegramChannelId`, data.telegramChannelId, {
      shouldDirty: true,
    })
    setValue(`${parentName}.maxChannelId`, data.maxChannelId, {
      shouldDirty: true,
    })
    setValue(
      `${parentName}.saveToCustomFieldId`,
      data.saveToCustomFieldId ?? null,
      { shouldDirty: true },
    )
    setOpen(false)
  }

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          form.reset({
            ...getValues(parentName),
          })
        }
        setOpen(nextOpen)
      }}
      open={open}
    >
      <DialogTrigger
        render={
          <div className="flex justify-center">
            <Button size="sm" type="button" variant="outline">
              {t("actions.edit")}
            </Button>
          </div>
        }
      />
      <DialogContent className="max-h-screen max-w-lg overflow-y-scroll">
        <DialogHeader>
          <DialogTitle>
            {t("flows.actions.checkChannelSubscription")}
          </DialogTitle>
          <DialogDescription>
            {t("flows.checkChannelSubscription.description")}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border bg-muted/35 p-3 text-muted-foreground text-xs leading-relaxed">
          Для работы проверки добавьте вашего подключённого бота в{" "}
          <strong className="font-medium text-foreground">
            администраторы канала или закрытого чата
          </strong>{" "}
          (Telegram / MAX) с правом просмотра участников.
        </div>

        <Form {...form}>
          <form
            className="flex w-full flex-col gap-4"
            onSubmit={form.handleSubmit(onSubmit)}
          >
            <InputField
              label={t("flows.checkChannelSubscription.telegramChannelId")}
              name="telegramChannelId"
              placeholder="@channel_username / -1001234567890"
            />

            <InputField
              label={t("flows.checkChannelSubscription.maxChannelId")}
              name="maxChannelId"
              placeholder="-680012345678"
            />

            <CustomFieldSelect
              allowCreate={true}
              customFieldTypes={["boolean", "shortText", "longText"]}
              includeBotFields
              label={t("flows.checkChannelSubscription.saveToCustomField")}
              name="saveToCustomFieldId"
            />

            <DialogFooter>
              <DialogClose
                render={
                  <Button type="button" variant="outline">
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
                {t("actions.save")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

export default CheckChannelSubscriptionStepEditor
