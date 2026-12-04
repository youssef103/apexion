# Calendar Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Complete the three remaining calendar items from `docs/audit-2026-12-03/calendars.html`: blocked-off time, a public calendar booking route, and owner-side appointment notes/associated-record fields.

**Architecture:** Add a workspace-scoped `CalendarBlock` table and include its ranges in the existing availability busy set. Expose public calendar discovery/availability through a new unauthenticated oRPC branch keyed by the calendar connection id, and render a public booking page that reuses the existing booking panel behavior. Extend appointments with optional internal notes and nullable contact/opportunity associations, while preserving visitor notes and existing booking/self-service behavior.

**Tech Stack:** Next.js 16 App Router, TypeScript strict, oRPC v2 beta, Zod, TanStack Query, Prisma 8 contract migrations, Temporal, Tailwind/shadcn.

**Spec:** `docs/audit-2026-12-03/calendars.html` (“What remains to make it equivalent”)

## Global Constraints

- No server actions; reads and writes go through oRPC contracts.
- Workspace ids come from trusted procedure context or a server-side calendar lookup, never client input.
- Every workspace data access function requires `workspaceId`.
- Booking availability must subtract Google busy time, local appointments, and blocked-off time.
- Existing widget booking and self-service links must remain backward compatible.
- New user-facing copy goes in both English and Arabic catalogs.

## Review Focus

- A block that overlaps only part of a slot removes that slot, while adjacent blocks do not remove unrelated slots.
- A public calendar id cannot expose another workspace's types or availability.
- A missing/disconnected calendar returns the existing typed booking error instead of an empty successful calendar.
- Existing visitor notes and self-service token lookups remain unchanged after appointment columns are added.
- Optional associated records accept null and reject ids belonging to another workspace.

### Task 1: Calendar blocks and database contract

**Files:** `packages/db/src/prisma/contract.prisma`, new app migration/snapshot, `packages/db/src/calendar-blocks.ts`, `packages/db/src/index.ts`, `packages/shared/src/schemas/appointments.ts`.

- Add `CalendarBlock` with `id`, `workspaceId`, `title`, `startAt`, `endAt`, timestamps, workspace relation, and a workspace/start index.
- Add workspace-scoped list/create/delete helpers and a validated block input schema.
- Add tests for overlap boundaries and workspace scoping.

### Task 2: Availability exclusion and owner handlers

**Files:** `apps/web/lib/booking/availability.ts`, `apps/web/lib/booking/service.ts`, `packages/shared/src/contracts/appointments.ts`, `apps/web/lib/orpc/handlers/appointments.ts`, `apps/web/lib/orpc/router.ts`.

- Add blocks to `AvailabilityStores.localBusy` through `listCalendarBlocks`.
- Add owner procedures to list, create, and delete blocks.
- Keep all block mutations behind the existing appointments/settings capability gate.

### Task 3: Public calendar booking surface

**Files:** `packages/shared/src/contracts/appointments.ts`, `apps/web/lib/orpc/handlers/booking.ts`, `apps/web/lib/orpc/router.ts`, `packages/db/src/calendar-connection.ts`, new `apps/web/app/book/[calendarId]/page.tsx`, new public booking client component, locale catalogs.

- Resolve a calendar connection id to its workspace server-side.
- Add public list-types and availability procedures keyed by calendar id.
- Render the existing type/slot/details booking flow without a widget visitor session; booking still uses the existing visitor-facing mutation with a server-issued anonymous booking session.
- Add a public link from the dashboard connection section.

### Task 4: Owner-side create appointment fields

**Files:** `packages/db/src/prisma/contract.prisma`, migration, `packages/shared/src/schemas/appointments.ts`, appointment contract/handler/service, appointment screen/form, locale catalogs.

- Add `internalNotes`, `contactId`, and `opportunityId` nullable fields to `Appointment`.
- Validate associated ids against the current workspace before saving.
- Add the owner form fields and show the saved values in appointment details/list rows.

### Task 5: Verification and audit update

- Run focused tests, `pnpm typecheck`, `pnpm lint`, `pnpm i18n:check`, and browser checks for `/book/[calendarId]`, blocked slots, and owner create.
- Update the audit’s remaining-work section and index status only after verification.
