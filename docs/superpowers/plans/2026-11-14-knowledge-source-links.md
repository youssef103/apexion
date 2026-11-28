# Knowledge Source Links and Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let workspace owners process direct document links or a single website page into the Knowledge base, with configurable supported types and file-size limits.

**Architecture:** Extend the existing contract-first knowledge APIs, workspace-scoped Prisma access, and Neon Functions ingestion pipeline. Link sources use the current source status, revision, chunk, embedding, realtime, deletion, and suggested-question behavior rather than a parallel ingestion system.

**Tech Stack:** Existing Next.js 16, oRPC v2 beta, Zod, Prisma 8, Neon Postgres/Functions/Object Storage, Qwen embeddings, and React Hook Form. Add only the user-approved `mammoth@1.13.0`, `parse5@7.3.0`, and `jszip@3.10.2` to `apps/functions`.

**Spec:** Settled user-approved feature brief in this conversation; all decisions are captured below.

## Global Constraints

- Preserve all pre-existing edits on `main`, especially the separate agent auto-activation work. Never reset, stash, overwrite, or revert them.
- Owners add a direct PDF, DOCX, Markdown, or TXT link, or one website page; website processing never follows links.
- Link generation and refresh require an explicit owner action. No background URL sync.
- Per-workspace file-size setting defaults to 10 MB; it may be raised/lowered up to a hard maximum of 20 MB. All four supported document types default enabled.
- Changing settings never silently deletes or disables already-ingested sources.
- Existing text-source limits and absence of knowledge-base quotas/rate limits remain unchanged.
- Validate all owner inputs at the shared Zod/oRPC boundary and again at the server processing boundary.
- Every workspace database operation is scoped by `workspaceId` from trusted owner/function context. Never trust a client-supplied workspace id.
- Do not add PostgreSQL RLS; the repository’s documented tenancy model is server-side, workspace-scoped data access.
- Only extract raw DOCX text with Mammoth; do not render converted HTML. Treat all extracted content as untrusted agent input.
- Add no dependency or service beyond the three user-approved parsing/safety packages (`mammoth@1.13.0`, `parse5@7.3.0`, `jszip@3.10.2`) without asking.
- Do not commit, push, deploy, or apply remote migrations. Never touch Neon production; only development is permitted when separately authorized.

## Review Focus

1. **Redirects and DNS rebinding:** each redirect and resolved destination must be checked; private, loopback, link-local, and metadata targets must not be reachable. Test via an injected/mock resolver and transport, not public live targets.
2. **Oversized and compressed inputs:** reject uploads, linked documents, and page responses beyond configured/hard byte limits; consider DOCX expansion and parser resource use.
3. **Refresh races:** a slower old generation must not overwrite a later one; failed refresh must leave existing ready chunks available.
4. **Tenant boundaries and settings:** a workspace cannot read or change another workspace’s settings or sources; clients cannot bypass disabled types or size limits.
5. **Unusable or hostile content:** unsupported MIME/extension, redirects, empty pages, script/style-only HTML, malformed files, and DOCX parser failures must yield a readable failure without indexing executable markup or instructions.

---

### Task 1: Workspace-scoped Knowledge base settings

**Files:**

- Modify: `packages/db/src/prisma/contract.prisma`
- Create: additive migration artifacts under `packages/db/migrations/app/` using the repository’s Prisma 8 migration workflow
- Modify: `packages/db/src/sources.ts` and `packages/db/src/index.ts`
- Create: `packages/db/src/knowledge-settings.ts` and `packages/shared/src/schemas/knowledge-settings.ts`
- Modify: `packages/shared/src/schemas/source.ts`, `packages/shared/src/index.ts`, `packages/shared/package.json`, and `packages/shared/tsconfig.json`
- Create: focused Node built-in tests for the shared settings/source schemas

**Interfaces:**

- `KnowledgeFileType` is one of `.pdf | .docx | .md | .txt`.
- Persist the settings as `Workspace.knowledgeMaxFileBytes` and `Workspace.knowledgeEnabledTypes`; persist source URL metadata as nullable `Source.url` with `SourceKind.Link = "link"`.
- `getKnowledgeSettings(workspaceId)` returns the owner-visible settings for that workspace or `null` if the workspace does not exist.
- `updateKnowledgeSettings(workspaceId, settings)` persists validated allowed types and `maxFileBytes`, and returns the saved settings or `null` for an unknown workspace.
- Shared validation enforces a 10 MiB default and a 20 MiB hard ceiling; an empty enabled-type list is valid so owners can disable document files while still using website sources.
- Add the link source kind and URL metadata/schema used by later tasks; persist only validated URL metadata and keep existing `file`/`text` records compatible.

