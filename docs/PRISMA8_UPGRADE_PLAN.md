# Prisma 8 RC upgrade: rc.13 to rc.28 (rehearsal on Neon branch `dev_1`)

Status (2026-12-07): step 1 edited in `packages/db/package.json`, not yet installed or verified. Nothing has been run against any database.

Source: Prisma's own upgrade guides, shipped in the `@prisma/orm-postgres@8.0.0-rc.28` package under `skills/prisma-8/upgrading/app/upgrades/<from>-to-<to>/instructions.md` (the `upgrade-app.md` recipe). Rules from the recipe: never skip or squash steps, except steps no `prisma` CLI version fits; one commit per step; `pnpm typecheck && pnpm test` after each step; halt on failure and do not roll back automatically.

## Rules for this repo
- Only `development`'s copy `dev_1` is ever signed or migrated during the rehearsal. Never `production`. Never `development` itself until every step has passed on `dev_1`.
- `packages/db/prisma.config.ts` reads `DATABASE_URL_UNPOOLED` through `dotenv`, which does not override a variable that is already set. Point a command at `dev_1` by setting the variable in front of it:
  `DATABASE_URL_UNPOOLED='<dev_1 unpooled connection string>' pnpm --filter @systemcraft/db exec prisma <command>`
  Do not paste the connection string into chat, a file in the repo or a commit.
- Each `prisma` CLI version depends on one exact `@prisma/orm-toolchain`. Pick the CLI whose toolchain equals the ORM version of the step.

## Hop plan (14 installs for 15 hops)
| Step | `@prisma/orm-postgres` and `-extension-pgvector` | `prisma` CLI | Notes |
|------|------|------|------|
| 1 | rc.14 | rc.20 | Engine pin, contract restamp. No `.prisma` date-string defaults here, so no hash change expected. |
| 2 (hops 15 and 16 together) | rc.16 | rc.21 | No CLI version has toolchain rc.15, so rc.15 is taken with rc.16. rc.15 requires `prisma db sign` against each database and ships a script (`data-type-in-contract.ts`). |
| 3 | rc.17 | rc.22 | |
| 4 | rc.18 | rc.23 | Ships scripts. |
| 5 | rc.19 | rc.25 | Ships scripts. |
| 6 | rc.20 | rc.26 | Ships scripts. |
| 7 | rc.21 | rc.29 | |
| 8 | rc.22 | rc.30 | Ships scripts. |
| 9 | rc.23 | rc.32 | Ships scripts. |
| 10 | rc.24 | rc.34 | Ships scripts. |
| 11 | rc.25 | rc.35 | `pg` becomes a peer dependency; config type renamed. |
| 12 | rc.26 | rc.37 | Largest guide (300 KB); `prisma db sign --no-advance-ref` on every database that existed before. |
| 13 | rc.27 | rc.38 | Snapshot gets an emitted profile. |
| 14 | rc.28 | rc.39 | No changes listed. |

The CLI column was read from each `prisma` version's `@prisma/orm-toolchain` dependency on the npm registry; recheck with `pnpm view prisma@<v> dependencies` before installing.

## Step 1 commands (run on your Mac, no database needed)
1. `pnpm install`
2. `pnpm --filter @systemcraft/db typecheck` (runs `prisma contract emit` and `tsc --noEmit`)
3. `pnpm verify`
4. `pnpm why @prisma/orm-toolchain` should show one version (rc.14).
5. Commit the step on its own branch (the contract artifacts restamp to rc.14).
