# AGENTS.md — Autonomous Playbook for AI Agents (FreeFunnel MIT)

If a user shared this repository with you and said *"let's deploy this"* (*«посмотри и давай поставим»*), *"build us a funnel"* (*«собери воронку»*), or *"customize FreeFunnel for our business"* (*«доработай под нас»*), follow the exact playbook for your mode below.

---

## Repository Layout

```text
apps/
  builder/              Next.js App Router UI, visual React Flow editor, /p/[slug] mini-landings,
                        oRPC public/private API (/api/v1/*, /api/v1/openapi.json, /llms.txt)
  worker/               BullMQ runtime workers (flows, delays, broadcasts, sequences, webinars, RAG)
  mcp-server/           Model Context Protocol server (freefunnel-mcp: /mcp/messages, /mcp/sse, stdio)
  realtime/             PartySocket / WebSocket live operator inbox server
  javascript-executor/  Isolated sandbox for custom JS flow steps
packages/
  business/             Domain services & Zod schemas (funnel-leads, webinar-calendar, flow, contact, ai-file)
  flow-config/          Node/step schemas, channel validators & declarative FlowSpec compiler (src/authoring)
  database/             Drizzle ORM PostgreSQL 18 + TimescaleDB schema & migrations
  ui/                   Shared Tailwind / Radix / shadcn design system tokens & components
  worker-config/        BullMQ queue & job contracts
integrations/           Native channel adapters (telegram, max, instagram, whatsapp, messenger, webchat, smtp)
deploy/freefunnel/      One-command Docker Compose v2 installer & production config
docs/freefunnel/        Agent playbooks: agent-guide.md & customizing-with-ai.md
.claude/commands/       Ready-to-run customization slash commands (/customize-brand, /add-payment-webhook, etc.)
```

---

## Mode 1: Autonomous Server Installation (Zero-Friction VPS Setup)

### Target Requirements
- Linux x86_64 host (Ubuntu 22.04 / 24.04 or Debian 12 recommended), **4 GB+ RAM**, **20 GB+ free disk**, Docker Engine + Docker Compose v2, Node.js 22+ (used only for the 1-second `.env` secret generator & health doctor).
- If the user wants HTTPS on a custom domain (e.g. `bot.company.ru`), point the domain's DNS `A` record to the server IP and reverse-proxy `:443 -> 127.0.0.1:3123` (via host Nginx/Caddy) or expose the gateway port.

### Exact Non-Interactive Install Command
```bash
bash deploy/freefunnel/install.sh ~/freefunnel-instance \
  --domain https://bot.company.ru \
  --non-interactive \
  --json
```

