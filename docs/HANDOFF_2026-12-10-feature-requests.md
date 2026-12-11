# Handoff, Dec 10 2026: flags, logos, table columns, bulk actions, rich email

Branch `feat/feature-flags-redesign`. Nothing is committed or pushed.

## Before you run the app against this branch
1. `cd packages/db && pnpm db:migrate` on the Neon `development` branch (adds four nullable `messages` columns; additive).
2. `pnpm contract:emit` (regenerates the Prisma contract and client), then restart the dev server.
3. Run a full `pnpm typecheck` and `pnpm build`; only scoped typechecks were possible in the build VM.

## Known limits
- Bulk SMS/WhatsApp only reach existing open conversations; Export exports the whole view; Send later and AI Schedule are not in the email composer.
- Deferred rich text: email signatures, email design blocks, page-builder text blocks.
- Sent HTML is not stored in its own table, so retries rebuild from the stored message.
