# ChatbotX Repository Instructions

These instructions apply repository-wide. Read the relevant detailed rule in `.agents/rules/` and skill in `.agents/skills/` before making specialized changes.

## Project context

- ChatbotX is a pnpm workspace + Turborepo monorepo.
- The builder is Next.js 16 with React 19; persistence uses Drizzle ORM and PostgreSQL; workers use BullMQ and Redis.
- Application and integration code must follow the service/repository boundaries described in `.agents/rules/data-access.md`.

## Required workflow

- Inspect nearby code and an existing analogous feature before changing architecture or behavior.
- Use `pnpm lint` after changes. Use `pnpm fix` for formatting fixes.
- Run the relevant workspace `check-types` and tests before reporting completion.
- Do not commit secrets, and stage specific files only.

## Critical project invariants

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

## Rule index

- Data access: `.agents/rules/data-access.md`
- Git and pull requests: `.agents/rules/git.md`
- Static imports: `.agents/rules/no-dynamic-import.md`
- Feature, API, database, integration, worker, and testing workflows: `.agents/skills/`

## Common commands

```bash
pnpm lint
pnpm --filter builder check-types
pnpm --filter @chatbotx.io/database check-types
pnpm --filter worker test
pnpm build
```
