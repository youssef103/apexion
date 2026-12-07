# Prisma 8 RC upgrade: rc.13 to rc.28 (ORM) / rc.40 (CLI)

Status (2026-12-07): the jump is installed, the contract emits and type-checks, and the Neon `development` branch is signed at the new contract hash and verifies clean. Production has not been touched and still needs the steps under "Before production". `pnpm verify` and `pnpm test` pass on the jump (reported by the repo owner on 2026-12-07); Playwright E2E is still open.

Source: Prisma's own upgrade guides, shipped in the `@prisma/orm-postgres@8.0.0-rc.28` package under `skills/prisma-8/upgrading/app/upgrades/<from>-to-<to>/instructions.md` (recipe: `upgrade-app.md`).

## What was done
1. **Steps 1 to 3 (staged, rehearsed on `dev_1`).** rc.14/CLI rc.20, rc.16/rc.21 and rc.17/rc.22, one commit each (`47bdeaa`, `34833cb`, `7c5dc7d`). `dev_1` was signed and migrated to head `5e1b3d42…`, including the step 3 migration `20261207T1128_migration` (drop the redundant `channel_accounts` index, create `conversations_visitor_id_idx_f711bdfd`).
2. **Jump to rc.28 / CLI rc.40 (steps 4 to 14 combined).** Decided to skip the remaining hops. `packages/db/package.json` now pins `@prisma/orm-postgres`, `-extension-pgvector`, `-framework`, `-family-sql`, `-target-postgres` and `-toolchain` at `8.0.0-rc.28` (rc.26 makes the platform packages peers) and `prisma` at `8.0.0-rc.40`. `pnpm why @prisma/orm-toolchain` shows one version (rc.28). Commits `7333f7b`, `d80c141`, `c9dccc8`, `80e9438`.
3. **Guide scripts.** Five applicable scripts ran (rc.18/rc.19 rewrites of `client.ts` and `@default(uuid(7))` to `@onCreate(uuid(7))`; the rc.26 hash-input rewrite of every migration and snapshot, which gives app head `2a21ba8f89e5…`).
4. **Hand edits in `packages/db/src/prisma/contract.prisma`.** Date and time types, `VarChar(n)` to `String(storage: varchar, length: n)`, `where:` strings to ``sql`...` `` literals, `NumericString(12, 2)`.
5. **`updatedAt` mapping.** The guide's `temporal.UpdatedAt` is not equivalent to the old `temporal.updatedAt()` in rc.28: it switches the codec to `pg/timestamptz-date@1` with `precision: 3` and changes the execution generators. All 57 fields use `TimestamptzTemporal @onCreate(now()) @onUpdate(now()) @map("updated_at")` instead. With that, the emitted storage hash equals the script head (`2a21ba8f…`), so the jump changes no table.
6. **Config.** `packages/db/prisma.config.ts` uses `definePrismaConfig`, `postgres15` and `postgresDriver` capabilities, and the pgvector control extension. The emitted `requiredCapabilities` list is longer than the old snapshot's (20 against 15 entries), and the snapshot's profile hash was updated by the emit. Only the profile hash changes, not the storage hash.

## Database state
- `development`: signed at app `2a21ba8f…` and pgvector `ef0dfdfe…`; `prisma db migrate` reports no operations; `prisma db verify` reports the signature and schema match (`profileHash acce1918…`).
- `dev_1`: removed. Its steps 1 to 3 are recorded above; the jump itself was run directly against `development`.
- `production`: untouched. Never connect to it from tooling or from Claude.
- `migrations/pgvector/refs/db.json` was left at `9b6222c7…` (the rc.26 script re-hashed the old head) while `head.json` is `ef0dfdfe…`. A plain `prisma db sign` against `development` on 2026-12-07 advanced it to `ef0dfdfe…`; the database signatures did not change.

## Before production
- PostgreSQL 15 or newer is required: check `SHOW server_version` on the production branch.
- Every database must be at its last migration before the upgrade.
- rc.26 renames Prisma's own schema from `prisma_contract` to `prisma` and replaces the `marker` table with `prisma.signatures` and `prisma.config`. The first `db sign` or `db migrate` does it. Only the new release may change the database afterwards, so every tool that touches it must be on rc.28 at the same time (CI, deployed apps, anyone's local checkout). The command stops without changing anything if the role does not own the schema and its tables, or if a schema named `prisma` already exists with anything other than Prisma's tables.
- For every database that existed before the jump: `prisma db sign --no-advance-ref`, then `prisma db migrate`.
- The step 3 migration creates `conversations_visitor_id_idx_f711bdfd`. `CREATE INDEX` blocks writes to `conversations` while it builds, so check the table size and pick a quiet window before running it on production.
- Run it first on a throwaway Neon branch copied from production if you want a closer rehearsal. That is the owner's call.

## Rules for this repo
- Never `production`. Run database commands only against the intended branch and check the `database:` line in the output before continuing.
- `packages/db/prisma.config.ts` reads `DATABASE_URL_UNPOOLED` through `dotenv`, which does not override a variable already set in the shell. Point a command at a branch by setting the variable in front of it, and do not paste the connection string into chat, a file in the repo or a commit.
- `pnpm typecheck` and `pnpm test` after code changes.

## Open
- Playwright E2E on the jump.
- Code review of the guide scan: `createNotifications` (`packages/db/src/notifications.ts`) now writes its rows one at a time inside the transaction, because the rc.25 guide warns against concurrent writes on one `tx` (GitNexus impact: CRITICAL by caller count, behavior unchanged; `detect-changes`: low). The other source hits were false positives or need no change, except the heuristic matches on `unique-criterion-rejects-null`, `read-variants-by-discriminator-value` and the proto-name rules, which were not reviewed line by line and rely on the passing typecheck and tests.
- Peer-dependency cleanup: the design-system React peers are now `^19.2.8`. The remaining unmet peers belong to third-party packages and are left alone (`peerDependencyRules` is deprecated and only hides warnings).
- Production: see "Before production". Needs an explicit go-ahead.
