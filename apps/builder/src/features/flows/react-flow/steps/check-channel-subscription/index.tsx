import {
  type CheckChannelSubscriptionStepSchema,
  checkChannelSubscriptionStepDefaultFn,
  checkChannelSubscriptionStepSchema,
} from "@chatbotx.io/flow-config"
import type { StepDefinition } from "../definition"
import CheckChannelSubscriptionStepEditor from "./editor"
import CheckChannelSubscriptionStepViewer from "./viewer"

export const checkChannelSubscriptionStep: StepDefinition<CheckChannelSubscriptionStepSchema> =
  {
    editor: CheckChannelSubscriptionStepEditor,
    viewer: CheckChannelSubscriptionStepViewer,
    validator: checkChannelSubscriptionStepSchema,
    defaultFn: checkChannelSubscriptionStepDefaultFn,
  }
