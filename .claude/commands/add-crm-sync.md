---
description: Connect amoCRM v4 or Bitrix24 lead/deal sync via FlowSpec httpRequest or server-side funnel-leads hook
allowed-tools: Bash, Read, Write, Edit, Grep, Glob
---

Integrate **amoCRM v4** or **Битрикс24** lead synchronization for `$ARGUMENTS` using the patterns in `docs/freefunnel/customizing-with-ai.md` (Section 3).

## Choose the Right Integration Layer

1. **No-Rebuild Flow-Level Sync (Recommended for per-funnel CRM routing)**:
   - Use the native `httpRequest` step inside `FlowSpec` (`POST /api/v1/flows` or `flows_create` / `flows_update_draft`):
     - **Bitrix24**: `POST https://<portal>.bitrix24.ru/rest/<userId>/<webhookKey>/crm.lead.add.json` with `fields: { TITLE, NAME, PHONE: [{ VALUE: "{{phone}}", VALUE_TYPE: "WORK" }], UTM_SOURCE, UTM_CAMPAIGN }`.
     - **amoCRM v4**: `POST https://<subdomain>.amocrm.ru/api/v4/leads/complex` with `Authorization: Bearer <LONG_LIVED_TOKEN>` and embedded contact phone/custom fields.
   - Always include an `onError` branch (`addNote` or `addTags: ["Ошибка CRM"]`) so transient CRM downtime never drops the subscriber's conversation.

2. **Server-Side Automatic Hook (For syncing every `/p/[slug]` & `embed.js` submission)**:
   - Create a dedicated client module in `packages/business/src/funnel-leads/` using Web Crypto / `fetch` with `AbortSignal.timeout(15_000)` and sanitized upstream error messages (never log raw OAuth tokens or full upstream HTML).
   - Wire it inside `FunnelLeadService.syncSubmissionSideEffects` (`packages/business/src/funnel-leads/service.ts`), which already runs asynchronously (`void this.syncSubmissionSideEffects(...)`) on both `site_lead` and `bot_claimed` stages without blocking public redirects.

## Verification

- Run `pnpm --filter @chatbotx.io/flow-config test` and `pnpm --filter @chatbotx.io/business test`.
