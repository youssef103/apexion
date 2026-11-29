# Workflow builder quality and performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make workflow runs cheaper to inspect and easier to trust, without changing workflow execution semantics.

**Architecture:** Keep logs as the source of truth. Move pagination into the DB, add a bounded owner-scoped run-status response for canvas polling, and load detailed history only when requested. Extend new log records with optional runtime metadata, then improve publish diagnostics and editor status affordances using the current components and contracts.

**Tech Stack:** TypeScript strict, oRPC v2 beta, Zod, Prisma 8 RC contract DB, TanStack Query, React Flow 13, Node test runner, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-workflow-quality.md`

## Global Constraints

- No server actions. Every read and write goes through contract-first oRPC procedures.
- Every workspace data-access function takes `workspaceId`; workspace identity comes only from procedure context.
- Save to Postgres first; PartyServer delivers events and is never the store.
- TypeScript strict. No `any`. Validate at boundaries with shared Zod schemas.
- No new dependencies, commits, or deploys unless separately requested.
- Every changed user-facing copy key/value goes into both English and Arabic catalogs; run `pnpm i18n:check`.
- Use sentence case and the terms in `CONTEXT.md`.

## Review Focus

- A run growing while paginated must not cause duplicate or missing visible rows; test deterministic order and correct total under the chosen paging strategy in Task 1.
- An old log row without new metadata must still parse and render; test in Task 2.
- A workspace must never receive another workspace's status or log data; test owner/workspace scoping in Task 1 and Task 2.
- A status poll must not erase prior successful step states or stale failures incorrectly; test current-run and retry semantics in Task 2.
- Only confirmed blockers may prevent publish; disconnected or incomplete-but-optional steps remain warnings; test both outcomes in Task 4.

---

### Task 1: Database-backed workflow log pagination

**Files:**

- Modify: `packages/db/src/workflows.ts:listLogs`
- Modify: `apps/web/lib/orpc/handlers/workflows.ts:overview` and `packages/db/src/workflows.ts` for workspace-scoped aggregate log counts so overview totals do not depend on a 10,000-row page.
- Test: `packages/db/src/workflows.test.ts`
- Inspect and modify only if justified by the query plan: `packages/db/migrations/app/*` and the workflow-log model/schema source.

**Interfaces:**

- Preserve `listLogs(workspaceId, workflowId, page, pageSize, runId?)` and its `{ items, total }` result.
- Add `countWorkflowLogs(workspaceId, workflowIds)` returning `{ total, failed }` for overview without materializing all log rows.
- Keep the existing contract's page/pageSize input and output shape.

- [ ] **Step 1: Add failing DB tests** for page bounds, stable newest-first ordering including equal timestamps, filtered totals, workspace/workflow/run isolation, and overview counts above the old 10,000-row cap.
- [ ] **Step 2: Run `pnpm --filter @systemcraft/db test`** and confirm the new paging assertions fail against the current in-memory slicing behavior.
- [ ] **Step 3: Implement DB-side count and `LIMIT/OFFSET`** while retaining deterministic `createdAt DESC, id DESC` order and workspace filters.
- [ ] **Step 4: Check the generated query plan / existing indexes** for both run-filtered and workflow-wide reads; add a scoped composite index only if the plan shows it is needed.
- [ ] **Step 5: Run DB tests and typecheck**; verify only requested rows are materialized.

### Task 2: Execution metadata and actionable run timeline

**Files:**

- Modify: `packages/db/src/prisma/contract.prisma` and `packages/db/migrations/app/*`
- Modify: `packages/shared/src/schemas/workflows.ts`
- Modify: `packages/db/src/workflows.ts`
- Modify: `apps/functions/src/workflows.ts`
- Modify: `apps/web/components/workflows/run-log-panel.tsx` and related log presentation
- Modify: `apps/web/i18n/messages/en/workflows.json`, `apps/web/i18n/messages/ar/workflows.json`
- Test: `apps/functions/src/workflows.test.ts`, `packages/shared/src/workflows.test.ts`, and relevant DB/web tests

**Interfaces:**

- Add nullable/optional `durationMs` and `attempt` fields to execution log records and the shared schema; legacy rows parse with null/absent values.
- New executor logs record elapsed action execution time and the claimed job attempt count.

- [ ] **Step 1: Write failing tests** for populated metadata and backward-compatible parsing of legacy records.
- [ ] **Step 2: Run focused tests** and confirm failure.
- [ ] **Step 3: Add the migration and propagate fields** through DB inserts, reads, RPC output, and shared schemas.
- [ ] **Step 4: Measure action duration in the executor** without changing timeout, retry, or idempotency semantics.
- [ ] **Step 5: Present duration, attempt, outcome, and error details** in the run timeline; add both locales for new copy.
- [ ] **Step 6: Run functions/shared/DB/web tests and `pnpm i18n:check`**; test pre-migration log rows.

### Task 3: Bounded live run status and on-demand history

**Files:**

- Modify: `packages/shared/src/schemas/workflows.ts`
- Modify: `packages/shared/src/contracts/workflows.ts`
- Modify: `packages/db/src/workflows.ts`
- Modify: `apps/web/lib/orpc/handlers/workflows.ts`
- Modify: `apps/web/components/workflows/use-workflow-step-status.ts`
- Modify: `apps/web/components/workflows/workflow-run-status.ts`
- Modify: `apps/web/components/workflows/run-log-panel.tsx`
- Test: `packages/shared/src/workflows.test.ts`, `packages/db/src/workflows.test.ts`, `apps/web/components/workflows/workflow-run-status.test.ts`

**Interfaces:**

- Add an owner-scoped `workflows.runStatus` query taking `{ workflowId }`.
- Return the newest active enrollment's run id when one exists, otherwise the newest run; include whether an enrollment is active, at most 100 recent events, and one latest status per step (at most the shared 300-node limit).
- `workflows.logs` remains the paginated detail-history API.
- Add the optional `durationMs` and `attempt` fields from Task 2 to `RunLogEntry`; old API rows remain valid.

- [ ] **Step 1: Add failing schema/DB/UI tests** for bounded response shape, status from latest run only, active enrollment detection beyond the first enrollment page, and failure/retry preservation.
- [ ] **Step 2: Run the focused package tests** and confirm expected failures.
- [ ] **Step 3: Implement the owner contract, handler, and workspace-scoped DB query** for the bounded run-status response.
- [ ] **Step 4: Switch the three-second active poll to the bounded response**; do not fetch every history page during polling.
- [ ] **Step 5: Load the paginated run history only when the execution-log panel opens**, retaining failure-stack behavior and never fetching the history pages in the polling query.
- [ ] **Step 6: Run shared, DB, and web workflow tests**; use Playwright with a long run and verify bounded polling requests and complete on-demand history.

### Task 4: Publish preflight and clearer save state

**Files:**

- Modify: `packages/shared/src/schemas/workflows.ts` or a focused workflow validation module
- Modify: `packages/shared/src/schemas/workflows.ts` and `packages/shared/src/contracts/workflows.ts` if the issue result needs a contract update
- Modify: `apps/web/lib/orpc/handlers/workflows.ts`
- Modify: `apps/web/components/workflows/workflow-builder.tsx` and the relevant builder panel
- Modify: both workflow locale catalogs
- Test: shared workflow validation tests and web workflow tests

**Interfaces:**

- Extend publish diagnostics to report node-scoped graph and action-configuration issues using existing field schemas; preserve the current `WORKFLOW_GRAPH_INVALID` behavior or evolve its typed issue data compatibly.
- Keep drafts editable; block publish only for issues that would make the published graph unexecutable.

- [ ] **Step 1: Audit runtime requirements for each action**; add required metadata only where the worker demonstrably requires a value, then add failing tests for those cases, malformed graphs, warning-only disconnected nodes, and valid drafts.
- [ ] **Step 2: Run shared tests** and confirm failure.
- [ ] **Step 3: Implement reusable structured diagnostics**: blockers for proven execution failures and warnings for unreachable/optional cases; keep the server-side publish guard.
- [ ] **Step 4: Show the issue count and node-specific corrective links** before publish; verify edit access opens the relevant properties panel.
- [ ] **Step 5: Make saving/saved/failed and unsaved-navigation protection explicit** without replacing existing autosave or version-conflict handling.
- [ ] **Step 6: Add English and Arabic copy; run `pnpm i18n:check`, shared tests, and web tests.**

### Task 5: Canvas render profiling and targeted optimization

**Files:**

- Modify only as justified: `apps/web/components/workflows/workflow-canvas.tsx`, `apps/web/components/workflows/workflow-builder.tsx`, `apps/web/components/workflows/workflow-run-status.ts`
- Test: `apps/web/components/workflows/workflow-run-status.test.ts` or a focused canvas test if existing setup supports it

**Interfaces:**

- No user-visible API changes. Preserve React Flow node/edge behavior, selection, drag, retry, active animation, and successful-step checkmarks.

- [ ] **Step 1: Capture a local baseline** for 100- and 300-node graphs during idle editing and live status updates using React Profiler / browser trace.
- [ ] **Step 2: Add a focused regression assertion** for node data stability or unchanged-node updates, based on the measured bottleneck.
- [ ] **Step 3: Implement only the smallest evidenced optimization**; do not add virtualization or change canvas interaction semantics without evidence.
- [ ] **Step 4: Re-profile the same scenarios** and record before/after render work and local polling request sizes.
- [ ] **Step 5: Run web tests, typecheck, lint, changed-file Prettier, i18n parity, and the applicable Playwright flow.**

## Final verification

- Run `pnpm --filter @systemcraft/shared test`, `pnpm --filter @systemcraft/db test`, `pnpm --filter @systemcraft/functions test`, and `pnpm --filter @systemcraft/web test`.
- Run `pnpm typecheck`, `pnpm lint`, `pnpm i18n:check`, and Prettier check on changed files.
- Use Playwright to verify long-history loading, live active-step status, successful + failed step visuals, retry, edit-step access, publish preflight, and save/unsaved states.
- Compare request count/payload size and canvas render profiles against Task 5's baseline; report results without extrapolating to production traffic.
- No commit, deployment, or destructive changes.
