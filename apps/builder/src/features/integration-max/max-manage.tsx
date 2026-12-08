"use client"

import { Badge as StatusBadge } from "@chatbotx.io/ui/components/ui/badge"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@chatbotx.io/ui/components/ui/table"
import { PlusCircleIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { use } from "react"
import { AddChannelButton } from "@/features/inboxes/components/add-channel-button"
import { useChannelConnectError } from "@/hooks/use-channel-connect-error"
import { MaxConnect } from "./components/max-connect"
import { MaxDisconnect } from "./components/max-disconnect"
import { MaxNetworkDialog } from "./components/max-network-dialog"
import type { listIntegrationMaxs } from "./queries"

type MaxManageProps = {
  canCreate?: boolean
  workspaceId: string
  promises: Promise<[Awaited<ReturnType<typeof listIntegrationMaxs>>]>
}

export function MaxManage({
  canCreate = true,
  workspaceId,
  promises,
}: MaxManageProps) {
  const [{ data: integrationMaxs }] = use(promises)
  const t = useTranslations()

  useChannelConnectError("max")

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-end gap-2">
        <AddChannelButton
          canCreate={canCreate}
          label={t("fields.max.label")}
          render={
            <MaxConnect workspaceId={workspaceId}>
              <Button size="sm" variant="secondary">
                <PlusCircleIcon className="h-4 w-4" />
                {t("actions.addFeature", {
                  feature: t("fields.max.label"),
                })}
              </Button>
            </MaxConnect>
          }
        />
      </div>

      <div className="overflow-hidden rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("fields.name.label")}</TableHead>
              <TableHead className="w-80 text-end" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {integrationMaxs.map((integrationMax) => (
              <TableRow key={integrationMax.id}>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{integrationMax.name}</span>
                    {integrationMax.hasProxy && (
                      <StatusBadge
                        className="font-mono text-[10px]"
                        variant="secondary"
                      >
                        Прокси: {integrationMax.maskedProxyHost ?? "активен"}
                      </StatusBadge>
                    )}
                    {integrationMax.apiBaseUrl && (
                      <StatusBadge
                        className="font-mono text-[10px]"
                        variant="outline"
                      >
                        API: {integrationMax.apiBaseUrl}
                      </StatusBadge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="flex justify-end gap-2">
                  <MaxNetworkDialog
                    integrationMax={integrationMax}
                    workspaceId={workspaceId}
                  />
                  <MaxDisconnect integrationMax={integrationMax} />
                </TableCell>
              </TableRow>
            ))}
            {integrationMaxs.length === 0 && (
              <TableRow>
                <TableCell colSpan={2}>{t("messages.noData")}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
