# Inbox feature boundary audit — 2026-12-06

## Status

- **DONE:** Moved Inbox UI and helpers under `apps/web/features/inbox/` and added a selective public `index.ts` for cross-feature consumers.
- **DONE:** Kept routes, oRPC handler registration/contracts, and shared packages in place. No behavior changes intended.
- **DONE:** Left the pre-existing staged `docs/AUDIT_2026-12-06.md` content untouched.

## Risk and scope

- GitNexus rated `visitorLabel` CRITICAL by upstream fan-out. Its behavior was preserved, and identified external consumers now use the feature barrel.
- Reindexed and ran `detect-changes --scope all`: 32 files, 2 symbols in the pre-existing audit document, 0 affected processes, LOW risk.
- No Inbox-specific tests were present in the moved folders.

## Verification

- Web TypeScript: `tsc --noEmit -p apps/web/tsconfig.json` — passed.
- ESLint on changed app paths — passed.
- Prettier check on changed app paths — passed.
- Next.js production build — passed.
- Root `bun run typecheck` could not start because Turbo could not find pnpm; web typecheck was run directly instead.
- Full repository pnpm lint/typecheck and browser E2E were not run because pnpm/Node are unavailable in this shell.
- No commit or deployment.
