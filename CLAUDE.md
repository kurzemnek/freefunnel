@AGENTS.md

## Claude Code — FreeFunnel Autonomous Quick Reference

- **Autonomous VPS Installation**: Run `bash deploy/freefunnel/install.sh ~/freefunnel-instance --domain https://<domain> --non-interactive --json` — outputs ready JSON with `signUpUrl`, `mcpStreamableHttpUrl` (`/mcp/messages`), `mcpSseUrl` (`/mcp/sse`), and `llmsTxtUrl` (`/llms.txt`).
- **Autonomous Funnel & Mini-Landing Construction**: Connect via `claude mcp add --transport http freefunnel "<url>/mcp/messages" --header "Authorization: Bearer <TOKEN>"`, then run `capabilities_get` → `starter_templates_list` / `schemas_flow_spec` → `flows_validate` → `flows_publish` → `funnel_leads_create_form` (`kind: "mini_landing"`).
- **Source-Code Customization Kit**: Read [`docs/freefunnel/customizing-with-ai.md`](./docs/freefunnel/customizing-with-ai.md) or invoke `/customize-brand`, `/add-payment-webhook`, `/add-crm-sync`, `/add-flow-step` for white-labeling, YooKassa/Prodamus/Robokassa/Tribute webhooks, amoCRM/Bitrix24 sync, and custom flow steps.

### Skill → task mapping

| Task | Skill to read first |
|------|---------------------|
| Broad/ambiguous request, onboarding, "where does X live" | `chatbotx-basecode` |
| White-labeling, payment webhooks, amoCRM/Bitrix24 sync, custom flow steps | [`docs/freefunnel/customizing-with-ai.md`](./docs/freefunnel/customizing-with-ai.md) |
| New feature / page | `feature-scaffold` |
| Builder UI component, form, table, dialog, or any user-facing string | `builder-ui-i18n` |
| New API endpoint | `orpc-api` |
| New public API endpoint that should surface in the CLI/MCP, or CLI/MCP docs/skill drift | `cli-mcp-docs` |
| Business logic, new service method, any DB read/write from app code | `business-data-access` |
| New DB table or migration | `drizzle-database` |
| New background job or queue | `worker-development` |
| New channel integration | `integration-channel` |
| Contact filter field/operator, filter SQL, or contact-based audience | `contact-filter` |
| Comment automation (auto-reply/like/hide on post comments — Messenger, Instagram, Threads, TikTok) | `comment-automation` |
| Minigame tool (Jackpot CRUD, prize draw, public play link/token, extending to a new minigame type) | `minigame` |
| New flow step with states (success/error/skip routing) | `flow-step-development` |
| Dev/build/lint commands | `turborepo-workflow` |
| Approved implementation plan | `implement-plan` |
| Security-sensitive change (auth, scoping, webhooks, AI tools, permissions) | `security-review` |
| Writing tests / verifying a change is done | `testing-workflow` |
| Concurrent code (worker jobs, migrations, replace-writes) | `reliability-concurrency` |
