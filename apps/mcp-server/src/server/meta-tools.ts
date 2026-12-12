import {
  type DynamicTool,
  getCachedTools,
  getToolByName,
} from "../openapi-loader"
import {
  errorResult,
  executeTool,
  jsonResult,
  type ToolCallResult,
} from "./execute-tool"

/**
 * Static tool definitions for the two meta-tools that give an agent access
 * to the ~300 operations excluded from `tools/list` by `visibility: "hidden"`.
 */
export const META_TOOLS = [
  {
    name: "search_tools",
    description:
      "Search the full FreeFunnel API for tools not listed in tools/list (supports both English and Russian queries). " +
      "Returns each match's name, description and inputSchema. " +
      "Use when no listed tool fits — then run it with call_tool.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "What you want to do, in English or Russian.",
        },
        limit: {
          type: "number",
          description: "Max results (default 10, max 25).",
        },
      },
      required: ["query"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "call_tool",
    description:
      "Execute any FreeFunnel tool by name, including ones discovered via search_tools outside tools/list.",
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Exact tool name from search_tools.",
        },
        arguments: { type: "object", description: "Arguments for that tool." },
      },
      required: ["name"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
] as const

const DEFAULT_SEARCH_LIMIT = 10
const MAX_SEARCH_LIMIT = 25
const NAME_TOKEN_WEIGHT = 2
const DESCRIPTION_TOKEN_WEIGHT = 1
const PHRASE_MATCH_BONUS = 3
const UNICODE_TOKEN_RE = /[\p{L}\p{N}]+/gu

const RUSSIAN_STEM_SYNONYMS: ReadonlyArray<
  readonly [stem: string, mappedTokens: readonly string[]]
> = [
  ["вебинар", ["webinar", "webinars", "reschedule", "enrollments"]],
  ["эфир", ["webinar", "webinars"]],
  ["лендинг", ["funnel", "leads", "landing", "forms"]],
  ["мини", ["funnel", "leads", "landing", "forms"]],
  ["посадочн", ["funnel", "leads", "landing", "forms"]],
  ["форм", ["funnel", "leads", "forms", "submissions"]],
  ["заявк", ["funnel", "leads", "submissions"]],
  ["шаблон", ["starter", "template", "templates"]],
  ["воронк", ["flow", "flows", "funnel"]],
  ["сценари", ["flow", "flows", "spec"]],
  ["контакт", ["contact", "contacts"]],
  ["лид", ["contact", "contacts", "lead", "leads", "funnel"]],
  ["подписчик", ["contact", "contacts", "subscription"]],
  ["рассылк", ["broadcast", "broadcasts"]],
  ["цепочк", ["sequence", "sequences"]],
  ["триггер", ["trigger", "triggers"]],
  ["ключев", ["keyword", "keywords"]],
  ["тег", ["tag", "tags"]],
  ["метк", ["tag", "tags"]],
  ["пол", ["field", "fields", "custom"]],
  ["аналитик", ["analytics", "stats"]],
  ["статистик", ["analytics", "stats"]],
  ["агент", ["ai", "agents"]],
  ["баз", ["ai", "files"]],
  ["знани", ["ai", "files"]],
  ["диалог", ["conversation", "conversations"]],
  ["сообщен", ["message", "messages"]],
  ["созда", ["create"]],
  ["обнов", ["update"]],
  ["удал", ["delete"]],
  ["список", ["list"]],
]

export function tokenize(text: string): string[] {
  return text.toLowerCase().match(UNICODE_TOKEN_RE) ?? []
}

function expandQueryTokens(rawTokens: readonly string[]): string[] {
  const expanded = new Set<string>(rawTokens)
  for (const token of rawTokens) {
    for (const [stem, mapped] of RUSSIAN_STEM_SYNONYMS) {
      if (token.startsWith(stem)) {
        for (const en of mapped) {
          expanded.add(en)
        }
      }
    }
  }
  return [...expanded]
}

type ToolTokens = { name: Set<string>; description: Set<string> }

const toolTokensCache = new WeakMap<DynamicTool, ToolTokens>()

function getToolTokens(tool: DynamicTool): ToolTokens {
  const cached = toolTokensCache.get(tool)
  if (cached) {
    return cached
  }
  const tokens: ToolTokens = {
    name: new Set(tokenize(tool.name)),
    description: new Set(tokenize(tool.description)),
  }
  toolTokensCache.set(tool, tokens)
  return tokens
}

function scoreTool(
  tool: DynamicTool,
  queryTokens: string[],
  queryPhrase: string,
): number {
  const { name: nameTokens, description: descriptionTokens } =
    getToolTokens(tool)

  let score = 0
  for (const token of queryTokens) {
    if (nameTokens.has(token)) {
      score += NAME_TOKEN_WEIGHT
    }
    if (descriptionTokens.has(token)) {
      score += DESCRIPTION_TOKEN_WEIGHT
    }
  }

  if (
    queryPhrase.length > 0 &&
    `${tool.name} ${tool.description}`.toLowerCase().includes(queryPhrase)
  ) {
    score += PHRASE_MATCH_BONUS
  }

  return score
}

export function searchTools(query: string, limit?: number): DynamicTool[] {
  const queryPhrase = query.trim().toLowerCase()
  const queryTokens = expandQueryTokens(tokenize(query))
  const cappedLimit = Math.min(
    Math.max(
      limit !== undefined && Number.isFinite(limit)
        ? limit
        : DEFAULT_SEARCH_LIMIT,
      1,
    ),
    MAX_SEARCH_LIMIT,
  )

  return getCachedTools()
    .map((tool) => ({ tool, score: scoreTool(tool, queryTokens, queryPhrase) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score
      }
      const aIsGet = a.tool.method === "GET"
      const bIsGet = b.tool.method === "GET"
      if (aIsGet !== bIsGet) {
        return aIsGet ? -1 : 1
      }
      return a.tool.name.length - b.tool.name.length
    })
    .slice(0, cappedLimit)
    .map(({ tool }) => tool)
}

export function handleSearchTools(
  args: Record<string, unknown>,
): ToolCallResult {
  const query = args.query
  if (typeof query !== "string" || query.trim().length === 0) {
    return errorResult("search_tools requires a non-empty 'query' string.")
  }
  const limit = typeof args.limit === "number" ? args.limit : undefined

  const matches = searchTools(query, limit).map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  }))

  return jsonResult(matches)
}

export async function handleCallTool(
  args: Record<string, unknown>,
  apiKey: string,
): Promise<ToolCallResult> {
  const name = args.name
  if (typeof name !== "string" || name.trim().length === 0) {
    return errorResult("call_tool requires a non-empty 'name' string.")
  }

  const tool = getToolByName(name)
  if (!tool) {
    return errorResult(`Unknown tool: ${name}`)
  }

  const suppliedArguments = args.arguments
  if (
    suppliedArguments !== undefined &&
    (typeof suppliedArguments !== "object" ||
      suppliedArguments === null ||
      Array.isArray(suppliedArguments) ||
      Object.getPrototypeOf(suppliedArguments) !== Object.prototype)
  ) {
    return errorResult("call_tool 'arguments' must be a JSON object.")
  }

  const toolArguments = (suppliedArguments ?? {}) as Record<string, unknown>

  return await executeTool(tool, toolArguments, apiKey)
}
