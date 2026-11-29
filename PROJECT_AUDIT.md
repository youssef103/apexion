# Project audit

Audit date: 2026-11-28. Scope: `apps/web`, `apps/realtime`, `apps/functions`, `packages/{db,shared,design-system}`, dependencies, and the public attack surface.

Status keys: `DONE`, `BLOCKED` (needs a decision), `TODO` (not yet addressed).

## Baseline

| Check                          | Before                                           | After                                  |
| ------------------------------ | ------------------------------------------------ | -------------------------------------- |
| `pnpm typecheck`               | pass                                             | pass                                   |
| `pnpm lint`                    | pass, 1 warning                                  | pass, 0 warnings                       |
| `pnpm build`                   | pass                                             | pass                                   |
| `@systemcraft/web` tests       | 234 pass                                         | 234 pass                               |
| `@systemcraft/web` MCP tests   | 10 pass                                          | 10 pass                                |
| `@systemcraft/shared` tests    | 145 pass, 1 fail (stale media schema test)       | 146 pass                               |
| `@systemcraft/functions` tests | 90 pass                                          | 90 pass                                |
| `@systemcraft/db` tests        | 6 pass, 1 fail (formatting-coupled source regex) | 6 pass, 1 fail (unchanged, see TODO-9) |
| `pnpm i18n:check`              | pass                                             | pass                                   |
| `pnpm audit --prod`            | 77 advisories (3 critical, 26 high)              | 1 critical, see TODO-1                 |

## Findings

### P0 (critical / exploitable)

| ID   | Finding                                                                                                                                                                                                                                                                                                                                                                              | Status  |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| P0-1 | **Cross-tenant attachment write (IDOR).** The visitor `widget.sendMessage` procedure stored any `attachments[].key` the client sent. `getAttachmentUrl` then trusted those stored keys, so a visitor could attach another workspace's storage object to their own message and then download it. Verified live: the foreign key was accepted before the fix and is rejected after it. | DONE    |
| P0-2 | **Next.js 16.3.6 critical advisories** (unauthenticated RCE in the Image Optimization API with SVG, and in `use cache` typed arrays; plus a high SSRF in Image Optimization and a DoS in Server Actions).                                                                                                                                                                            | DONE    |
| P0-3 | **better-auth 1.6.23 critical advisory**: an OAuth state can be replayed as a magic link to sign in as another user. The app uses magic link (`sign-in-form.tsx` calls `signIn.magicLink`), so it is reachable.                                                                                                                                                                      | BLOCKED |
| P0-4 | **Tags settings page returned HTTP 500** (`/dashboard/settings/tags`). A client component that calls the browser oRPC client was rendered on the server with no prefetch. Verified in the server log; fixed and the page now returns 200 with the real screen.                                                                                                                       | DONE    |

### P1 (high)

| ID   | Finding                                                                                                                                                                                 | Status |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| P1-1 | `@modelcontextprotocol/sdk` 1.30.1 had high advisories (OAuth credentials sent to an attacker-chosen auth server, unbounded request memory, session-tied tasks). Upgraded to 1.32.2.    | DONE   |
| P1-2 | `zod` < 4.6.6: memory exhaustion validating oversized constrained collections. Upgraded to ^4.6.7 in web, shared, functions and realtime (the realtime Worker validates every publish). | DONE   |
| P1-3 | No baseline security headers on app routes (`nosniff`, `Referrer-Policy`, HSTS). Added and verified live. The full app CSP is not in scope (see TODO-6).                                | DONE   |
| P1-4 | `sharp` < 0.35.5 (librsvg CVE) and `undici`, `body-parser`, `source-map-js`, `systeminformation`, `hono` advisories, mostly transitive.                                                 | TODO   |

### P2 / P3

