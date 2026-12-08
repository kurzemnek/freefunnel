import type { FlowNode, NodeType } from "@chatbotx.io/flow-config"
import { InputField } from "@chatbotx.io/ui/components/form/input-field"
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
import { Form } from "@chatbotx.io/ui/components/ui/form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useReactFlow } from "@xyflow/react"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { useForm } from "react-hook-form"
import z from "zod"
import { resolveLocalizedNodeTitle } from "./localize-node-title"
import { allNodesConfig } from "./node-config"

const nameValitator = z.object({
  name: z.string().min(1).max(100),
})

export function NodeNameEditor({ activeNode }: { activeNode: FlowNode }) {
  const t = useTranslations()

  const [open, setOpen] = useState(false)
  const { updateNodeData } = useReactFlow()

  const nodeConfig =
    activeNode.type && activeNode.type in allNodesConfig
      ? allNodesConfig[activeNode.type as NodeType]?.(t)
      : undefined
  const localizedTitle = resolveLocalizedNodeTitle(
    activeNode.data.name,
    nodeConfig?.label,
  )

  const form = useForm({
    resolver: zodResolver(nameValitator),
    defaultValues: {
      name: localizedTitle,
    },
    mode: "onBlur",
  })

  const onSubmit = (data: z.infer<typeof nameValitator>) => {
    updateNodeData(activeNode.id, { name: data.name })
    setOpen(false)
  }

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          form.reset({ name: localizedTitle })
        }
        setOpen(nextOpen)
      }}
      open={open}
    >
      <DialogTrigger className="max-w-[80%] truncate px-5 py-3 text-lg">
        {localizedTitle}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("messages.editFeature", { feature: t("fields.name.label") })}
          </DialogTitle>
          <DialogDescription />
        </DialogHeader>
        <Form {...form}>
          <form
            className="flex w-full flex-col gap-6"
            onSubmit={form.handleSubmit(onSubmit)}
          >
            <InputField label={t("fields.name.label")} name="name" required />

            <DialogFooter>
              <Button
                onClick={() => setOpen(false)}
                size="sm"
                type="button"
                variant="ghost"
              >
                {t("actions.cancel")}
              </Button>
              <Button size="sm" type="submit">
                {t("actions.save")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
