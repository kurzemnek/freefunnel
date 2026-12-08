---
description: Add a custom Flow step end-to-end across flow-config schema, BullMQ worker, Builder UI, and FlowSpec AI compiler
allowed-tools: Bash, Read, Write, Edit, Grep, Glob
---

Add a new native Flow step (`$ARGUMENTS`) end-to-end across schema, runtime worker, visual builder, and the `FlowSpec` AI compiler following `docs/freefunnel/customizing-with-ai.md` (Section 4).

## End-to-End Implementation Checklist

1. **`packages/flow-config` — Step Schema & Defaults**:
   - Add the step type identifier to `stepTypes` in `packages/flow-config/src/steps/step-action.ts`.
   - Create `packages/flow-config/src/steps/<step-name>.ts` defining `<stepName>StepSchema` and `<stepName>StepDefaultFn()` (include `states: z.tuple([...])` if branching on `success` / `skip` / `error`).
   - Register `<stepName>StepSchema` in `actionSteps` (`packages/flow-config/src/shared.ts`) or `sendMessageNodeSchema` (`packages/flow-config/src/nodes/send-message.ts`), and export from `packages/flow-config/src/index.ts`.

2. **`packages/flow-config/src/authoring` — `FlowSpec` DSL & Compiler**:
   - Add the step variant to `FlowStepSpec` and `flowStepSpecOptions` in `packages/flow-config/src/authoring/spec-schema.ts` — **every property MUST have `.describe(...)`**.
   - Add the compiler builder in `packages/flow-config/src/authoring/compile.ts` (`childChains`, `ENDS_STEP_LIST`, `compileStep`).
   - Update `packages/flow-config/__tests__/authoring/spec-schema.test.ts` (`flowSpecStepTypes`) and add a publishability test (`expectPublishable`) in `packages/flow-config/__tests__/authoring/compile.test.ts`.

3. **`apps/worker` — Runtime Execution**:
   - Implement `apps/worker/src/integration/handlers/<step-name>.ts` with `workspaceId` scoping, timeouts, and sanitized error handling.
   - Register in `apps/worker/src/integration/handlers/step.ts` and `apps/worker/src/integration/handlers/flow-utils.ts`.

4. **`apps/builder` — Visual Editor & i18n**:
   - Add node/step inspector UI in `apps/builder/src/features/flows/` and add translation keys across locales (`pnpm --filter builder i18n:check`).

## Verification

Run:
- `pnpm --filter @chatbotx.io/flow-config test`
- `cd apps/builder && ./node_modules/.bin/vitest run __tests__/public-spec-mcp.test.ts __tests__/public-spec-operations.test.ts`