| ID   | Finding                                                                                                                                                                                                                 | Status  |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| P2-1 | `pnpm audit` reports the `@neondatabase/auth` chain as the source of the better-auth advisories. Pinned upstream, so this needs a Neon release or a vetted override.                                                    | BLOCKED |
| P3-1 | Dead code: `deleteWorkspaceInvitation` (exported, never called) and an unused `notificationSchema` import in `realtime.ts`. Removed.                                                                                    | DONE    |
| P3-2 | `packages/db` test `claimWorkflowJobs` matches the source text with a regex that breaks when Prettier reflows the call. This predates this audit (verified against HEAD) and is left as-is to avoid weakening the test. | TODO    |

## Verified as sound (no change needed)

- **Tenant isolation in the data layer.** Almost every workspace-owned read and write filters on `workspaceId`. The unscoped `where({ id })` lookups were checked: they are either public widget reads, or follow a scoped read of the same row.
- **Owner auth.** `ownerProcedure` resolves the workspace only from the session or a signed tenant cookie, never from input. `ownerOnlyProcedure` and capability checks are layered on top.
- **Visitor auth.** Tokens are HS256 with an audience, expiry, and a per-visitor secret that is checked against a stored hash. Revoking an allowed domain cuts off tokens already issued.
- **Realtime Worker.** JWT audience and expiry are enforced, client-sent trusted headers are stripped before the server sets its own, and the publish secret is compared in constant time.
- **Webhooks.** Stripe (HMAC with a timestamp window), Twilio (`validateRequest`), Meta (`x-hub-signature-256`), Svix (email), and Telegram (secret token) all verify signatures before any write. Stripe deletes the event id on failure so Stripe retries.
- **SSRF on media import.** Every DNS answer is validated, the connection is pinned to the validated address, every redirect hop is revalidated, and the body is capped.
- **Owner attachment download.** `/attachments/*` requires a verified session and matching membership.
- **Snapshot pages.** The published snapshot route has a strict per-response nonce CSP and `nosniff`.
- **Agent tools.** The only model-invokable tools are `cannot_answer` and `searchKnowledge`, both read-only. Prompt injection cannot trigger a write.

## Residual risks and notes

- **Markdown image exfiltration from agent replies.** Agent output is rendered through Streamdown. A prompt-injected reply could embed an image URL that leaks data in its query string. Not verified exploitable in this audit; see TODO-7.
- **App-wide CSP.** Added in round 2 (`next.config.ts`), with `unsafe-inline` kept for Next.js.
- **Dev-only behavior.** Outside production, `localhost` is allowed for every widget (`lib/visitor/development-hosts.ts`). This is intentional and gated on `NODE_ENV`.
- **Dev server noise.** `uncaughtException: aborted` (`ECONNRESET`) lines appear when the browser cancels requests during fast navigation. Not an application fault.

## Round 2 additions

- Better-auth 1.7.7 and 0 production advisories (see IMPROVEMENT_PLAN.md).
- Workflow SSRF fix: outbound webhooks went through an unprotected `fetch`; they now use the SSRF-safe fetcher.
- Full CSP and a CSP-violation E2E check.
- Playwright E2E suite: 19/19 pass.

## Round 3 additions

- Workflow canvas now carries run status on steps and edges, a run log panel, a failure card with the stack and a retry action, labeled group areas, one global arrow-style control, four step shapes, movable zoom/minimap docks, and polling while a run is active.
- E2E: canvas controls, groups and shapes covered by Playwright with screenshots.

## Round 4 additions

- Toolchain upgraded to Node 26.13.1, pnpm 12.23.0, TypeScript 7 with a TS6 API alias for ESLint, ESLint 10, and updated runtime/dev dependencies. Production audit remains at 0 advisories.
- Workflow canvas: arrow-style menu next to Add group with curved default, resizable groups that stay behind nodes, opaque node surfaces, node color picker in the props drawer, chat transcript beside the execution log, log closed by default, and a topmost delete button on selected arrows.
- E2E: 23 tests pass, including canvas controls, group resizing, shapes, the color picker, and the selected-arrow delete button.
