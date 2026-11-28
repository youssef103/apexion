# Google Calendar Appointment Booking Implementation Plan

> **For agentic workers:** Use the agreed feature-orchestrator execution handoff. The Lead plans and integrates; use the selected Implementer, Researcher, and Reviewer settings exactly where the harness permits. Tasks use checkbox syntax for tracking.

**Goal:** Let visitors book, reschedule, and cancel appointments through the widget using owner-configured appointment types and Google Calendar, with an owner dashboard for setup and management.

**Architecture:** Add workspace-scoped booking data and contract-first owner/visitor APIs, using existing Prisma, oRPC, auth, and encryption patterns. Keep Google OAuth and Calendar calls server-side; place booking selection in the existing widget and appointment management in a new dashboard section. Use focused shared-domain tests and mocked Calendar API calls.

**Tech Stack:** Next.js 16, TypeScript, oRPC v2, Zod, Prisma 8, Postgres, TanStack Query, existing shadcn/ui, Node built-ins, Google Calendar REST APIs.

**Spec:** Approved requirements are in the feature-orchestrator handoff in this session; update `docs/PRD.md`, `docs/TECH-STACK.md`, and `CONTEXT.md` to record the shipped product vocabulary and behavior.

## Global Constraints

- No server actions; all application reads and writes use shared oRPC contracts and web handlers.
- Every workspace data-access operation takes trusted `workspaceId`; never accept it as an authorization input.
- The visitor remains anonymous; booking name/email belong to a booking, not a persistent customer/contact profile.
- Do not change existing conversation state or agent behavior except to expose booking when the visitor asks to schedule.
- Google Calendar only; no new external email service or dependency without user approval.
- Google OAuth credentials stay server-side and encrypted using the existing `AGENT_CONFIG_SECRET` mechanism.
- Respect `docs/DESIGN.md`, `CONTEXT.md`, and the Next.js 16 bundled documentation.
- Never access real calendar accounts, perform live calendar writes, migrate a database, deploy, push, or open a PR without explicit authorization.

## Review Focus

- Concurrent app bookings for overlapping durations must not both reserve the same time; test overlap and retry behavior in the booking-domain/service boundary.
- A free/busy error or revoked credential must never be interpreted as free availability; test the Google Calendar client with a rejected/failing response.
- Cross-workspace IDs or a booking token for another booking must not expose or mutate records; test API validation/ownership and self-service authorization.
- Timezone/DST boundaries, minimum notice, and booking horizon must not offer invalid slots; test the pure availability calculation.
- Google Meet conference creation may remain pending or fail after event creation; test that partial state is reported honestly and can be recovered without duplicate events.

---

### Task 1: Booking domain, contracts, and persistence

**Files:**

- Modify: `packages/shared/src/schemas/` and its focused Node test files for appointment types, weekly schedule, visitor input, and slot rules.
- Modify: `packages/shared/src/contracts/` and exports for owner/visitor appointment procedures.
- Modify: `packages/db/src/prisma/contract.prisma`, `packages/db/src/index.ts`, and focused workspace-scoped DB modules.
- Add: Prisma 8 app migration and matching generated snapshots using the repository migration workflow.
- Modify: `apps/web/lib/orpc/router.ts` when handler interfaces are established.

**Interfaces:**

- Produce shared Zod schemas for appointment type, shared weekly schedule/timezone and booking window/notice settings, appointment records/status, and visitor booking inputs.
- Produce workspace-scoped persistence for appointment types, schedule/settings, Google Calendar connection, and appointments. Preserve existing appointment/type snapshots when a type is changed or removed.
- Define contract-first owner and visitor operations with workspace identity from procedure context only.

- [ ] Add shared schema and availability-rule tests first; verify they fail for the missing behavior.
- [ ] Add schema/database structures and focused DB operations following current Prisma 8 migration and query patterns.
- [ ] Add oRPC contracts and output projections that never expose OAuth credentials or self-service bearer tokens to owner list APIs.
- [ ] Run `pnpm --filter @systemcraft/shared test`, DB contract/type checks, and shared lint.

### Task 2: Google Calendar OAuth and API client

**Files:**

- Add: `apps/web/lib/google-calendar/` for OAuth, token refresh, Calendar REST calls, and tests.
- Add: `apps/web/app/auth/google-calendar/start/route.ts` and callback route.
- Modify: `apps/web/lib/routes.ts`, env documentation/example files, and the owner API handler module.

**Interfaces:**

- OAuth uses server-side authorization-code flow, random state sealed in an HttpOnly cookie using the existing secret encryption helper, owner/workspace binding, and minimal verified scopes.
- Persist encrypted refresh/access token data in the Calendar connection; preserve an existing refresh token if Google omits a new one on reconnect.
- Calendar client supports free/busy, event create/update/delete, and conference data, behind injectable fetch for tests.

