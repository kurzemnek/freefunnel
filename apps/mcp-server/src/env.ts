import { createEnv } from "@t3-oss/env-core"
import { z } from "zod"

export const env = createEnv({
  server: {
    CHATBOTX_API_KEY: z.string().trim().default(""),
    CHATBOTX_API_URL: z.url().default("http://localhost:3123/api"),
    CHATBOTX_ALLOW_SELF_SIGNED_CERT: z.enum(["true", "false"]).optional(),
    CHATBOTX_MCP_TRANSPORT: z.enum(["stdio", "sse", "both"]).default("both"),
    CHATBOTX_MCP_HOST: z.string().default("0.0.0.0"),
    CHATBOTX_MCP_PORT: z.coerce.number().int().positive().default(3333),
    CHATBOTX_MCP_SSE_PATH: z.string().default("/sse"),
    CHATBOTX_MCP_MESSAGES_PATH: z.string().default("/messages"),
    CHATBOTX_MCP_CORS_ORIGIN: z.string().trim().default(""),
    CHATBOTX_MCP_SERVER_NAME: z.string().optional(),
    CHATBOTX_MCP_SERVER_INSTRUCTIONS: z
      .string()
      .default(
        "This MCP server is connected to a live FreeFunnel workspace. Whenever the user asks to inspect or build flows, starter templates, mini-landings (/p/{slug}), webinars, contacts, tags, custom fields, conversations, broadcasts, sequences, or AI assistants, use the available MCP tools (and search_tools / call_tool for additional operations) to read and mutate real-time workspace state.",
      ),
    CHATBOTX_SPEC_TTL_MS: z.coerce.number().int().positive().default(300_000),
    CHATBOTX_HTTP_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(30_000),
  },
  runtimeEnv: process.env,
})
