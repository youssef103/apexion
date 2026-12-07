# Remaining feature-structure work — proposal only

**Status:** Proposal. No implementation authorized by this document.

## Current coverage

The feature-boundary rollout has moved appointments/booking, emails, inbox, knowledge, agent configuration, workflows, and CRM into `apps/web/features/`. The remaining work is to assess other dashboard and product domains without changing behavior or provider ownership.

## Proposed sequence

1. **Marketing beyond email** — identify campaign, social, connector, and automation ownership; keep email-owned code in `features/emails`; move only cohesive domains with clear route and handler ownership.
2. **Sites and page builder** — map editor state, preview/publish flows, server handlers, and shared block primitives before moving. Keep generic editor primitives shared only where at least two domains consume them.
3. **Channels and voice** — separate channel business logic from `platform/voice` adapters and provider transports; do not move provider SDK usage into feature folders.
4. **Media and uploads** — keep application workflows with the owning feature and storage implementation under `platform/storage`; map all route handlers and authorization checks first.
5. **Settings, agency, reports, and superadmin** — group by user-facing domain after identifying shared settings controls and cross-workspace administrative boundaries.
6. **Widget and public booking** — consider last because embedded/public surfaces have distinct routing, security, and runtime constraints; retain their route/API contracts.

## Per-domain gates

- Inventory route pages, contracts/handlers, tests, shared components, and importers before moving files.
- Record public feature exports in `index.ts`; add ESLint deep-import restrictions incrementally.
- Keep `app/` as route/access/prefetch composition, and keep replaceable external providers in `platform/`.
- Use `git mv`, preserve prior user changes, and make no behavior, dependency, or contract changes in a structure-only slice.
- Before edits, run GitNexus impact analysis on edited symbols. After each slice, run `pnpm typecheck`, `pnpm lint`, and `pnpm test`; finish the complete rollout with `pnpm i18n:check` and `pnpm build`.
- Update the dated audit with files moved/shared, intentional boundary exceptions, test output, and remaining risks.

## Out of scope

This proposal does not authorize feature additions, endpoint/schema changes, provider replacements, route redesign, splitting large handlers solely for aesthetic reasons, or changes to product behavior. Estimate and authorize each domain separately after its inventory is complete.
