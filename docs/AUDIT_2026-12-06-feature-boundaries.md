# Feature boundary rollout audit — 2026-12-06

## Status

- **DONE — Inbox:** UI and helpers moved under `apps/web/features/inbox/`; cross-feature entry points are selectively exported from `index.ts`.
- **DONE — Knowledge:** UI, cache, publishing, and connectors moved under `apps/web/features/knowledge/`; client-safe exports are in `index.ts`, server-only exports are in `server/index.ts`.
- **TODO — Remaining feature areas:** CRM, appointments/booking, widget, agent configuration, channels, workflows, Sites, marketing, reports, media, settings, and other existing feature groups.

Routes, oRPC handler registration/contracts, provider seams outside these slices, and shared packages remain in their current locations. No product behavior changes are intended. No commit or deployment was made.

## Verification

- Web TypeScript (`tsc --noEmit -p apps/web/tsconfig.json`) — passed.
- ESLint on changed app paths — passed.
- Prettier on changed app paths — passed.
- Next.js production build — passed.
- Inbox feature: no feature-local unit tests existed.
- Knowledge gap-isolation tests under Bun — 6 passed.
- Knowledge connector test under Bun — blocked because Bun does not honor the project's Node `node:module` loader that stubs `server-only`. The repo's Node-based test script was not runnable in this shell.
- GitNexus reindex and `detect-changes --scope all` — 71 files, 11 documentation symbols, 0 affected processes, LOW risk. The repository index reports truncated process discovery in general; conclusions are limited to this diff analysis.
- Root workspace `pnpm` checks and the Node-based test runner remain unavailable in this shell.
