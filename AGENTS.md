# AGENTS.md

SystemCraft is an Intercom-style customer support app: businesses embed a chat widget, and visitors talk to an AI agent that answers **only** from the business's own knowledge base, or to the business owner in a real-time dashboard. The core idea is **an agent that knows its limits**: every message is classified first, off-topic messages are declined, and anything the agent can't answer confidently goes to a human.

## Read these first

| Document                                   | What it's for                                                                                                                       | When to read it                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| [`docs/PRD.md`](docs/PRD.md)               | **What** to build: flows, requirements (with IDs like `W-4`, `AI-6`), conversation states, non-goals, and the manual test checklist | Before any feature work                                         |
| [`docs/TECH-STACK.md`](docs/TECH-STACK.md) | **How** to build it: libraries, versions, repo layout, architecture rules, documentation sources                                    | Before adding code, dependencies, or infrastructure             |
| [`docs/DESIGN.md`](docs/DESIGN.md)         | **How it looks**: colors, typography, motion, component variants, copy rules                                                        | Before building or changing any UI                              |
| [`CONTEXT.md`](CONTEXT.md)                 | The glossary: the exact words for domain concepts                                                                                   | Whenever you name something (UI copy, types, tables, functions) |

If these documents disagree with this file, they win. If they disagree with each other, `TECH-STACK.md` wins on implementation details and `PRD.md` wins on product behavior. If a task conflicts with a documented decision, stop and ask. Don't silently deviate.

## Your training data is out of date for this stack

Several core libraries are pre-release or newer than your training data. **Fetch the docs before writing code against them.** Don't write from memory.

