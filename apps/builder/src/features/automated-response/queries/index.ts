import { automatedResponseService, flowService } from "@chatbotx.io/business"
import type { PaginatedResponse } from "@/features/common/schema/pagination"
import { assertCurrentUserCanAccessChatbot } from "@/lib/auth/utils"
import type {
  FindAutomatedResponseRequest,
  ListAutomatedResponsesRequest,
} from "../schema/query"
import type { AutomatedResponseResource } from "../schema/resource"

export async function listAutomatedResponses(
  input: ListAutomatedResponsesRequest,
): Promise<PaginatedResponse<AutomatedResponseResource>> {
  await assertCurrentUserCanAccessChatbot(input.workspaceId)
  const result = await automatedResponseService.list(input)
  if (!result.data.some((item) => item.flowId)) {
    return result
  }

  const { data: flows } = await flowService.list({
    workspaceId: input.workspaceId,
  })
  const flowById = new Map(flows.map((flow) => [flow.id, flow]))

  return {
    ...result,
    data: result.data.map((item) => ({
      ...item,
      flow: item.flowId ? flowById.get(item.flowId) : undefined,
    })),
  }
}

export const findAutomatedResponse = async (
  input: FindAutomatedResponseRequest,
): Promise<AutomatedResponseResource | undefined> => {
  await assertCurrentUserCanAccessChatbot(input.workspaceId)
  return automatedResponseService.findBy(input)
}
