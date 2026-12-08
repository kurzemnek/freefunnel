"use client"

import {
  type CheckChannelSubscriptionStepSchema,
  stateTypes,
} from "@chatbotx.io/flow-config"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Card, CardContent } from "@chatbotx.io/ui/components/ui/card"
import { AlertTriangleIcon, ShieldCheckIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { BaseStateViewer } from "../../states/viewer"
import { BaseStepViewer } from "../base/viewer"

const CheckChannelSubscriptionStepViewer = ({
  data,
}: {
  data: CheckChannelSubscriptionStepSchema
}) => {
  const t = useTranslations()

  const stateLabel = (stateType: string) => {
    if (stateType === stateTypes.success) {
      return t("flows.checkChannelSubscription.subscribed")
    }
    if (stateType === stateTypes.skip) {
      return t("flows.checkChannelSubscription.notSubscribed")
    }
    return t("flows.checkChannelSubscription.checkError")
  }

  const tg = data.telegramChannelId?.trim() || ""
  const max = data.maxChannelId?.trim() || ""
  const isUnconfigured =
    !(tg || max) ||
    tg === "@your_channel" ||
    (max === "-6800000000" && (!tg || tg === "@your_channel"))

  const targetSummary = isUnconfigured
    ? null
    : [
        tg ? `TG: ${tg}` : null,
        max && max !== "-6800000000" ? `MAX: ${max}` : null,
      ]
        .filter(Boolean)
        .join(" · ")

  return (
    <Card className="overflow-hidden p-0">
      <CardContent className="p-0">
        <div className="px-4 py-2">
          <BaseStepViewer
            icon={ShieldCheckIcon}
            title={t("flows.actions.checkChannelSubscription")}
          />
          {isUnconfigured ? (
            <div className="mt-1.5">
              <Badge
                className="border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300"
                variant="outline"
              >
                <AlertTriangleIcon className="mr-1 size-3" />
                Укажите @канал
              </Badge>
            </div>
          ) : (
            targetSummary && (
              <p className="mt-1 truncate font-mono text-muted-foreground text-xs">
                {targetSummary}
              </p>
            )
          )}
        </div>
        <div className="my-2 mr-3 flex flex-col gap-1">
          {data.states.map((state) => (
            <BaseStateViewer
              data={state}
              key={state.id}
              label={stateLabel(state.stateType)}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export default CheckChannelSubscriptionStepViewer
