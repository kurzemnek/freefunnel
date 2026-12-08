# FreeFunnel MCP Server

[Model Context Protocol](https://modelcontextprotocol.io) server for **FreeFunnel (MIT)**. Gives AI agents (Claude Code, Cursor, Codex, Windsurf, ChatGPT, OpenClaw) access to your live FreeFunnel workspace through tools that are **automatically generated** from the FreeFunnel OpenAPI 3.1 spec.

## How it works

On startup the server fetches `{CHATBOTX_API_URL}/public-spec.json` (also available at `{CHATBOTX_API_URL}/v1/openapi.json`) and registers one MCP tool per API operation marked `x-mcp.visibility: "default"`. `CHATBOTX_API_URL` is the API origin **including** the `/api` path prefix (e.g. `http://localhost:3123/api` or `https://bot.company.ru/api`).

The spec refreshes in the background whenever it is older than `CHATBOTX_SPEC_TTL_MS` (default 5 minutes), so newly added public operations appear on the next `tools/list` call without restarting the MCP server.

### Default tools vs. the full API

FreeFunnel's public API has ~350 operations. Listing all of them at once overwhelms an LLM's context window, so `tools/list` returns a curated default set (see below) plus two meta-tools:

| Tool | Description |
|---|---|
| `search_tools` | Search the full API (in English or Russian!) for any tool outside the default set. Returns each match's `name`, `description`, and `inputSchema`. |
| `call_tool` | Execute any tool by name, including tools discovered via `search_tools`. |

### Scope-based filtering & Session Security

- Every SSE / Streamable HTTP session requires a valid non-empty Workspace API Token (`Authorization: Bearer <TOKEN>` or `x-workspace-token: <TOKEN>`) at initialization and pins its SHA-256 hash in constant time (`timingSafeEqual`) for the lifetime of the session (up to 256 concurrent sessions, 30-minute idle TTL).
- `tools/list` is narrowed to the calling token's scopes and `read_only` / `full` permission via `GET /v1/token`.

## Available tools

Tool names are derived from the OpenAPI `operationId` converted to `snake_case` (e.g. `funnelLeads.createForm` → `funnel_leads_create_form`). The curated default set contains 51 tools:

### Capabilities & Schemas

| Tool | Description |
|---|---|
| `capabilities_get` | Discover the workspace's inboxes, templates, fields, tags, AI agents, sequences, and flows |
| `schemas_flow_spec` | Get JSON Schema for the declarative FlowSpec DSL |
| `token_get` | Get calling token workspace id, permission, and scopes |

### Starter Templates

| Tool | Description |
|---|---|
| `starter_templates_list` | List starter funnel templates with full FlowSpec definitions |
| `starter_templates_install` | Install starter funnel template (with optional channel IDs, publish, webinar & mini-landing) |

### Funnel Leads & Mini-Landings (`/p/{slug}`)

| Tool | Description |
|---|---|
| `funnel_leads_list_forms` | List mini-landings and site lead capture forms with conversion counters |
| `funnel_leads_create_form` | Create traffic mini-landing (`/p/{slug}`) or website lead form |
| `funnel_leads_update_form` | Update mini-landing copy, theme, palette, FAQ, pixels, or bot bindings |

### Webinars

| Tool | Description |
|---|---|
| `webinars_list` | List live and evergreen autowebinar events with stats |
| `webinars_create` | Create webinar event with late-registrant warmup compression |
| `webinars_update` | Update webinar event and recompute pending enrollment slots |

### Flows

| Tool | Description |
|---|---|
| `flows_list` | List flows |
| `flows_get` | Get flow |
| `flows_create` | Create flow from FlowSpec DSL or graph |
| `flows_update_draft` | Update flow draft |
| `flows_publish` | Publish flow |
| `flows_validate` | Compile and validate FlowSpec without publishing |

### AI Agents & Knowledge Base

| Tool | Description |
|---|---|
| `ai_agents_list` | List AI agents |
| `ai_agents_create` | Create AI agent |
| `ai_agents_update` | Update AI agent |
| `ai_files_list` | List AI knowledge-base files |
| `ai_functions_list` | List AI functions |

### Analytics

| Tool | Description |
|---|---|
| `analytics_new_contact_counts_per_day` | Get new contact counts per day |
| `analytics_blocked_contacts_per_day` | Get blocked contacts per day |
| `analytics_flow_stats` | Get flow analytics |
| `analytics_broadcast_stats` | Get broadcast stats |
| `analytics_sequence_step_stats` | Get sequence step stats |

### Broadcasts

| Tool | Description |
|---|---|
| `broadcasts_list` | List broadcasts |
| `broadcasts_get` | Get broadcast |
| `broadcasts_stop` | Stop broadcast |

### Contacts

| Tool | Description |
|---|---|
| `contacts_create` | Create contact |
| `contacts_get` | Get contact by identifier (`id:123`, `email:...`, `phone:+7...`) |
| `contacts_list` | List contacts |
| `contacts_list_tags` | Get all tags added to contact |
| `contacts_add_tags_by_name` | Add tags to contact by name |
| `contacts_list_custom_fields` | Get all custom fields from contact |
| `contacts_set_custom_field` | Set contact custom field value |
| `contacts_list_messages` | List messages for contact |
| `contacts_send_message` | Send message to contact |
| `contacts_send_flow` | Send flow to contact |
| `contacts_list_sequences` | List contact sequence subscriptions |
| `contacts_subscribe_sequences` | Subscribe contact to sequences |

### Conversations & Messages

| Tool | Description |
|---|---|
| `conversations_list` | List conversations |
| `conversations_get` | Get conversation |
| `conversations_assign` | Assign or unassign conversation to operator or team |
| `messages_list` | List messages on conversation |

### Keywords, Sequences & Error Logs

| Tool | Description |
|---|---|
| `keywords_list` | List keywords (automated responses) |
| `sequences_list` | List sequences |
| `sequences_get` | Get sequence |
| `sequences_update` | Update sequence name or active state |
| `error_logs_list` | List error logs |

Everything else — plain-text RAG uploads (`ai_files_create`), webinar enrollments (`webinars_list_enrollments`), webinar rescheduling (`webinars_reschedule`), lead submissions (`funnel_leads_list_submissions`), tags/triggers/custom-fields management, webhooks, and deletes — is reachable via `search_tools` → `call_tool`.

## Prerequisites

- Node.js >= 20
- A FreeFunnel Workspace API Token (`/space/{workspaceId}/ai-control`)

## Quick start

### Option A — Streamable HTTP (recommended)

Every Docker deployment exposes the built-in MCP server at `/mcp/messages`.

**Claude Code CLI:**
```bash
claude mcp add --transport http freefunnel "https://your-instance.ru/mcp/messages" \
  --header "Authorization: Bearer <WORKSPACE_TOKEN>"
```

**Cursor / Windsurf (`.cursor/mcp.json` or `.mcp.json`):**
```json
{
  "mcpServers": {
    "freefunnel": {
      "type": "http",
      "url": "http://localhost:3123/mcp/messages",
      "headers": {
        "Authorization": "Bearer <WORKSPACE_TOKEN>"
      }
    }
  }
}
```

### Option B — Local stdio

```bash
claude mcp add freefunnel \
  -e CHATBOTX_API_KEY=<WORKSPACE_TOKEN> \
  -e CHATBOTX_API_URL=http://localhost:3123/api \
  -e CHATBOTX_MCP_TRANSPORT=stdio \
  -- node apps/mcp-server/dist/index.mjs
```

## Configuration

| Variable | Description | Default |
|---|---|---|
| `CHATBOTX_API_KEY` | Workspace token (stdio fallback) | `""` |
| `CHATBOTX_API_URL` | FreeFunnel API URL including `/api` | `http://localhost:3123/api` |
| `CHATBOTX_MCP_TRANSPORT` | `stdio` \| `sse` \| `both` | `both` |
| `CHATBOTX_MCP_HOST` | HTTP/SSE bind host | `0.0.0.0` |
| `CHATBOTX_MCP_PORT` | HTTP/SSE port | `3333` |
| `CHATBOTX_MCP_SSE_PATH` | SSE endpoint path | `/sse` |
| `CHATBOTX_MCP_MESSAGES_PATH` | Streamable HTTP / JSON-RPC messages path | `/messages` |
| `CHATBOTX_MCP_CORS_ORIGIN` | Explicit allowed CORS origin (omitted when empty) | `""` |
| `CHATBOTX_SPEC_TTL_MS` | OpenAPI spec & token introspection cache TTL (ms) | `300000` |
| `CHATBOTX_HTTP_TIMEOUT_MS` | Upstream HTTP request timeout (ms) | `30000` |
