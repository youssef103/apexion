# Platform Provider Boundaries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Contain Neon Auth, storage, database, and job-runtime coupling at existing integration edges without creating fake portability abstractions.

**Architecture:** Preserve `packages/db` as the sole data-access layer; keep Neon Postgres and Neon Object Storage as current implementations. Keep the auth client/server modules as the app-facing seam and the Functions HTTP routes as the job boundary. Document the Vercel/Cloudflare/Neon deployment split instead of inventing a runtime interface.

**Tech Stack:** TypeScript, Prisma 8, Neon Auth, S3-compatible Object Storage, Neon Functions, Next.js, Cloudflare Workers.

**Spec:** `docs/superpowers/specs/2026-11-29-provider-boundaries-design.md`

## Global Constraints

- No alternate infrastructure vendor, database driver, migration, deployment target, or dependency.
- Workspace isolation remains enforced in `packages/db` by required `workspaceId`; no browser database access or RLS.
- Preserve encrypted secrets, Neon trigger authentication, idempotent jobs, and existing upload validation.
- Do not wrap a platform API unless the boundary can be contract-tested and does not hide required platform capabilities.

## Review Focus

- Missing Neon or S3 configuration still fails explicitly at the server boundary.
- Storage upload/download behavior and object key scoping remain unchanged.
- Functions route authentication, trigger validation, and at-least-once idempotency remain unchanged.
- Auth session and owner/workspace context semantics remain unchanged across all owner procedures.
- Database vendor coupling in Prisma contracts/migrations is documented; no unsupported portability claim is made.

---

### Task 1: Audit and isolate object-storage construction

**Files:**

- `apps/web/lib/storage/s3.ts`
- `apps/functions/src/storage.ts`
- `apps/web/lib/storage/uploads.ts`
- `apps/web/package.json` only if storage tests are added to the script
- `apps/functions/package.json` only if storage tests are added to the script
- focused storage tests in each runtime

**Interfaces:**

- Consumes: Existing S3-compatible environment configuration and upload/download helper call sites.
- Produces: One app-facing storage module per runtime, with provider configuration localized and existing operations unchanged. No cross-runtime shared SDK package.

- [x] **Step 1: Identify characterization coverage** for workspace key scoping (`apps/web/lib/storage/attachments.test.ts` and shared source-key contracts) and bounded object reads (`apps/functions/src/storage.test.ts`). Presigned request options remain covered by implementation review, not an injectable unit test.
- [x] **Step 2: Run storage tests** as part of the web and Functions package suites; both passed.
- [x] **Step 3: Confirm provider-specific client construction is already localized** in the separate web and Functions storage modules; no cross-runtime abstraction or behavior edit was needed.
- [x] **Step 4: Run** `pnpm --filter @systemcraft/web test` and `pnpm --filter @systemcraft/functions test`, then `pnpm typecheck` and `pnpm lint`.

### Task 2: Keep auth and database boundaries honest

**Files:**

- `apps/web/lib/auth/client.ts`
- `apps/web/lib/auth/server.ts`
- `apps/web/lib/orpc/procedures.ts`
- `packages/db/src/client.ts`
- `docs/TECH-STACK.md`

**Interfaces:**

- Consumes: Neon Auth SDK and Prisma/Neon runtime.
- Produces: Stable app-facing auth constructors/session context and a documented `packages/db` vendor seam; no migration to another auth or database provider.

- [x] **Step 1: Identify existing tenant-boundary coverage** in owner-service tests and inspect the database client configuration; no owner/workspace authorization rules changed.
- [x] **Step 2: Verify direct auth SDK initialization** remains confined to `lib/auth/client.ts` and `lib/auth/server.ts`; no other constructor sites were found.
- [x] **Step 3: Document Neon-specific Prisma/runtime assumptions** and migration work for another database provider; no no-op adapter was added.
- [x] **Step 4: Run focused package checks,** then `pnpm typecheck` and `pnpm lint`.

### Task 3: Document jobs and deployment boundaries

**Files:**

- `apps/functions/src/index.ts`
- `docs/TECH-STACK.md`
- `neon.ts`
- `apps/realtime/wrangler.toml` (read-only unless a concrete boundary defect is found)

**Interfaces:**

- Consumes: Existing HTTP job routes, Neon triggers, PartyServer, and Vercel routes.
- Produces: Accurate runtime boundary documentation; no runtime plugin abstraction.

- [x] **Step 1: Record the current runtime ownership and cross-runtime contracts** (HTTP, env vars, triggers, realtime publish) in `docs/TECH-STACK.md`.
- [x] **Step 2: Verify route/trigger auth and idempotency remain unchanged** by inspecting the existing route checks and idempotency logic; no runtime code changed.
- [x] **Step 3: Run** `pnpm typecheck` and `pnpm lint`; no routing, deployment configuration, or dependencies changed, so a build was not required.
