import {
  createSelectSchema,
  integrationMaxModel,
} from "@chatbotx.io/database/schema"
import { zodBigintAsString } from "@chatbotx.io/utils"
import type { z } from "zod"

export const integrationMaxResource = createSelectSchema(integrationMaxModel, {
  id: zodBigintAsString(),
  inboxId: zodBigintAsString(),
  workspaceId: zodBigintAsString(),
}).omit({ auth: true })

export type IntegrationMaxResource = z.infer<typeof integrationMaxResource>
