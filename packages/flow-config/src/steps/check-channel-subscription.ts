import { createId, zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"
import {
  errorStateDefaultFn,
  errorStateSchema,
  skipStateDefaultFn,
  skipStateSchema,
  successStateDefaultFn,
  successStateSchema,
} from "../states"
import { stepTypes } from "./step-action"

export const checkChannelSubscriptionStepSchema = z.object({
  id: zodBigintAsString(),
  stepType: z.literal(stepTypes.enum.checkChannelSubscription),
  telegramChannelId: z.string().trim().max(128),
  maxChannelId: z.string().trim().max(128),
  saveToCustomFieldId: zodBigintAsString().nullish(),
  states: z.tuple([successStateSchema, skipStateSchema, errorStateSchema]),
})

export type CheckChannelSubscriptionStepSchema = z.infer<
  typeof checkChannelSubscriptionStepSchema
>

export const checkChannelSubscriptionStepDefaultFn =
  (): CheckChannelSubscriptionStepSchema => ({
    id: createId(),
    stepType: stepTypes.enum.checkChannelSubscription,
    telegramChannelId: "",
    maxChannelId: "",
    saveToCustomFieldId: null,
    states: [
      successStateDefaultFn(),
      skipStateDefaultFn(),
      errorStateDefaultFn(),
    ],
  })
