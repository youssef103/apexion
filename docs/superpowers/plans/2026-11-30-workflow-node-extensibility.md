# Workflow Node Extensibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make adding a functional workflow action or trigger require one shared metadata definition plus the necessary explicit runtime behavior hook.

**Architecture:** Introduce a typed registry for functional node metadata and derive functional node kinds, catalogs, editor fields/defaults, and AI draft allowlists from it. Preserve deferred GHL catalog entries and generated legacy field specs. Keep action execution in the Functions runtime and trigger event production at its domain source; no dynamic plugin loading.

**Tech Stack:** TypeScript, Zod, React, Next.js 16, Neon Functions.

**Spec:** `docs/superpowers/specs/2026-11-29-provider-boundaries-design.md`

## Global Constraints

- No persisted document migration, API contract change, dependency, or user-facing copy change.
- Existing workflow documents, deferred catalog entries, execution ordering, retries, and idempotency remain unchanged.
- TypeScript strict; no `any`; use exhaustive unions and preserve validation at workflow-document boundaries.
- No new functional workflow action or trigger is added solely as a sample.
- Run shared, web, and Functions tests plus `pnpm typecheck`, `pnpm lint`, and `pnpm i18n:check` before completion.

## Review Focus

- Existing kind IDs remain byte-for-byte stable, so saved and published documents remain valid.
- A functional node appears exactly once in editor catalogs and gets its config fields/defaults from the registry.
- A node with unknown kind, wrong node type, or invalid config remains rejected by the schema/preflight path.
- Deferred catalog items remain visible but never become executable kinds accidentally.
- Action execution remains exhaustive and workspace-scoped; triggers still enqueue through the existing durable workflow-job path.

---

### Task 1: Centralize functional workflow-node metadata

**Files:**

- Create: `packages/shared/src/workflow-node-definitions.ts`
- Modify: `packages/shared/src/schemas/workflows.ts`
- Modify: `packages/shared/src/workflow-fields.ts`
- Test: `packages/shared/src/workflows.test.ts`

**Interfaces:**

- Consumes: Existing kind arrays, catalogs, field schema/default functions, action executor, and trigger enqueue path.
- Produces: `WORKFLOW_NODE_DEFINITIONS` with typed action/trigger metadata and optional `fields` / `defaults`; current schema, catalog, kind arrays and field helpers keep their public exports and derive extension entries from the registry.

- [ ] **Step 1: Add a failing shared test** asserting the registry has definitions for `visitorMessage` and `contactAddTag`, and that their type, label, field specs, defaults, catalogs, and node-kind schema agree.
- [ ] **Step 2: Run** `pnpm --filter @systemcraft/shared test` and verify RED is the missing registry export, not a test setup/import typo.
- [ ] **Step 3: Add the registry** with those two existing nodes; remove their duplicate kind/catalog declarations, and make registry fields/defaults take precedence while leaving the generated GHL field catalog untouched.
- [ ] **Step 4: Run** `pnpm --filter @systemcraft/shared test` and verify GREEN; existing kind values and deferred catalog lengths must remain unchanged.

### Task 2: Make extension actions require an explicit handler

**Files:**

- Modify: `apps/functions/src/workflow-actions.ts`
- Test: `apps/functions/src/workflow-actions.test.ts`

**Interfaces:**

- Consumes: `WorkflowExtensionActionKind`, existing `ActionOutcome`, `WorkflowExecutionContext`, and idempotency key.
- Produces: A typed `Record<WorkflowExtensionActionKind, WorkflowActionHandler>` extension-handler registry; legacy action switch remains the fallback for existing implementations.

- [ ] **Step 1: Add a failing test** proving `contactAddTag` is handled through the extension handler registry and still updates tags/context idempotently.
- [ ] **Step 2: Run** `pnpm --filter @systemcraft/functions test` and verify RED is the missing extension handler registry, not a fixture or import error.
- [ ] **Step 3: Move the existing `contactAddTag` case** into the typed extension handler map and route registered extension actions through it before the legacy switch.
- [ ] **Step 4: Run** `pnpm --filter @systemcraft/functions test` and verify GREEN; verify adding a registry action without an executor is a TypeScript error.

### Task 3: Type trigger dispatch and document node additions

**Files:**

- Create: `docs/workflows/adding-nodes.md`
- Modify: `docs/TECH-STACK.md`
- Modify: `packages/shared/src/schemas/workflows.ts` to export `WorkflowTriggerKind`
- Modify: `apps/web/lib/workflows/dispatch.ts`
- Create: `apps/web/lib/workflows/dispatch.test.ts`
- Modify: `apps/web/package.json` to include the new type-contract test
- Tests: shared, web, and Functions suites

**Interfaces:**

- Consumes: The shipped node definition registry, editor's field-driven configuration panel, Functions action executor, and `dispatchWorkflowTriggers`.
- Produces: A `WorkflowTriggerKind`-typed dispatcher and contributor guide with exact steps for action/trigger registration, idempotency, workspace scope, and event producer wiring.

- [ ] **Step 1: Add a compile-time contract test** showing a known trigger is accepted and a fabricated trigger is rejected by the `dispatchWorkflowTriggers` input type.
- [ ] **Step 2: Run** `pnpm --filter @systemcraft/web typecheck` and verify RED is TS2578 for the unused `@ts-expect-error`, proving the current `string` type accepts invalid trigger names.
- [ ] **Step 3: Type `dispatchWorkflowTriggers` and its producer call sites** with `WorkflowTriggerKind` without changing payload handling or queue semantics.
- [ ] **Step 4: Document the exact files and steps** for adding an action (registry + executor + tests) and a trigger (registry + domain event producer + tests), distinguishing deferred-only entries.
- [ ] **Step 5: Run** `pnpm --filter @systemcraft/shared test`, `pnpm --filter @systemcraft/web test`, `pnpm --filter @systemcraft/functions test`, `pnpm typecheck`, `pnpm lint`, and `pnpm i18n:check`.
- [ ] **Step 6: Confirm** no user-facing copy, stored document shape, API contract, or migration changed.
