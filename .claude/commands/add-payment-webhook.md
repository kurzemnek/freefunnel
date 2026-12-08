---
description: Add a verified Russian payment webhook (YooKassa, Prodamus, Robokassa, or Tribute) with tag, Metrika offline conversion, and fulfillment flow trigger
allowed-tools: Bash, Read, Write, Edit, Grep, Glob
---

Implement a production-hardened payment webhook handler in FreeFunnel for the provider specified in `$ARGUMENTS` (`yookassa`, `prodamus`, `robokassa`, or `tribute`).

## Architecture & Security Requirements

Read `docs/freefunnel/customizing-with-ai.md` (Section 2) first, then implement `apps/builder/src/app/api/webhooks/payments/[provider]/route.ts` (`export const runtime = "nodejs"`):

1. **Cryptographic Signature / Authenticity Verification (Fail Closed `401`)**:
   - **YooKassa**: Verify payment state by calling `GET https://api.yookassa.ru/v3/payments/{paymentId}` with `shopId:secretKey` Basic auth and checking `status === "succeeded"` + matching amount/currency.
   - **Prodamus**: Sort payload keys recursively, cast leaf values to strings, JSON-stringify escaping `/` as `\/`, compute `HMAC-SHA256` with `PRODAMUS_SECRET`, and compare against header `Sign` via `crypto.timingSafeEqual`.
   - **Robokassa**: Verify ResultURL signature (`OutSum:InvId:Pass2:Shp_contactId=...`) via `timingSafeEqual`, process once, and return plain text `OK${InvId}`.
   - **Tribute**: Verify `trbt-signature` header via `HMAC-SHA256(rawBody, TRIBUTE_WEBHOOK_SECRET)` with `timingSafeEqual`.

2. **Workspace Isolation & Idempotency**:
   - Resolve `contactId` + `workspaceId` from signed metadata (`Shp_*` / `metadata` / Telegram `sourceId` in `contactInboxModel`) and enforce `eq(contactModel.workspaceId, workspaceId)`.
   - Deduplicate repeated provider retries by payment/invoice ID before mutating tags or sending messages.

3. **Post-Payment Fulfillment Pipeline**:
   - Add buyer tag via `contactService.addTagsByName`.
   - Look up latest `funnelLeadSubmissionModel` for `(workspaceId, contactId)` and upload offline purchase conversion (`ff_order_paid`) via `uploadMetrikaOfflineConversion` if `yclid` or `metrikaClientId` is present.
   - Enqueue `IntegrationJobAction.sendFlow` on `integrationQueue` (`@chatbotx.io/worker-config`) to deliver paid access immediately in Telegram / MAX.

## Verification

Write unit tests mocking signature verification (valid signature, tampered body, replay duplicate) and run Vitest to confirm 100% pass.
