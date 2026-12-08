---
trigger: always_on
description: ChatbotX load-bearing invariants and conventions mirrored from AGENTS.md.
---

# ChatbotX — Project Invariants & Conventions

> The shared invariant block below is generated from `AGENTS.md`. Do not edit the generated section directly.

## Stack

pnpm workspaces + Turborepo · TypeScript 5 · React 19 · Next.js 16 (builder) · Drizzle ORM + PostgreSQL (pgvector) · Redis + BullMQ · Ultracite (Biome) lint. **Drizzle only — never Prisma.**

## Non-obvious invariants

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

## Workflow

- After any change: `pnpm lint` + `pnpm --filter <app> check-types`. Use `pnpm fix`, never hand-format.
- Read the matching skill in `.agents/skills/` before new feature/API/table/worker/integration work.
- Git: stage specific files only (never `git add -A`); never commit `.env`/secrets; PR base is `main`.