- [x] Add the shared settings/source schemas and defaults plus a dependency-free Node `node:test` script; use a test-first cycle to verify 10 MiB/20 MiB boundaries, reject oversized values and unknown types, allow an empty enabled-type list, and keep existing source shapes compatible.
- [x] Add workspace fields with safe defaults (`knowledgeMaxFileBytes = 10485760`, `knowledgeEnabledTypes = [".pdf", ".docx", ".md", ".txt"]`), plus nullable `Source.url` and `SourceKind.Link`. Before editing, confirm `prisma migration check` passes and the `db` ref is the current staged tip; preserve all existing migration/snapshot artifacts.
- [x] Run `pnpm --filter @systemcraft/db contract:emit`, then `pnpm --filter @systemcraft/db migration:plan -- --name knowledge_source_links` from the current db ref. Inspect the generated migration and snapshots; do not advance refs or apply migrations.
- [x] Implement workspace-scoped settings and link-source persistence in `packages/db`; all functions take `workspaceId` explicitly and preserve current revision-based ingestion guards.
- [x] Run focused schema/data-access checks and manually verify migration shape, defaults, persistence, and workspace separation using local/development-only data.

### Task 2: Ingestion and safe URL processing

**Files:**

- Modify: `packages/shared/src/schemas/source.ts` and `packages/shared/src/schemas/source.test.ts`
- Modify: `packages/shared/src/functions.ts`
- Modify: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `apps/web/tsconfig.json`, and `apps/realtime/tsconfig.json` for Node type-stripping tests and the worker's targeted source-schema import
- Modify: `packages/db/src/sources.ts` for link stale-source recovery
- Modify: `apps/functions/src/ingest.ts`, `apps/functions/src/parse.ts`, `apps/functions/src/storage.ts`, `apps/functions/src/stale-sources.ts`, `apps/functions/src/index.ts`, and `apps/functions/package.json`
- Create: focused URL-fetch/HTML-extraction modules, `apps/functions/src/jszip.d.ts`, and built-in `node:test` tests under `apps/functions/src/`

**Interfaces:**

- Preserve existing PDF/Markdown/TXT behavior while adding DOCX (`.docx`, OOXML MIME).
- Shared validation exposes the 20 MiB hard maximum separately from the per-workspace 10 MiB default.
- The owner API rejects disabled/oversized uploads before presigning; the ingestion worker rechecks actual stored/downloaded size and type against workspace settings.

- [x] Add DOCX to `SOURCE_FILE_TYPES` with the OOXML MIME, filename validation, and source storage-key parser; change the shared per-file request schema to validate up to the 20 MiB hard ceiling, leaving the per-workspace check to the owner API. Update the existing DOCX extension assertion.
- [x] Add the approved `mammoth@1.13.0`, `parse5@7.3.0`, and `jszip@3.10.2` directly to `apps/functions`. Before Mammoth, preflight DOCX ZIP entry count and declared uncompressed total/individual sizes against a 20 MiB cap, reject `DOCTYPE`/`ENTITY` regardless of XML encoding, and cap extracted text length; then use raw-text extraction only. Parse website HTML to text only; never render parser HTML.
- [x] Implement URL fetch policy with built-in `node:http`/`node:https`, not `fetch`: resolve and validate all DNS answers, pin the chosen public IP through the request `lookup` callback while preserving host/SNI/certificate checks, and repeat validation for every redirect (max 5; reject HTTPS-to-HTTP downgrade). Reject credentials and private, loopback, link-local, metadata, multicast, documentation, CGNAT, and reserved addresses, including mapped/tunnelled IPv6 cases; only allow IPv6 global unicast after special-range exclusions. Put DNS resolution and all requests under one overall deadline, destroy every redirect response on all paths, stream/decompress with a byte cap, send no cookies/secrets, and never log full URLs/query strings. Do not use a headless browser or follow page links.
- [x] Make the existing job ingest path handle file, text, and link source kinds; resolve workspace settings server-side and enforce allowed type/size for upload, linked document fetch, stored-object processing, and HTML response bounds.
- [x] Enforce the actual object-storage byte cap while streaming the file body, not only after converting the full object into memory; retain the Content-Length precheck.
- [x] Include link sources in the stale-source sweep so interrupted generation leaves a readable failure and retry action instead of a source stuck forever.
- [x] Add `node:test` coverage for URL validation, bounded DNS lookup, per-hop redirects/cleanup, HTTPS downgrade rejection, timeout, compressed/decompressed URL and object-storage byte limits, HTML extraction, DOCX ZIP entry/expanded-size/DTD/output limits, raw-text parsing/errors, and byte/type checks. Keep tests offline and use Node 24-compatible APIs.
- [x] Keep error messages readable and ensure a failed re-ingest retains previous chunks and ready status; an initial failure remains retryable.
- [x] Verify existing file workflows and new DOCX/page/direct-document ingestion manually; run package typecheck/lint and the full checks after integration.