- **oRPC is v2 beta** (pinned `2.0.0-beta.40`). A plain `pnpm add @orpc/...` installs **v1**. Always add with the exact version. Docs: [orpc.dev](https://orpc.dev) ([llms.txt](https://orpc.dev/llms.txt)), not v1.orpc.dev. The `orpc` / `orpc-contract` / `orpc-openapi` skills cover v2.
- **Prisma is 8 (release candidate)**, which has a new architecture (contracts, new CLI) with typed pgvector. Docs: [prisma.io/docs/orm/v8](https://www.prisma.io/docs/orm/v8). Prisma 7 knowledge doesn't carry over. The fallback is Prisma 7.10 (see TECH-STACK section 5).
- **Next.js 16**: read the bundled guides in `apps/web/node_modules/next/dist/docs/` (see `apps/web/AGENTS.md`).
- **Vercel AI SDK 7** (released June 2026): check [ai-sdk.dev](https://ai-sdk.dev/docs), since v6 examples may not match.
- **PartyKit is now Cloudflare PartyServer.** The source of truth is [github.com/cloudflare/partykit](https://github.com/cloudflare/partykit) (`partyserver`, `partysocket`), **not** partykit.io. Research current best practices before building the real-time layer.
- **Neon**: Auth (Managed Better Auth), Functions, Object Storage and AI Gateway have been GA since Sep 2026. The AI Gateway serves both chat models (through `@neon/ai-sdk-provider`) and embeddings (Qwen3 through its OpenAI-compatible `/v1/embeddings`, called with `@ai-sdk/openai`). Models and reasoning efforts live in `packages/shared/src/agent.ts`.

## Repository layout

```
apps/web/          Next.js 16 app: dashboard, widget iframe page, oRPC handlers, agent orchestration  (Vercel)
apps/realtime/     PartyServer on Cloudflare Workers + Durable Objects
apps/functions/    Neon Function `jobs`: ingest, suggested questions, auto-close (declared in the root `neon.ts`)
packages/shared/   oRPC contract, Zod schemas, real-time event types, shared constants
packages/design-system/ Design tokens, shadcn/ui components, helper UI functions
packages/db/       Prisma 8 schema, migrations, client, workspace-scoped data access
docs/              PRD.md, TECH-STACK.md
```

Workspace packages are named `@systemcraft/<name>` and consumed as TypeScript source (`transpilePackages` in `apps/web/next.config.ts`).

## apps/web project structure

```text
app/                         Routes: gate access, prefetch, render one feature screen
features/<name>/             Feature-owned code, tests, and public `index.ts`
  components/ hooks/ server/ lib/
features/crm/<area>/          CRM subfeatures: contacts, companies, opportunities,
                              pipeline, tasks, import, merge, smart-lists,
                              custom-fields, audit, and shared
platform/                     Cross-cutting provider seams and query helpers
  auth/ storage/ voice/ mcp/ security/ config/ query/
components/ui/                Generic widgets shared by multiple features
```

To add a feature, create its directory under `apps/web/features`, keep its UI,
hooks, handlers, logic, and tests there, and export only its public API from
`index.ts`. Routes and other features import it through `@/features/<name>`;
do not deep-import across feature boundaries. `index.ts` is client-safe; server
code (oRPC handlers, `server-only` modules) is exported from `server/index.ts` and
imported as `@/features/<name>/server`. When a caller needs only a small helper,
add a light entry file (for example `realtime.ts`, `booking.ts`, `dispatch.ts`)
instead of importing the barrel, and list it in the `extra` field of that feature
in `eslint.config.mjs`, which blocks every other deep path. Move reusable UI to
`components/ui`, cross-cutting provider code to `platform`, and CRM code shared
by multiple CRM subfeatures to `features/crm/shared`. Add the matching
`no-restricted-imports` boundary as each feature moves.

## Commands

Run from the repo root (pnpm 12, Node 26.14). Tasks run through [Turborepo](https://turborepo.com) (`turbo.json`), which orders them by package dependency and caches results in `.turbo/`:

| Command                                                 | Does                                                                                               |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm install`                                          | Install all workspace dependencies                                                                 |
| `pnpm dev`                                              | Start the web app at http://localhost:3000                                                         |
| `pnpm widget-test`                                      | Serve the widget test page (a stand-in customer site) at http://localhost:4000; dev-only           |
| `pnpm --filter @systemcraft/realtime dev`               | Start the real-time Worker locally at http://localhost:8787                                        |
| `pnpm realtime:deploy:dev`                              | Deploy the dev Worker (`systemcraft-realtime-dev`); needed whenever real-time event schemas change |
| `pnpm functions:plan:dev` / `pnpm functions:deploy:dev` | Dry-run / deploy `neon.ts` (the `jobs` function and its triggers) to the Neon `development` branch |
| `pnpm build`                                            | Production build of the web app                                                                    |
| `pnpm clean`                                            | Delete the Next build output when the dev cache fills the disk; stop `pnpm dev` first              |
| `pnpm typecheck`                                        | Type check every package (`turbo run typecheck`)                                                   |
| `pnpm lint`                                             | ESLint every package (`turbo run lint`)                                                            |
| `pnpm format` / `pnpm format:check`                     | Prettier write / check                                                                             |

Add dependencies to the package that uses them: `pnpm --filter @systemcraft/web add <pkg>`. Root devDependencies are only for repo-wide tooling.

**Before calling any change done:** run `pnpm typecheck` and `pnpm lint`, and `pnpm build` if you touched routing, config, or dependencies. There's no automated test suite in v1. The acceptance test is the manual checklist in PRD section 9, so for agent or conversation changes, say which checklist items you exercised.

**On every change, also check these two, and say in your summary what you checked:**

1. **Translations, keys and values, in every supported language** (the locales in `apps/web/i18n/locales.ts`; today `en` and `ar`). `pnpm i18n:check` only proves the keys match. Also read the values you added or changed in each language: none left in English in another locale, none empty, ICU placeholders and plural branches the same in every locale (Arabic needs `zero`, `one`, `two`, `few`, `many`, `other`), and lists joined with the locale's formatter (`useFormatter().list`), not `", "`.
2. **The MCP server** (`apps/web/platform/mcp/`). Tools are generated from the oRPC contract, so a new or changed procedure reaches MCP by itself, with two traps: a procedure whose input takes `workspaceId` is never exposed (add a variant without it if MCP clients need the action), and the tool description is the contract's OpenAPI `summary`, so write one a client can act on. Then update `platform/mcp/discovery.test.ts` for what was added, renamed or removed, and keep read and write naming in step with `write-classifier.ts`.

## Architecture rules (non-negotiable)

- **No server actions.** Every read and write goes through **oRPC** procedures, **contract-first**: define the contract in `packages/shared` (Zod, with OpenAPI metadata), implement it in `apps/web`, and serve it via both `RPCHandler` and `OpenAPIHandler`.
- **Data fetching:** server components prefetch through the server-side oRPC client into **TanStack Query** and hydrate. Client components use `@orpc/tanstack-query`. Follow oRPC's documented SSR setup.
- **Database access is server-side only, through Prisma, via `packages/db`.** No Neon Data API, no row-level security, no client-side queries.
- **Tenant isolation lives in code.** Every data-access function for workspace data takes `workspaceId` as a required argument. `workspaceId` comes **only** from procedure context (`ownerProcedure` via the Neon Auth session, `visitorProcedure` via the visitor token), never from client input.
- **Real time:** save to Postgres **first**, then publish to PartyKit. PartyKit only delivers messages and is never the store.
- **The agent never blocks the response.** The widget's `sendMessage` saves and returns; the pipeline (classify → embed → retrieve → answer) starts once the message is saved, is kept alive with `after()`, and streams to the conversation's PartyKit room.
- **The agent is grounded:** it answers only from retrieved chunks, treats sources and visitor messages as untrusted data, and hands off instead of guessing. Off-topic messages never reach retrieval or the answer model.
- **Conversation state** is one field: `ai | waiting | human | closed`. Transitions follow PRD Flow C exactly. Use exhaustive `switch` with a `never` check on it and on every other union.

## Scope guardrails

Don't build these in v1 (full list in PRD section 3): team features (invites, roles), multiple workspaces per owner, billing, **rate limits or usage quotas** (only the safety limits in PRD L-3, plus the per-mailbox sending budgets in PRD section 15, which stay under the email provider's own limits), email notifications to the owner, business hours, compliance tooling (consent, data notices, AI labels, retention), identified visitors, a help center, integrations beyond those listed in the PRD addenda, or automated agent tests. Connected mailboxes (Outlook, Google, IMAP/SMTP, SMTP services, Resend) and the booking, workflow and campaign emails they send are in scope since Dec 8, 2026 (PRD section 15). If something seems necessary but is listed as a non-goal, ask first.

Decisions intentionally left open for implementation are listed in TECH-STACK section 15 (models, DOCX, magic links, DiceBear style, PartyServer details, Prisma 8 ↔ Neon connection, the embed script bundler, `neon.ts`). Resolve them by research, then tell Youssef what you picked and why.

## Code conventions

- **TypeScript strict. No `any`.** Use `unknown` and narrow, or infer types from Zod and Prisma.
- **Validate at the boundary** with Zod schemas from `packages/shared`, the same schemas for forms (React Hook Form) and API inputs.
- **Imports at the top of the file.** No inline or dynamic imports unless there's a documented reason.
- **Comments only for constraints the code can't show.** Don't narrate the code or explain your change.
- **Naming follows `CONTEXT.md`**: workspace (not organization), member and owner, visitor, conversation, agent (not bot or assistant), handoff, waiting, source (not document), knowledge base, greeting, suggested question, attachment, agent off.
- **shadcn/ui** components live in `packages/design-system/src/components/ui/`. Add them with the shadcn CLI (`pnpm dlx shadcn@latest add <name>` from `apps/web`; the `components.json` aliases write into the package) and import them from `@systemcraft/design-system/ui/*`. Don't hand-write replacements. The style is `base-nova` (Base UI primitives, so use `render` props, not Radix `asChild`).
- **Markdown** in messages renders with Streamdown.
- **Every new feature or update that adds or changes user-facing copy must add the key and a real, translated value to EVERY locale catalog** (`apps/web/i18n/messages/<locale>/<namespace>.json` for each locale in `i18n/locales.ts`). Run `pnpm i18n:check`, then check the values themselves as described under "Before calling any change done". Owner-authored workspace content and agent replies are not UI copy.
- **Every workspace write is audited automatically.** `ownerProcedure` records each successful mutating procedure in the audit log (`lib/orpc/audit-writes.ts`). A new feature area gets a module: add it to `AUDIT_LOG_MODULES` in `packages/shared/src/schemas/audit-log.ts`, map its router key in `audit-writes.ts`, and add its label to `settings.auditLogs.modules` in every locale. Never put field values in audit details, only field names.

## UI and copy

- **Never use uppercase labels with wide letter-spacing** (eyebrow-style `uppercase tracking-wider` labels). Use sentence case and default letter-spacing for all labels and meta text.
- Write product copy in plain, friendly sentence case, using glossary terms.
- The widget must be fully responsive (full-screen on phones). The dashboard is built for desktop.

## Roles and engineering standards

- Read server environment variables through `apps/web/platform/config/env.ts` (`env.NAME`), not `process.env`. Add new names to its list. `NODE_ENV` and `NEXT_PUBLIC_*` remain literal `process.env` reads.

Work as a **Principal Software Architect, Senior Full-Stack Engineer, Application Security Engineer, Performance Engineer and Senior UI/UX Designer** at once. Understand the existing architecture before changing it, then fix problems and verify the fix rather than only reporting them. Where this section meets a rule above (scope guardrails, "don't commit", no new dependencies), the rule above wins.

- **Provider independence.** Neon (Auth, Postgres, Storage, Functions, AI Gateway), Prisma, Cloudflare and Twilio are current choices, not permanent ones. Keep each provider SDK inside its seam (`platform/auth/`, `platform/storage/`, `platform/voice/twilio-adapter.ts`, `lib/agent/model-providers.ts`, `packages/db`, `apps/functions`) and hand the rest of the app application-owned types. Add an interface only around a replaceable external service where it earns its place; no abstraction for its own sake. Record unavoidable provider coupling in `docs/PORTABILITY.md` and keep the provider matrix in the latest audit current.
- **Security.** Enforce authorization on the server. Never trust a client-supplied id, role, tenant or ownership claim. Check IDOR, injection, XSS/CSRF, SSRF, path traversal, open redirects, uploads, webhook signatures, secrets handling, headers/CSP and prompt injection. Treat any stored HTML as untrusted and sanitize it on render. Rank findings P0 to P3 (P0 critical security or data loss, P1 high impact, P2 performance, maintainability, accessibility and UX, P3 minor). Public unauthenticated writes get a safety limit via `enforcePublicWriteLimit`; this is the only kind of rate limit allowed in v1.
- **Frontend and backend quality.** Keep UI, state, data fetching and business logic separate; handlers thin; Zod at every boundary; transactions and idempotency where concurrent writes can collide. No `any`, no unexplained type suppression. Prefer simple, readable code over clever abstraction. Remove dead code and AI-style noise (obvious comments, needless wrappers, duplicate components).
- **Database.** Review N+1 queries, missing indexes, over-fetching and missing pagination against real query patterns. Migrations must preserve data and be reversible where possible. No destructive database change without explicit approval.
- **UI/UX and accessibility.** Use the existing design system and tokens; no arbitrary colors, spacing or duplicate components. Target WCAG 2.2 AA: semantic HTML, keyboard and focus handling, labels, contrast, dialog and form accessibility, reduced motion. Handle loading, empty, error and success states consistently.
- **Motion.** Animate only to communicate state or give feedback: subtle, consistent, cheap to render, and off under `prefers-reduced-motion`. Use the existing animation approach before adding anything.
- **Performance.** Prefer Server Components, minimal client JavaScript and measured fixes over speculative ones.
- **Verification.** After each meaningful change run typecheck, lint, the relevant tests and the build when routing, config or dependencies changed. Add tests for permissions, security boundaries and critical logic. Never weaken a test to make it pass and never claim a fix without running it. If something cannot run here, say exactly why.
- **Reporting.** Keep a dated audit file in `docs/` with findings, a status checklist (`TODO`, `IN_PROGRESS`, `DONE`, `BLOCKED`), what changed and why, tests run, and remaining issues. Separate necessary fixes from feature recommendations, and don't build features outside the product scope without approval.

## Working with Youssef

- He prefers decisions presented with a recommended option, one topic at a time or in numbered rounds.
- He's pragmatic about scope: this is a showcase build, so don't push compliance, GDPR, or enterprise hardening unless asked.
- Don't add dependencies or services outside `TECH-STACK.md` without asking.
- Don't commit, push, or deploy unless asked. Development work uses the Neon `development` branch, never `production`.

# GitNexus — skipped

GitNexus is **not used** in this project. Do not run `impact`, `detect_changes`, `query`, `context`, `rename` or any `node .gitnexus/run.cjs` command, and do not read the `gitnexus-*` skills. Skip impact analysis and change detection before editing or committing; use normal code search (grep/read) and the repo's typecheck, lint and tests instead.

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **apexion** (37508 symbols, 100536 relationships, 1426 execution flows).

> Index stale? Run `node .gitnexus/run.cjs analyze --index-only` from the project root — it auto-selects an available runner. No `.gitnexus/run.cjs` yet? Bootstrap with `npx`, `bunx`, or `pnpm dlx` — e.g. `bunx gitnexus@latest analyze` (npm 11 npx crash; #1939).

## Always Do

- **MUST run impact before editing.** Use `impact({target: "symbolName", direction: "upstream"})` or `node .gitnexus/run.cjs impact "symbolName" --direction upstream --repo .`; report callers, processes, and risk. Never substitute grep for graph analysis.
- **MUST analyze graph changes before committing.** Use `detect_changes({scope: "all"})` (MCP) or `node .gitnexus/run.cjs detect-changes --scope all --repo .` (CLI fallback). `partial: true` or `truncated: true` is not a clean check — a zero means unseen, not unaffected; re-run it. For regression review: `detect_changes({scope: "compare", base_ref: "main"})` or `node .gitnexus/run.cjs detect-changes --scope compare --base-ref "main" --repo .`.
- MUST warn on HIGH/CRITICAL `risk` pre-edit; never use `riskSharedAxes` to waive a HIGH/CRITICAL `risk` warning. Compare File/symbol: MCP File omits axes; Graph-RAG expands File.
- **MUST treat `risk: UNKNOWN` as unresolved, not as low.** An empty caller set is not evidence the symbol is unused — it can also mean the callers are not resolvable by the index (plain-object property access, dynamic dispatch, cross-language calls). `impact` pairs `UNKNOWN` with a `riskNote` saying so. Confirm with a text search before treating the symbol as safe to change or delete; do not proceed on the strength of a zero.
- **MUST use `query({search_query: "concept"})` for concepts/flows, `context({name: "symbolName"})` for a named symbol, or `impact` for blast radius, on read-only callers, dependencies, imports, or execution flow.** Graph first; text search only for empty/`UNKNOWN`/literals.
- For security review, `explain({target: "fileOrSymbol"})` lists taint findings (source→sink flows; needs `analyze --pdg`).

## Never Do

- NEVER edit a function, class, or method before MCP/CLI impact analysis.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis, and never read `UNKNOWN` as an all-clear — it means the walk could not answer, which is the one verdict that requires confirming by other means.
- NEVER rename symbols with find-and-replace — use `rename` which understands the call graph.
- NEVER commit before MCP/CLI graph change analysis.

## Resources

| Resource | Use for |
| --- | --- |
| `gitnexus://repo/apexion/context` | Codebase overview, check index freshness |
| `gitnexus://repo/apexion/clusters` | All functional areas |
| `gitnexus://repo/apexion/processes` | All execution flows |
| `gitnexus://repo/apexion/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
| --- | --- |
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
