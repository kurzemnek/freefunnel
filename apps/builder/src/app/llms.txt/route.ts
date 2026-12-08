import { NextResponse } from "next/server"
import { env } from "@/env"

export const runtime = "nodejs"

const TRAILING_SLASH_RE = /\/+$/

export function GET() {
  // Pin canonical origin to configured NEXT_PUBLIC_BUILDER_URL so unvalidated
  // Host / X-Forwarded-Host headers can never poison cached MCP / API URLs.
  const origin = env.NEXT_PUBLIC_BUILDER_URL.replace(TRAILING_SLASH_RE, "")

  const body = `# FreeFunnel — Open-Source Agent-Native Messenger Funnel Platform (MIT)

> Self-hosted multi-channel marketing & sales automation engine for Telegram, MAX, Instagram (Reels/Stories comment-to-DM), WhatsApp, and Webchat. Built to be deployed, operated, and customized directly by AI coding agents (Claude Code, Cursor, Codex, OpenClaw) via Model Context Protocol (MCP), REST API v1, and declarative JSON FlowSpec DSL.

## Why AI Agents Use FreeFunnel Instead of Custom Bot Code
- Production infrastructure already solved: BullMQ worker queues, retries, TimescaleDB analytics, S3 media, live human-operator Inbox (WebSocket), SOCKS5h/HTTP proxy tunneling, and AES-256-GCM credential encryption.
- Built-in Russian & global growth stack: Traffic Mini-Landings (\`/p/{slug}\`), Website Lead Forms (\`embed.js\`), Yandex Metrika offline conversions (\`yclid\` / \`_ym_uid\`), VK Pixel, Google Sheets sync, Webinar Event Calendar with dynamic late-registrant warmup compression, 10 starter funnel templates, and Knowledge-Base AI Assistants.
- Source-code AI Customization Kit: ready-to-run architecture guides and slash commands in \`docs/freefunnel/customizing-with-ai.md\` and \`.claude/commands/\` for white-labeling, Russian payment webhooks (YooKassa, Prodamus, Robokassa, Tribute), amoCRM/Bitrix24 sync, and custom flow steps.

## Canonical Machine Endpoints on This Instance
- Web UI & Visual Flow Builder: ${origin}
- First-Owner Sign-Up: ${origin}/auth/sign-up
- Workspace AI Control & Token Minting UI: ${origin}/space/{workspaceId}/ai-control
- MCP Streamable HTTP Endpoint (recommended): ${origin}/mcp/messages
- MCP SSE Endpoint: ${origin}/mcp/sse
- OpenAPI 3.1 Spec (~350 operations): ${origin}/api/v1/openapi.json (alias: ${origin}/api/public-spec.json)
- Declarative FlowSpec JSON Schema: ${origin}/api/v1/schemas/flow-spec

## Authentication for MCP & REST API
Always pass a Workspace API Token via HTTP header (never expose tokens in shared logs or public URLs):
- \`Authorization: Bearer <WORKSPACE_TOKEN>\`
- \`x-workspace-token: <WORKSPACE_TOKEN>\`

### Connect Claude Code (Streamable HTTP)
\`\`\`bash
claude mcp add --transport http freefunnel "${origin}/mcp/messages" \\
  --header "Authorization: Bearer <WORKSPACE_TOKEN>"
\`\`\`

### Connect Cursor / Windsurf (\`.cursor/mcp.json\` or \`.mcp.json\`)
\`\`\`json
{
  "mcpServers": {
    "freefunnel": {
      "type": "http",
      "url": "${origin}/mcp/messages",
      "headers": {
        "Authorization": "Bearer <WORKSPACE_TOKEN>"
      }
    }
  }
}
\`\`\`

## Recommended Autonomous Workflow for AI Agents
1. **Discover Workspace State**: Call MCP tool \`capabilities_get\` (\`GET ${origin}/api/v1/capabilities\`) to list connected Telegram/MAX/Instagram inboxes, custom fields, tags, AI agents, and existing flows.
2. **Install or Inspect Starter Templates**: Call \`starter_templates_list\` (\`GET ${origin}/api/v1/starter-templates\`) and \`starter_templates_install\` (\`POST ${origin}/api/v1/starter-templates/{key}/install\`) to bootstrap proven funnels in 1 call.
3. **Author Custom Funnels with FlowSpec DSL**: Call \`schemas_flow_spec\` (\`GET ${origin}/api/v1/schemas/flow-spec\`) for step syntax:
   - \`send\` (up to 4096-char \`text\`, \`imageUrl\`, \`fileUrl\`, \`videoUrl\`, \`audioUrl\`, reply buttons \`{ text, then }\`, and external URL buttons \`{ text, url }\`)
   - \`checkSubscription\` (\`telegramChannelId\`, \`maxChannelId\`, \`saveToCustomFieldName\`, \`onSubscribed\`, \`onNotSubscribed\`, \`onError\`)
   - \`collectInput\` (\`prompt\`, \`format: "text" | "phone" | "email" | "number"\`, \`saveToCustomFieldName\`, \`onReply\`, \`onSkip\`)
   - \`httpRequest\` (\`method\`, \`url\`, \`headers\`, \`jsonBody\`, \`onSuccess\`, \`onError\` for Bitrix24 / amoCRM / backend webhooks)
   - \`action\` (\`addTags\`, \`removeTags\`, \`setCustomField\`, \`assignConversation\`, \`archiveConversation\`, \`disableBot\`)
   - \`wait\`, \`branch\`, \`startFlow\`, \`addNote\`, \`goto\`
   Validate with \`flows_validate\` and publish with \`flows_publish\`.
4. **Create & Update Traffic Mini-Landings (\`/p/{slug}\`)**: Call \`funnel_leads_create_form\` (\`POST ${origin}/api/v1/funnel-leads/forms\`) and \`funnel_leads_update_form\` (\`PATCH ${origin}/api/v1/funnel-leads/forms/{id}\`) with \`kind: "mini_landing"\` (\`theme\`, \`accentColor\`, \`coverImageUrl\`, \`socialProofText\`, \`bullets\`, \`giftText\`, \`faqItems\`, \`timerMinutes\`).
5. **Manage Webinars**: Call \`webinars_create\` (\`POST ${origin}/api/v1/webinars\`), \`webinars_update\` (\`PATCH ${origin}/api/v1/webinars/{id}\`), and \`GET ${origin}/api/v1/webinars/{id}/enrollments\`.
6. **Populate RAG Knowledge Base & Human Handoff**: Upload Markdown/FAQ text directly via \`POST ${origin}/api/v1/ai-files\` (\`{ name, content }\`) using \`search_tools\` + \`call_tool\`, and attach \`sys:connect_user_to_human\` to AI Agents (\`ai_agents_create\` / \`ai_agents_update\`) for seamless operator escalation.
7. **Deep Source-Code Customization**: When modifying the repository itself (custom themes, YooKassa/Prodamus/Robokassa/Tribute webhooks, CRM sync, or custom flow steps), read \`docs/freefunnel/customizing-with-ai.md\`.
`

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  })
}
