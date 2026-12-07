# Inbox Feature Boundary Implementation Plan

> **For agentic workers:** Execute inline in the current session; do not commit.

**Goal:** Establish Inbox as the first feature-oriented slice in `apps/web`, with a deliberate public API and private internal modules.

**Architecture:** Move Inbox UI and Inbox-specific helpers under `apps/web/features/inbox/`. Keep Next.js routes, central oRPC handler registration, shared contracts, database package, and design system where they are. Export only cross-feature entry points from `features/inbox/index.ts`; update external consumers to import through it and use direct relative imports inside Inbox.

**Tech Stack:** Existing Next.js 16 App Router, TypeScript, pnpm workspace; no dependencies or behavior changes.

**Spec:** User request in this session; repository constraints in `AGENTS.md` and `apps/web/AGENTS.md`.

## Global Constraints

- Keep App Router in `app/`, with **no `src/` directory**.
- **No server actions.** Data goes through oRPC.
- Database access remains server-side through `packages/db`.
- TypeScript strict. No `any`.
- Don't commit, push, or deploy unless asked.
- Leave unrelated existing changes untouched.
- Feature `index.ts` files export only symbols intended for use outside that feature.

## Review Focus

- CRM's linked conversation thread continues to render using the exported Inbox UI.
- Dashboard realtime cache updates and labels retain the same behavior through public exports.
- The Inbox route keeps its URL, metadata, and layout-cookie behavior.
- Internal Inbox modules do not import siblings through the public barrel, avoiding cycles.
- No stale imports remain at the old paths after moving modules.

---

### Task 1: Move Inbox behind a feature boundary

**Files:**
- Move: `apps/web/components/inbox/*` → `apps/web/features/inbox/components/`
- Move: `apps/web/lib/inbox/*` → `apps/web/features/inbox/lib/`
- Create: `apps/web/features/inbox/index.ts`
- Modify: external Inbox consumers in `apps/web/app/`, `apps/web/components/crm/`, and `apps/web/components/dashboard/`
- Leave: `apps/web/lib/orpc/handlers/inbox.ts`, `apps/web/lib/orpc/router.ts`, shared packages, routes, and unrelated components

**Interfaces:**
- Public exports: `Inbox`, `InboxClockProvider`, `MessageThread`, `relativeTime`, Inbox cache keys/helpers used by dashboard realtime, formatting helpers used by CRM/dashboard/routes, and `INBOX_LAYOUT_COOKIE` only if a route needs it. Confirm the exact export list from actual imports before editing.
- All other implementation files remain feature-internal and are imported directly by Inbox modules.

- [x] Update all internal Inbox imports to remain within `features/inbox` without importing through its barrel.
- [x] Update every consumer outside the feature to import only from `@/features/inbox`.
- [x] Verify web typecheck, lint, formatting, and production build. Root pnpm typecheck could not start because Turbo could not find pnpm; direct web typecheck passed.
- [x] Inspect the final diff and GitNexus change analysis; do not commit.

### Task 2: Move Knowledge behind a feature boundary

**Files:**
- Move: `apps/web/components/knowledge/*` → `apps/web/features/knowledge/components/`
- Move: `apps/web/lib/knowledge/cache.ts` → `apps/web/features/knowledge/cache.ts`
- Move: `apps/web/lib/knowledge/publish.ts` and `connectors/*` → `apps/web/features/knowledge/server/`
- Create: `apps/web/features/knowledge/index.ts` and `apps/web/features/knowledge/server/index.ts`
- Modify: Knowledge routes, widget settings, dashboard realtime, and oRPC knowledge handlers

**Interfaces:**
- Client-safe feature entry point exports only `KnowledgeScreen`, `KnowledgeDetailScreen`, `failureMessage`, and cache helpers used outside Knowledge.
- Server entry point exports only the connector registry and publish helpers used by oRPC handlers; retain server-only boundaries.
- Knowledge components use direct imports for their own internal modules.

- [x] Move files and update imports without changing behavior.
- [x] Verify web typecheck, lint, formatting, build, and GitNexus change analysis; do not commit. The gap-isolation tests passed under Bun; the connector test requires the repository's Node loader, which Bun does not support, and remains unverified in this shell.

### Task 3: Move Appointments and Booking behind a feature boundary

**Files:**
- Move: `apps/web/components/appointments/*` and `components/booking/*` → `apps/web/features/appointments/components/`
- Move: `apps/web/lib/appointments/*` → `apps/web/features/appointments/client/`
- Move: `apps/web/lib/booking/*` → `apps/web/features/appointments/server/booking/`, except `self-service-url.ts`, which is client-safe
- Leave: `apps/web/lib/google-calendar/*` as the provider seam
- Create/update: `features/appointments/index.ts` and `features/appointments/server/index.ts`
- Modify: booking/appointments routes, settings, widget, CRM fields, and oRPC/workflow handlers that consume the feature

**Interfaces:**
- Client entry point exports only the screens, UI components, and formatting/timezone helpers used by routes or other features.
- Server entry point exports service functions consumed by oRPC/workflow handlers; provider-specific Google Calendar code remains in `lib/google-calendar`.
- Internal feature modules use direct imports for their own implementation.

- [ ] Move files and update imports without changing behavior.
- [ ] Verify web typecheck, lint, formatting, relevant tests, build, and GitNexus change analysis; do not commit.