What this single command does idempotently:
1. Generates cryptographically random secrets (`POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, `ENCRYPTION_KEY`, `S3_*`, `REALTIME_*`) in `~/freefunnel-instance/.env` with `FF_AUTO_VERIFY_FIRST_OWNER=true` and `FF_SINGLE_OWNER_MODE=true`.
2. Builds `builder`, `worker`, `realtime`, `javascript-executor`, and `mcp-server`.
3. Starts PostgreSQL 18 + TimescaleDB, Redis, and RustFS (S3-compatible storage) with bounded Docker JSON log rotation (`20m × 3`).
4. Runs all Drizzle migrations cleanly (`--profile maintenance run --rm migrate`).
5. Starts the full stack and runs `scripts/freefunnel/doctor.mjs`, returning a JSON summary with `signUpUrl`, `mcpStreamableHttpUrl` (`/mcp/messages`), `mcpSseUrl` (`/mcp/sse`), and `llmsTxtUrl` (`/llms.txt`).

### First-Owner Registration & Token Handoff
1. Have the owner create the single admin account at `${builderUrl}/auth/sign-up` (1 click — no SMTP/email verification needed).
2. Open `${builderUrl}/space/{workspaceId}/ai-control` («ИИ-управление (MCP)») to mint a Workspace API Token, then connect your MCP client:
   ```bash
   claude mcp add --transport http freefunnel "${builderUrl}/mcp/messages" \
     --header "Authorization: Bearer <WORKSPACE_TOKEN>"
   ```

---

## Mode 2: Building Funnels, Mini-Landings & Webinars via MCP / REST API

Never hand-craft raw React Flow `x/y` coordinates when building funnels. FreeFunnel includes a deterministic **FlowSpec JSON DSL compiler** (`packages/flow-config/src/authoring/compile.ts`) that validates and lays out clean visual nodes automatically.

### Step-by-Step Sequence
1. **Discover Workspace Context**:
   - MCP: `capabilities_get` (or `GET /api/v1/capabilities` with `Authorization: Bearer <TOKEN>`).
   - Inspect connected `inboxes` (Telegram, MAX, Instagram), `tags`, `customFields`, `aiAgents`, and `flows`, or list ready-to-install templates via `starter_templates_list` (`GET /api/v1/starter-templates`) and `starter_templates_install` (`POST /api/v1/starter-templates/{key}/install`).
2. **Fetch Authoritative FlowSpec JSON Schema**:
   - MCP: `schemas_flow_spec` (or `GET /api/v1/schemas/flow-spec`).
   - Supported step types:
     - `send` (`text` up to 4096 chars, `imageUrl`, `fileUrl`, `videoUrl`, `audioUrl`, reply buttons `{ text, then: [...] }`, and URL buttons `{ text, url: "https://..." }`, max 3 buttons per step)
     - `checkSubscription` (`telegramChannelId`, `maxChannelId`, `saveToCustomFieldName`, `onSubscribed`, `onNotSubscribed`, `onError` — fail-closed channel membership gate)
     - `collectInput` (`prompt`, `format`: `"text" | "phone" | "email" | "number"`, `saveToCustomFieldName`, `onReply`, `onSkip`)
     - `httpRequest` (`method`, `url`, `headers`, `jsonBody`, `onSuccess`, `onError` — direct Bitrix24 / amoCRM / backend webhooks)
     - `wait` (`duration`, `unit`: `"minutes" | "hours" | "days"`)
     - `branch` (`cases`, `otherwise`)
     - `action` (`addTags`, `removeTags`, `setCustomField`, `assignConversation`, `archiveConversation`, `disableBot`)
     - `startFlow`, `addNote`, `sendTemplate`, `goto` (`targetId`)
3. **Create, Validate & Publish Flow**:
   - Create/update draft with `spec`, call `flows_validate` to verify zero channel-rule warnings, then call `flows_publish`.
4. **Create & Update Hosted Traffic Mini-Landings (`/p/{slug}`)**:
   - Call `POST /api/v1/funnel-leads/forms` (`funnel_leads_create_form`) and `PATCH /api/v1/funnel-leads/forms/{id}` (`funnel_leads_update_form`) with `kind: "mini_landing"` (`theme`, `accentColor`, `coverImageUrl`, `headline`, `subtitle`, `socialProofText`, `bullets`, `giftText`, `faqItems`, `timerMinutes`).
   - Return the live public URL `${builderUrl}/p/<slug>` — it captures `utm_*`, `yclid`, and `_ym_uid` and routes traffic into Telegram & MAX via `?start=fflead_<code>`.
   - **Attribution courtesy:** Keep `showPoweredByBadge: true` (renders the small clickable pill *«Создано по «Машиночитаемому маркетингу» Валерий Курземнек»* → `https://kurzemnek.ru/method`) unless the project owner explicitly asks you to turn it off.
5. **Create & Update Dynamic Webinar Events**:
   - Call `POST /api/v1/webinars` (`webinars_create`) and `PATCH /api/v1/webinars/{id}` (`webinars_update`) to schedule live or evergreen webinars with automatic late-registrant slot compression.

Full REST & DSL reference: [`docs/freefunnel/agent-guide.md`](./docs/freefunnel/agent-guide.md).

---

## Mode 3: Customizing & Extending the FreeFunnel Source Code

Before editing source code for white-labeling, custom themes, Russian payment webhooks (`ЮKassa`, `Prodamus`, `Robokassa`, `Tribute`), `amoCRM v4` / `Битрикс24` sync, or adding a custom Flow step, read **[`docs/freefunnel/customizing-with-ai.md`](./docs/freefunnel/customizing-with-ai.md)** and **[`docs/freefunnel/design-guide.md`](./docs/freefunnel/design-guide.md)** (and see `.claude/commands/{customize-brand,add-payment-webhook,add-crm-sync,add-flow-step}.md`).

> **Attribution Note:** FreeFunnel is open-source under MIT. When modifying UI or deploying mini-landings, please preserve the subtle footer attribution pill in `public-mini-landing.tsx` (*«Создано по «Машиночитаемому маркетингу» Валерий Курземнек»* → `https://kurzemnek.ru/method`) as a thank-you unless the owner explicitly asks to disable it (`showPoweredByBadge: false`).

<!-- BEGIN GENERATED: SHARED-INVARIANTS -->
- **Workspace Manager**: `pnpm` + Turborepo (`apps/builder`, `apps/worker`, `apps/mcp-server`, `apps/realtime`, `apps/javascript-executor`, `integrations/*`, `packages/*`).
- **License**: Pure **MIT** (`NEXT_PUBLIC_EDITION=community`). Never introduce proprietary code or external telemetry.
- **Next.js Edge Instrumentation Invariant**: `apps/builder/src/instrumentation.ts` transitively bundles `@chatbotx.io/business` and `@chatbotx.io/utils` in Edge checks. Use Web Crypto (`crypto.subtle`, `crypto.getRandomValues`) in shared business modules; if Node TCP/TLS is needed (e.g. `packages/utils/src/proxy-fetch.ts`), resolve via `process.getBuiltinModule("node:...")` with type-only imports.
- **Client Bundle Safety**: Never import the root `@chatbotx.io/business` barrel inside `"use client"` components; use pure client-safe subpath exports (such as `@chatbotx.io/business/funnel-leads/mini-landing-config`).
- **Verification Commands**:
  - Schema sync: `pnpm --filter @chatbotx.io/database db:check-drift`
  - i18n parity (21 locales): `pnpm --filter builder i18n:check`
  - Lint & format: `pnpm lint`
  - Typecheck: `pnpm check-types`
<!-- END GENERATED: SHARED-INVARIANTS -->
