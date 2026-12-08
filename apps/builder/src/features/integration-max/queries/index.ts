import { maxIntegrationService } from "@chatbotx.io/business"
import { db, eq } from "@chatbotx.io/database/client"
import { integrationMaxModel } from "@chatbotx.io/database/schema"
import type { IntegrationMaxModel } from "@chatbotx.io/database/types"

export type IntegrationMaxListItem = Omit<IntegrationMaxModel, "auth"> & {
  hasProxy: boolean
  maskedProxyHost: string | null
  apiBaseUrl: string | null
}

function maskProxyEndpoint(rawUrl?: string | null): string | null {
  if (!rawUrl) {
    return null
  }
  try {
    const parsed = new URL(rawUrl)
    return `${parsed.protocol}//${parsed.host}`
  } catch {
    return null
  }
}

export const listIntegrationMaxs = async ({
  where,
}: {
  where: Partial<Pick<IntegrationMaxModel, "workspaceId">>
}): Promise<{ data: IntegrationMaxListItem[] }> => {
  const baseRows = await maxIntegrationService.listByWorkspace(where)
  if (!where.workspaceId || baseRows.length === 0) {
    return {
      data: baseRows.map((row) => ({
        ...row,
        hasProxy: false,
        maskedProxyHost: null,
        apiBaseUrl: null,
      })),
    }
  }

  const authRows = await db
    .select({
      id: integrationMaxModel.id,
      auth: integrationMaxModel.auth,
    })
    .from(integrationMaxModel)
    .where(eq(integrationMaxModel.workspaceId, where.workspaceId))

  const networkById = new Map<
    string,
    {
      hasProxy: boolean
      maskedProxyHost: string | null
      apiBaseUrl: string | null
    }
  >()
  for (const row of authRows) {
    const metadata = (
      row.auth as { metadata?: { proxyUrl?: string; apiBaseUrl?: string } }
    )?.metadata
    const proxyUrl =
      typeof metadata?.proxyUrl === "string" ? metadata.proxyUrl.trim() : ""
    const apiBaseUrl =
      typeof metadata?.apiBaseUrl === "string" ? metadata.apiBaseUrl.trim() : ""
    networkById.set(row.id, {
      hasProxy: Boolean(proxyUrl),
      maskedProxyHost: maskProxyEndpoint(proxyUrl),
      apiBaseUrl: apiBaseUrl || null,
    })
  }

  return {
    data: baseRows.map((row) => {
      const net = networkById.get(row.id)
      return {
        ...row,
        hasProxy: net?.hasProxy ?? false,
        maskedProxyHost: net?.maskedProxyHost ?? null,
        apiBaseUrl: net?.apiBaseUrl ?? null,
      }
    }),
  }
}

/** Internal lookup by botId — no auth check, for use in webhook handler only */
export const findIntegrationMaxByBotId = async ({
  botId,
}: {
  botId: string
}): Promise<IntegrationMaxModel | null> =>
  await maxIntegrationService.findByBotId(botId)
