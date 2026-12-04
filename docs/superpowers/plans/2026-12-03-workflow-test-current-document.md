# Test Workflow on Current Document Implementation Plan

> **For agentic workers:** Follow the repo's TDD workflow task by task. No commits or deployment.

**Goal:** Make Test workflow simulate the current unsaved builder document while guaranteeing that test runs have no real workflow side effects.

**Architecture:** Extend the owner-scoped test request to carry the already validated workflow document from the editor. The handler still verifies the workflow belongs to the current workspace, but simulates the submitted document rather than loading the saved version. Simulation remains pure and does not enqueue jobs or invoke action executors.

**Tech Stack:** TypeScript, Zod, oRPC v2 beta, TanStack Query, shared workflow executor, Next.js 16.

**Spec:** `docs/superpowers/specs/2026-12-03-workflow-review-trash-test.md` (Requirements: Test workflow)

## Global Constraints

- No server actions; use contract-first oRPC.
- Validate the document at the API boundary with the shared Zod schema.
- Keep workspace identity only in owner-procedure context.
- Test mode must not save the graph, execute actions, mutate CRM data, or enqueue workflow jobs.
- TypeScript strict; no `any`; no new dependencies or services.

## Review Focus

- Unsaved edits are used even if a stale database version exists; test the submitted graph differs from saved graph.
- Malformed or over-limit documents are rejected at the boundary; schema-valid but incomplete drafts remain safe to simulate.
- Cross-workspace workflow IDs are denied before simulation; test ownership lookup.
- Pending-review and trashed workflows do not gain any side-effect path through testing; test test-only remains a simulation.
- Empty graph returns the existing instructional message; test no-trigger/no-step result.

---

### Task 1: Make the test contract accept a current document

**Files:**

- Modify: `packages/shared/src/schemas/workflows.ts` — require the current `WorkflowDocument` on `testWorkflowSchema`.
- Modify: `packages/shared/src/workflows.test.ts` — assert the test input validates a bounded document and rejects malformed documents.

- [ ] **Step 1: Add failing schema tests** for a test input carrying a complete document and malformed document rejection.
- [ ] **Step 2: Run** `node --test src/workflows.test.ts` from `packages/shared`; expect the new input contract to fail before it is added.
- [ ] **Step 3: Add the document to the strict test request schema.**
- [ ] **Step 4: Re-run the workflow schema suite; expect pass.**

### Task 2: Simulate the submitted unsaved document

**Files:**

- Modify: `apps/web/lib/orpc/handlers/workflows.ts` — use owner-scoped workflow lookup for authorization, then simulate `input.document`.
- Modify: `apps/web/components/workflows/builder-tabs.tsx` — submit current document with the test contact.
- Modify: `apps/web/components/workflows/workflow-builder.tsx` — pass current document to the test panel.
- Test: handler/test route regression test proving the submitted document, not saved document, determines simulated steps; test no action/job writes.

**Interface:**

- `TestWorkflowDialog` receives `document: WorkflowDocument` and includes it in `client.workflows.test({ id, document, contact })`.

- [ ] **Step 1: Add failing handler test** where saved and submitted docs differ and assert the submitted nodes are returned; assert no workflow action, CRM, or job write occurs.
- [ ] **Step 2: Run the focused web/handler test; expect it to simulate the saved document or reject the missing document.**
- [ ] **Step 3: Wire the current editor document through the strict contract and pure simulator.**
- [ ] **Step 4: Re-run focused tests and the web test suite; expect pass.**

### Task 3: Verify browser behavior

- [ ] In Playwright, edit the canvas without saving, run Test workflow, and verify the result contains the edited step.
- [ ] Verify the saved document is unchanged, no executions/jobs are created, and an empty graph still shows the instructional message.
- [ ] Run repo `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm i18n:check`; report unrelated failures by name.