- [ ] Write focused OAuth validation and mocked HTTP tests before implementation.
- [ ] Verify scopes and request parameters against current Google primary docs, including `sendUpdates=all`, `conferenceDataVersion=1`, and unique conference request IDs.
- [ ] Implement callback state/session checks, encrypted token storage, refresh handling, connection status, and disconnect/revocation behavior.
- [ ] Confirm any missing required deployment credentials are documented without exposing secret values.
- [ ] Run focused tests and web typecheck/lint.

### Task 3: Availability and booking lifecycle

**Files:**

- Add: focused shared availability module and tests.
- Add: web booking service and visitor oRPC handlers.
- Modify: router and DB operations as needed.

**Interfaces:**

- Compute slots from the shared weekly schedule, schedule timezone, type duration, 30-day horizon, 24-hour minimum notice, Calendar free/busy, and existing non-cancelled app bookings. Register `bookingContract` and implement visitor `listTypes`, `getAvailability`, `book`, and secure self-service handlers.
- Booking creation must reserve atomically against overlapping bookings before remote event creation, with a recoverable pending state and idempotent event identifiers. Never report success if Calendar event creation failed.
- Generate an unguessable, scoped self-service token; persist only its hash and associate it with one appointment. Use the Google guest invitation and event description plus confirmation UI for delivery; do not add a mail provider.
- Recheck free/busy immediately before calendar mutation; return refreshed availability on conflicts. Treat a free/busy error as unavailable.
- Create Google Meet conference with a unique request ID. Handle pending/failure state without losing or duplicating the reservation/event.

- [ ] Write failing tests for slot boundaries, overlapping reservations, notice/window limits, API errors, duplicate requests, and self-service token authorization.
- [ ] Implement pure availability logic and booking lifecycle with transaction/idempotency patterns grounded in current DB capabilities.
- [ ] Implement reschedule/cancel against both the database and Calendar; invalidate/rotate action tokens as needed and preserve historical appointment type details.
- [ ] Run focused tests, DB checks, web typecheck/lint.

### Task 4: Owner booking settings and dashboard

**Files:**

- Add: dashboard appointments route/page and focused components.
- Modify: `apps/web/components/dashboard/nav-main.tsx`, `apps/web/lib/routes.ts`, server prefetch pattern, and dashboard API handlers.

**Interfaces:**

- Owner can connect/disconnect Calendar, configure shared weekly hours/timezone and editable booking window/notice, and create/edit/archive multiple appointment types with individual title/duration.
- Dashboard appointments list shows upcoming/past appointments, current status, type/time, visitor-provided name/email, and conversation context; owner can manage bookings.
- Implement the owner-side `appointmentsContract` operations for settings, type management, appointment listing/details, and cancellation here; register them in the master contract/router. Task 3 owns visitor booking/self-service procedures only.
- UI uses existing settings-section, table/list, forms, and status patterns; all labels use sentence case.

- [ ] Add owner handler tests where the repository supports them; otherwise cover schemas and persistence contracts in available tests.
- [ ] Implement settings and list UI with loading, empty, disconnected, permission-denied, and recoverable-error states.
- [ ] Browser-verify dashboard screens and interactions during implementation.

### Task 5: Visitor widget and appointment-intent entry

**Files:**

- Modify: widget app/components/client and shared widget contracts as needed.
- Modify: agent classifier schema/flow only if needed to distinguish an explicit appointment request; preserve existing agent classifications and non-booking behavior.
- Add: focused tests for any pure appointment-intent mapping and shared schemas.

**Interfaces:**

- When a visitor asks to book/schedule, present the appointment types and booking flow; do not show a persistent proactive booking CTA or trigger booking for unrelated support questions.
- Visitor selects type and time, provides name/email, and confirms; show final status and secure reschedule/cancel links.
- The visitor token and any conversation association are verified server-side. Booking success is based on persisted booking and Calendar result, never model-generated text.
- Widget remains fully responsive and accessible, with timezones clearly communicated.

- [ ] Add failing tests for shared request/response schemas and any intent-routing helper before production changes.
- [ ] Implement widget flow and explicit appointment intent handling without altering other conversation or handoff behavior.
- [ ] Browser-verify narrow/mobile, loading, no availability, error, confirmation, reschedule, and cancellation states.

### Task 6: Product documentation and integrated verification

**Files:**

- Modify: `docs/PRD.md`, `docs/TECH-STACK.md`, `CONTEXT.md`, and env setup documentation.
- Update: shared package test script for new tests, only if required.

- [ ] Document new appointment vocabulary, OAuth setup, Google invitation behavior, lifecycle, defaults, exclusions, and manual acceptance scenarios.
- [ ] Run `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm --filter @systemcraft/shared test`, and all other relevant current package tests.
- [ ] Use browser evidence for owner setup and visitor booking; do not connect a real calendar or perform real Google writes.
- [ ] Independently review the integrated diff with distinct risk lenses; confirm every finding before remediation, run at most two cycles, and retain evidence.

---

## Delivery

Treat the feature as one cohesive cross-layer change unless the actual diff graph establishes safe, independently shippable PR boundaries. Do not force a split. Do not commit, push, deploy, or open PRs without explicit approval.
