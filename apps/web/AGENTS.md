<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# apps/web

The Next.js 16 app: dashboard, widget iframe page, oRPC handlers, and agent orchestration. **Read the root [`AGENTS.md`](../../AGENTS.md) first**, since it holds the project rules, doc map, and conventions.

- App Router in `app/`, with **no `src/` directory**. The path alias `@/*` maps to this folder.
- Server components by default. Add `"use client"` only where interactivity requires it.
- **No server actions.** Data goes through oRPC (planned: `app/rpc/[[...rest]]/route.ts` for RPC and an OpenAPI route, per `docs/TECH-STACK.md` section 4).
- The widget's chat UI is a route in this app, loaded in an iframe. The embed script has its own tiny build, separate from Next.js.
- `embed/test-page.html` + `scripts/widget-test-server.mjs` are a dev-only stand-in customer site (`pnpm widget-test`, port 4000) for exercising the real embed flow from a second origin; they're not part of the Next build.
- The shadcn components are shadcn-generated (`base-nova`, Base UI) and live in `packages/design-system/src/components/ui/` (`components.json` aliases write there). Add components with `pnpm dlx shadcn@latest add <name>` from this folder, and don't reformat them by hand (Prettier ignores that folder). Import them from `@systemcraft/design-system/ui/*`.
- `lib/utils.ts` re-exports `cn` from shadcn's `cn` package.
- Workspace packages (`@systemcraft/*`) are compiled via `transpilePackages` in `next.config.ts`. Add new ones there.
- Feature code lives in `features/<name>/`; routes import features only through their root `index.ts`. Cross-feature shared code belongs in `components/ui/`, `platform/`, or `features/crm/shared/` for CRM.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