### Task 3: Owner APIs and Knowledge base UI

**Files:**

- Modify: `packages/db/src/sources.ts` and `packages/db/src/index.ts` for the revision-guarded refresh preparation operation
- Modify: `packages/shared/src/contracts/knowledge.ts`
- Modify: `packages/shared/src/schemas/source.ts` and `packages/shared/src/schemas/source.test.ts` to expose the URL on owner-facing source data
- Modify: `apps/web/lib/orpc/handlers/knowledge.ts`, `apps/web/lib/functions/client.ts`, `apps/web/lib/knowledge/publish.ts`, `apps/functions/src/realtime.ts`, and `apps/web/lib/orpc/router.ts` only if route wiring is required
- Modify: `apps/web/components/knowledge/knowledge-screen.tsx`, `apps/web/components/knowledge/knowledge-section.tsx`, `apps/web/components/knowledge/source-type-icon.tsx`, and `apps/web/components/knowledge/use-source-upload.ts`
- Create: focused owner settings/link dialog components under `apps/web/components/knowledge/`
- Modify: `docs/PRD.md`, `docs/TECH-STACK.md`, `docs/DESIGN.md`, and `CONTEXT.md` where current requirements, stack, design, or glossary are superseded

**Interfaces:**

- Task 1 supplies link source persistence and Knowledge base settings types/data access.
- Task 2 supplies the bounded fetch and ingest path; its function request identifies the trusted workspace/source, not an arbitrary URL to fetch.
- Extend the existing `knowledge.get` output with settings so the current SSR-prefetched query stays the single settings/source read; add owner mutations for settings update and link create/refresh.
- A link refresh preparation operation is workspace- and kind-scoped, advances the source revision, sets it to `uploaded`, clears the previous error, preserves existing chunks, and returns the revision used to guard request-start failure handling.
- Task 3 owns all oRPC contract/handler and dashboard UI changes, avoiding concurrent edits to those files.

- [x] Use TDD to extend the shared owner-facing source schema with nullable `url`; existing file/text sources must map to `url: null`, and a link source must expose its URL. Reject URL userinfo at this shared source-creation boundary as well as during fetch. Update every web/Function `source.updated` mapper that uses the public schema.
- [x] Extend `knowledge.get`, add contract-first `updateSettings` and link create/generate/refresh procedures, and use the existing `ownerProcedure` boundary. Validate settings/URL at the shared schema and server boundary; derive workspace only from owner context.
- [x] On create or refresh, schedule the existing Neon job route through the authenticated server-to-function client using the source id (never pass an arbitrary URL to the Function). If scheduling fails, record the failure with the exact source revision; a failed refresh keeps prior chunks ready.
- [x] Add a workspace-scoped refresh preparation function that refuses non-link/missing sources and advances revision before dispatch, so stale or failed requests cannot overwrite a newer refresh.
- [x] Add the accessible “Add link” flow for direct documents or a website page with an explicit **Generate knowledge base** action; a page processes exactly its URL and does not crawl.
- [x] Add Knowledge base controls for enabled formats and max size; default 10 MiB, allow up to 20 MiB. Changes do not silently delete or deactivate previously ingested sources.
- [x] Show original URLs and recognizable type/status in source rows; ready link sources open existing chunk preview; expose explicit refresh with pending/error/ready states.
- [x] Update PRD to supersede deferred DOCX and no-website-source decisions; document limits, approved parsers, security bounds, manual refresh, focused Node `node:test` scripts for non-agent boundaries, and UI behavior in technical/design/glossary docs. Keep agent behavior on the existing manual checklist.
- [ ] Run the app and exercise upload, add-link, generate, refresh, settings, chunk preview, failure, retry, deletion, narrow layout, and dark mode in the browser. Confirm new content reaches the agent only through existing source-grounded retrieval.
- [x] Run `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm format:check`, `pnpm --filter @systemcraft/shared test`, `pnpm --filter @systemcraft/functions test`, and documented manual acceptance checks. Do not deploy or apply remote migrations.

## Delivery

Prefer one cohesive PR because source settings, link lifecycle, and ingestion are cross-dependent. Reassess against the actual change graph; preserve separable work where it can ship safely, but do not split out a nonfunctional intermediate state. No commit, push, or PR creation without explicit approval.
