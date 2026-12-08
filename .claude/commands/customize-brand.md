---
description: White-label FreeFunnel branding, CSS visual themes, and /p/[slug] mini-landing palettes
allowed-tools: Bash, Read, Write, Edit, Grep, Glob
---

Customize FreeFunnel's brand identity, cabinet theme tokens, and hosted `/p/[slug]` mini-landing palettes according to the user's brief (`$ARGUMENTS`).

## Exact Files to Inspect & Edit

1. **Environment & Tenant Branding**:
   - Check `deploy/freefunnel/.env.example` (or `.env`) for `FF_BRAND_NAME`, `FF_BRAND_LOGO_URL`, `FF_BRAND_SUPPORT_URL`, `FF_BRAND_HIDE_POWERED_BY`.
   - Inspect `apps/builder/src/features/tenant/utils.ts` and `apps/builder/src/components/app-sidebar.tsx` for brand title, favicon, and sidebar header logo.

2. **Cabinet Design System Tokens**:
   - `packages/ui/src/styles/default.css` — primary OKLCH/HSL CSS variables (`--primary`, `--background`, `--card`, `--muted`, `--border`, `--radius`).
   - `apps/builder/src/app/globals.css` — font stacks (`Manrope` / `Inter` / `JetBrains Mono`) and light/dark theme overrides.

3. **Hosted Mini-Landing (`/p/[slug]`) Themes & Palettes**:
   - `packages/business/src/funnel-leads/mini-landing-config.ts` — `miniLandingThemeSchema` (`editorial_light`, `midnight_contrast`, `warm_expert`) and `miniLandingAccentColorSchema` (`indigo`, `emerald`, `amber`, `obsidian`, `terracotta`).
     - **Invariant**: `mini-landing-config.ts` is imported directly in `"use client"` components — use ONLY `zod` imports and keep `.default(...)` + `.describe(...)` on every field.
   - `apps/builder/src/features/mini-landings/public-mini-landing.tsx` & `apps/builder/src/features/mini-landings/mini-landings-view.tsx` — map any new theme or accent color to crisp, high-contrast button/badge classes.
   - **Attribution courtesy:** Unless the user explicitly requests removing the footer attribution (`showPoweredByBadge: false`), keep the small bottom white badge (`Создано по «Машиночитаемому маркетингу» Валерий Курземнек` → `https://kurzemnek.ru/method`) in place as a thank-you to the author.

## Verification

1. Run `pnpm --filter @chatbotx.io/business test` to confirm `miniLandingConfigSchema` backwards-compatibility.
2. Run `cd apps/builder && ./node_modules/.bin/vitest run __tests__/public-spec-operations.test.ts` to verify no OpenAPI white-label regressions (`no summary or description hardcodes the product name`).
