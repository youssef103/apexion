# Feature structure rollout audit — 2026-12-07

## Status

- **DONE — Feature moves:** appointments/booking, emails, inbox, knowledge, agent configuration, workflows, and CRM are organized under `apps/web/features/`.
- **DONE — CRM subfeatures:** contacts, companies, opportunities, pipeline, tasks, import, merge, smart lists, custom fields, audit, and CRM-shared code have distinct ownership directories and public entry points.
- **DONE — Shared/platform code:** cross-feature UI now lives in `components/ui/`; provider-specific auth, storage, voice, MCP, security, configuration, calendar, and query prefetch code live under `platform/`.
- **DONE — Route boundaries:** CRM routes are grouped under `app/dashboard/crm/(crm)/`; route pages use feature-root exports and the shared prefetch boundary. Existing route layouts and feature gates are retained.
- **DONE — Import boundaries:** ESLint restricts deep imports for migrated feature roots. Cross-feature consumers use feature `index.ts` exports; CRM subfeatures share code through `features/crm/shared`.
- **DONE — Guidance:** root and web `AGENTS.md` describe the feature folder and import-boundary conventions.
- **TODO — Remaining domains:** see [`FEATURE-STRUCTURE-REMAINING.md`](FEATURE-STRUCTURE-REMAINING.md). It is proposal-only; no further domains were moved as part of this rollout.

No product behavior or dependencies were intentionally changed. No commit, push, or deployment was made. Existing staged and unstaged work was preserved.

## Shared-file rationale

- `apps/web/components/ui/table-kit/`, `merge-fields/`, and rich-text UI are used by more than one CRM area, so they are generic UI rather than owned by one subfeature.
- `apps/web/components/ui/crm-import-run-badges.tsx` is shared by import history and contacts/bulk views.
- `apps/web/features/crm/shared/` owns CRM-specific formatters, errors, view tabs, contact filtering/export, audit event UI, settings UI, and the existing CRM handler. The existing opportunities handler stays intact in opportunities even though it also contains pipeline, smart-list, bulk, and forecast procedures; splitting it would exceed a structure-only move.
- `apps/web/platform/` contains replaceable provider adapters and cross-cutting infrastructure, not feature business logic.

## Route decisions and exceptions

- The CRM route tree remains under one `(crm)` route group, with nested `(tabs)` and the existing Opportunities layout. Layout boundaries were not flattened because doing so could alter dashboard shells, loading states, or navigation behavior.
- `/dashboard/crm/smart_list/[id]` permanently redirects to `/dashboard/crm/smart-lists/[id]` to preserve old bookmarks after the route rename.
- The existing `/dashboard/crm/pipeline` redirect is retained. The Pipelines screen remains `/dashboard/crm/opportunities/pipeline`; repository references to `routes.crmPipeline` (navigation/title logic, import completion, contact details) are intentionally left intact for compatibility.
- `docs/TECH-STACK.md` still documents the prior CRM route/component locations. It is historical architecture guidance and was not rewritten as part of the code-only structure change; treat the current source tree and this audit as the updated location map.

## Import boundary review

- No app route, shared component, or `lib` consumer found by the final cross-feature deep-import scan imports feature internals or the former `components/crm` tree.
- Server-side oRPC registration imports feature-owned handlers through the feature root exports where handlers are exposed.
- Intra-feature relative imports remain internal implementation details; cross-feature calls should use public `index.ts` exports.
- Provider SDK ownership remains in platform seams; application-level modules continue to use application-owned interfaces/types.

## Verification

- `pnpm typecheck` — passed (all 6 packages).
- `pnpm lint` — passed (all 6 packages).
- `TURBO_CONCURRENCY=1 pnpm test` — passed (7 Turbo tasks; web reported 755/755 tests). Serialized to avoid the observed intermittent timing failure under parallel load.
- `pnpm i18n:check` — passed (en/ar parity, 19 namespaces, 5,953 keys).
- `pnpm build` — skipped at the user's request.
- Playwright E2E was intentionally not run. Before merging, run `cd apps/web && E2E_EMAIL=... E2E_PASSWORD=... pnpm test:e2e`.

## Remaining risks

- No browser-level E2E was run in this session; the user must run the command above with credentials before merging.
- Plain parallel `pnpm test` previously showed an intermittent overall-deadline failure in the functions package when DNS consumed part of the timing budget. Tests were not weakened; the serialized root test command is the verification path for this rollout.
- The prior path references in `docs/TECH-STACK.md` are intentionally retained and should be updated in a later documentation pass if that historical description is being refreshed.
