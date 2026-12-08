"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@chatbotx.io/ui/components/ui/dialog"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { type ReactElement, useState } from "react"
import { isRussianTranslator, ruAccusative } from "@/lib/ru-feature-label"
import { CreateContactForm } from "./create-contact-form"

export function CreateContactDialog({
  workspaceId,
  trigger,
}: {
  workspaceId: string
  trigger?: ReactElement
}) {
  const router = useRouter()
  const t = useTranslations()

  const [open, setOpen] = useState(false)
  const onSubmmited = () => {
    setOpen(false)
    router.refresh()
  }

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger
        render={
          trigger ? (
            trigger
          ) : (
            <Button variant="default">
              {t(
                isRussianTranslator(t)
                  ? "actions.addFeature"
                  : "actions.createFeature",
                {
                  feature: ruAccusative(t("fields.contact.label")),
                },
              )}
            </Button>
          )
        }
      />
      <DialogContent className={"max-h-screen overflow-y-scroll lg:max-w-5xl"}>
        <DialogHeader>
          <DialogTitle>
            {t(
              isRussianTranslator(t)
                ? "messages.addFeature"
                : "messages.createFeature",
              {
                feature: ruAccusative(t("fields.contact.label")),
              },
            )}
          </DialogTitle>
          <DialogDescription />
        </DialogHeader>
        <div className="flex items-center space-x-2">
          <CreateContactForm
            onCancelled={() => setOpen(false)}
            onSubmmited={onSubmmited}
            workspaceId={workspaceId}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
