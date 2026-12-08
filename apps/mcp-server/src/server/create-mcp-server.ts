import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js"
import {
  name as packageName,
  version as packageVersion,
} from "../../package.json"
import { env } from "../env"
import {
  getToolByName,
  getVisibleTools,
  refreshOpenApiSpecIfStale,
} from "../openapi-loader"
import { introspectToken } from "../token-introspection"
import { errorResult, executeTool } from "./execute-tool"
import { handleCallTool, handleSearchTools, META_TOOLS } from "./meta-tools"

export type CreateMcpServerOptions = {
  getApiKey?: () => string
}

type InputSchema = {
  type: "object"
  properties?: Record<string, unknown>
  required?: string[]
  [key: string]: unknown
}

const NO_API_KEY_MESSAGE =
  "No workspace token configured. Pass Authorization: Bearer <token> (or x-workspace-token) or set CHATBOTX_API_KEY in the server environment."

export const createMcpServer = (
  options?: CreateMcpServerOptions,
): McpServer => {
  const mcpServer = new McpServer(
    {
      name: env.CHATBOTX_MCP_SERVER_NAME ?? packageName,
      version: packageVersion,
    },
    { instructions: env.CHATBOTX_MCP_SERVER_INSTRUCTIONS },
  )

  const getApiKey = (): string =>
    (options?.getApiKey?.() || env.CHATBOTX_API_KEY).trim()

  // Bypass McpServer's high-level tool API to support raw JSON Schema from
  // the OpenAPI spec. We register handlers on the underlying low-level server.
  mcpServer.server.registerCapabilities({ tools: {} })

  mcpServer.server.setRequestHandler(ListToolsRequestSchema, async () => {
    const apiKey = getApiKey()
    if (!apiKey) {
      return { tools: [] }
    }
    await refreshOpenApiSpecIfStale()
    const introspection = await introspectToken(apiKey)
    return {
      tools: [
        ...META_TOOLS,
        ...getVisibleTools(introspection).map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema as InputSchema,
          annotations: tool.annotations,
        })),
      ],
    }
  })

  mcpServer.server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params
    const toolArgs = (args ?? {}) as Record<string, unknown>

    const apiKey = getApiKey()
    if (!apiKey) {
      return errorResult(NO_API_KEY_MESSAGE)
    }

    if (name === "search_tools") {
      return handleSearchTools(toolArgs)
    }

    if (name === "call_tool") {
      return await handleCallTool(toolArgs, apiKey)
    }

    const tool = getToolByName(name)
    if (!tool) {
      return errorResult(`Unknown tool: ${name}`)
    }

    return await executeTool(tool, toolArgs, apiKey)
  })

  return mcpServer
}
