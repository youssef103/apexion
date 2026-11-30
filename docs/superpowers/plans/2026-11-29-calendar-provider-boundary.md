# Calendar Provider Boundary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Isolate Google Calendar protocol wiring from booking orchestration without adding another provider or changing stored data.

**Architecture:** Give the existing lifecycle client provider-neutral event and error types. Keep Google REST mapping, ETags, conference fields, and provider error translation in a Google adapter; leave OAuth, token refresh, Google-named persisted fields, and current booking behavior intact.

**Tech Stack:** TypeScript, Zod, Temporal, Google Calendar REST API, node:test.

**Spec:** `docs/superpowers/specs/2026-11-29-provider-boundaries-design.md`

## Global Constraints

- No new providers, dependencies, migrations, credential changes, or user-facing copy.
- Preserve PRD B-1 through B-9, fail-closed availability, idempotent event ids, ETag conditional writes, and pending-operation fencing.
- TypeScript strict; no `any`; keep workspace scoping and secrets server-side.

## Review Focus

- Google Calendar network errors must not be mistaken for an empty/free calendar; existing service tests must retain fail-closed assertions.
- ETag-less updates/deletes must still fail before issuing a request; retain client tests.
- Existing pending-operation retries and deterministic event IDs must not change; retain lifecycle/service tests.
- Google OAuth token CAS refresh and disconnect races are out of scope and must remain untouched.
- A future provider still needs a schema/data migration for Google-named appointment fields; document this limitation rather than claim drop-in portability.

---

### Task 1: Extract the booking-facing Google adapter

**Files:**

- Create: `apps/web/lib/booking/google-calendar-adapter.ts`
- Create: `apps/web/lib/booking/calendar-provider.ts`
- Modify: `apps/web/lib/booking/service.ts`
- Modify: `apps/web/lib/booking/lifecycle.ts`
- Modify: `apps/web/lib/google-calendar/client.ts` to map Google HTTP statuses to provider error kinds
- Modify: `docs/TECH-STACK.md` to document the boundary and retained Google-specific connection/storage model
- Create: `apps/web/lib/booking/google-calendar-adapter.test.ts`
- Modify: `apps/web/package.json` to include the adapter test
- Test: `apps/web/lib/booking/service-transitions.test.ts` and `apps/web/lib/booking/lifecycle.test.ts`

**Interfaces:**

- Consumes: Existing `AppointmentEventClient`, `GoogleCalendarFetch` REST functions, and workspace token accessor.
- Produces: `CalendarEvent`, `CalendarEventInput`, `CalendarEventPatch`, `CalendarProviderError`, and a `CalendarProvider` (`events` plus `busy`) contract; `googleCalendarAdapter(accessToken, fetchImpl?)` implements it. The DB/OAuth connection model remains Google-specific.

- [ ] **Step 1: Add adapter contract tests** for busy intervals and provider-neutral event create/read/update/delete/error behavior using an injected `GoogleCalendarFetch`; update lifecycle fakes to use the provider-neutral contract.
- [ ] **Step 2: Run** `pnpm --filter @systemcraft/web test` and verify existing behavior is green before refactoring.
- [ ] **Step 3: Move Google-specific event/busy wiring and field mapping** out of `service.ts` into `google-calendar-adapter.ts`; keep the public booking functions and persisted appointment fields unchanged.
- [ ] **Step 4: Document** that booking uses a provider-neutral event/error port, while the OAuth connection and appointment persistence fields remain Google-specific.
- [ ] **Step 5: Run** `pnpm --filter @systemcraft/web test` and verify all calendar, lifecycle, service-transition, and adapter tests pass.
- [ ] **Step 6: Run** `pnpm typecheck` and `pnpm lint`.
