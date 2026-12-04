# Remaining GHL Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Finish the app-owned parity items from the dashboard and Sites audit while wiring truthful provider-backed dashboard metrics where existing connector infrastructure supports them.

**Architecture:** Keep dashboard data behind owner-scoped oRPC procedures and workspace-scoped database reads. Reuse the existing Sites document union and editor shell for store/webinar/QR-specific editing instead of adding parallel routes. Use the existing reports pipeline for a persisted dashboard report artifact; never render fabricated external metrics.

**Tech Stack:** Next.js 16, TypeScript strict, Tailwind/shadcn, oRPC v2 beta, TanStack Query, Prisma 8, Zod, existing marketing connector adapters, existing Sites schemas, existing report builder.

**Spec:** `docs/audit-2026-12-03/dashboard.md`, `docs/audit-2026-12-03/sites.md`

## Global Constraints

- Every read and write goes through contract-first oRPC; no server actions.
- Every workspace data access requires `workspaceId` from procedure context.
- External cards show empty/connect/error states until a real provider credential exists; no sample metrics.
- Add user-facing copy to both English and Arabic catalogs and run `pnpm i18n:check`.
- Before completion run `pnpm typecheck`, `pnpm lint`, and browser verification with the test account.

## Review Focus

- Missing external credentials: dashboard remains truthful and usable without provider data.
- Provider API failures or expired tokens: cards surface a safe connect/error state without leaking secrets.
- Store/webinar/QR documents: edits remain schema-valid, save/publish through the existing Sites procedures, and survive reload.
- Dashboard report links: report state is frozen to the selected date range/layout and cannot read another workspace.
- English/Arabic catalogs: every new label exists in both locales.

---

### Task 1: Add block-label coverage

**Files:**
- Create or modify a focused test adjacent to the existing Sites schema/component tests.
- Modify `apps/web/components/sites/page-builder.tsx` only if the block catalog needs to be exported or centralized.

**Interfaces:**
- Produces a test that enumerates the schema block types and verifies the English and Arabic `builder.block` catalogs contain every label.

- [ ] Add the parity test.
- [ ] Run the focused test and `pnpm i18n:check`.

### Task 2: Finish store and webinar editors

**Files:**
- Modify `apps/web/components/sites/sites-object-screen.tsx`.
- Create focused editor components under `apps/web/components/sites/` if the existing screen becomes unwieldy.
- Modify `apps/web/i18n/messages/en/sites.json` and `apps/web/i18n/messages/ar/sites.json`.
- Add or extend tests for schema-valid save payloads.

**Interfaces:**
- Consumes `storeDocumentSchema`, `webinarDocumentSchema`, `defaultDocument`, and existing `client.sites.update/publish` mutations.
- Produces editable product, payment/shipping, webinar mode/schedule, registration form, live link and on-demand settings using the existing document union.

- [ ] Add store setup/product/payment/shipping controls with schema-safe updates.
- [ ] Add webinar live/on-demand, schedule, recurrence, registration form and link controls.
- [ ] Verify save, reload, and publish behavior in both locales.

### Task 3: Complete QR parity checks and polish

**Files:**
- Modify `apps/web/components/sites/qr-wizard.tsx` and related QR components only where an audit gap is confirmed.
- Add tests around payload validation, usage limits and generated output.

**Interfaces:**
- Reuses `qrCodeDocumentSchema`, `QR_CODE_TYPES`, `QrCodeImage`, and existing QR create/update procedures.

- [ ] Exercise all supported QR types and design controls.
- [ ] Add regression coverage for empty/oversized payloads and usage limits.
- [ ] Verify saved QR codes render correctly after reload.

### Task 4: Add a frozen dashboard report artifact

**Files:**
- Modify `apps/web/components/dashboard/dashboard-screen.tsx`.
- Modify `apps/web/lib/orpc/handlers/dashboard.ts` and the shared dashboard contract/schema.
- Reuse or extend `apps/web/app/dashboard/report/` and the existing reports rendering/download path.
- Add both locale catalog entries and handler/schema tests.

**Interfaces:**
- Produces an owner-scoped dashboard report route that receives a frozen `asOf`, date range, widget visibility/order/width, and note.
- Does not mutate the live dashboard layout when viewed or printed.

- [ ] Define the frozen report payload and validate it at the contract boundary.
- [ ] Render the frozen report as a stable HTML/PDF-download artifact, with print fallback.
- [ ] Verify the copied report link preserves the selected snapshot and respects workspace auth.

### Task 5: Wire existing real connector metrics into dashboard cards

**Files:**
- Add a dashboard metrics contract and owner handler.
- Reuse `apps/web/lib/marketing/connectors/ads/*`, email connector statistics, credential resolution and existing channel/settings connection flows.
- Modify `apps/web/components/dashboard/dashboard-screen.tsx` and translations.
- Add adapter/handler tests with mocked provider responses and no-credential cases.

**Interfaces:**
- Produces `dashboard.connectedData` results with `connected`, `provider`, safe metrics, and an optional user-facing error state.
- Uses existing connector adapters for Google/Meta/LinkedIn ads and email; Google Analytics/GBP remain explicitly unavailable until their OAuth/API adapters exist.

- [ ] Implement no-credential and expired-credential behavior first.
- [ ] Fetch and normalize existing ad/email connector insights for the selected range.
- [ ] Render live values only for connected providers and keep connect states otherwise.
- [ ] Document remaining Google Analytics/GBP provider setup as blocked rather than claiming parity.

### Task 6: Verify and update audit status

**Files:**
- Modify the dashboard/sites Markdown and HTML audit reports plus matrix/defect summaries.

- [ ] Run `pnpm i18n:check`, `pnpm typecheck`, `pnpm lint`, and focused tests.
- [ ] Verify the flows with Playwright using the supplied test account.
- [ ] Update statuses to match observed behavior and list only genuinely remaining gaps.
