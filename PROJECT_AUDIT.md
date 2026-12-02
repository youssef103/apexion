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

## Round 5 (2026-11-30)

Source review of auth, tenant entry, public routes, webhooks, storage shares, realtime join, and provider seams. Confirmed defects were fixed. A second hexagonal layer was not added: `docs/PORTABILITY.md` and the 2026-11-29 provider-boundary plans already keep SDKs at the edges, and a no-op adapter would hide the real coupling.

### Fixed

| ID   | Finding                                                                                                                                                                                                                                                 | Change                                                                                                                                                                      |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1-5 | Widget routes are excluded from the app CSP and previously set only `frame-ancestors`. A public page that renders visitor and agent content had no `script-src`, `object-src`, or `base-uri` restriction.                                               | `widgetContentSecurityPolicy` now sets the app restrictions plus the per-widget frame list.                                                                                 |
| P1-6 | Inbound workflow webhooks parsed `request.json()` with no byte cap.                                                                                                                                                                                     | Bodies are streamed and refused above 256 KiB (`413`) before JSON parse. The signature is still checked first.                                                              |
| P1-7 | Agency or superadmin impersonation stored `user.id` as `members.id`. `members.user_id` is globally unique, so the operator cannot also be a member, and Member foreign keys (messages, CRM owner/actor, bulk jobs, import runs) failed at the database. | `ownerProcedure` now exposes `membershipId` (`null` when there is no row). Writes use that, and a null actor is omitted instead of inserted. Real member ids are unchanged. |
| P2-2 | The public tracking pixel writes on every GET with no safety limit.                                                                                                                                                                                     | In-process fixed window, 60 writes per token and client per minute. Over the limit the pixel still returns and the write is skipped.                                        |
| P2-3 | App routes had no `Permissions-Policy` or `X-Frame-Options`. CSP already framed the app with `frame-ancestors 'none'`; older browsers did not get an equivalent.                                                                                        | `X-Frame-Options: DENY` on non-widget routes. `camera=()`, `geolocation=()`, `payment=()`, `microphone=(self)` so the voice panel still works.                              |

### Verified as sound (no change)

- Owner, visitor, portal, and integration procedures still take workspace identity from the session or token, not from client input. Entering a tenant is the one client-supplied workspace id, and it requires `workspaces.access` on the selected agency or a platform admin.
- Visitor tokens stay bound to a stored secret hash and the widget's allowed domains.
- Realtime connect strips client `x-systemcraft-*` headers, checks audience and expiry, and joins a conversation room only when the token names that room.
- Webhook signature checks (Stripe, Twilio, Meta, Svix, Telegram, workflow capability URL) remain in front of writes.
- Public media shares resolve by SHA-256 of an unguessable token and ignore deleted files. Share links do not expire; that is a product choice, not an IDOR.
- No `$queryRawUnsafe` / `$executeRawUnsafe` call sites.
- Agent prompts already fence `<conversation>`, `<knowledge_base>`, and `<visitor_message>` as untrusted data. Model tools remain read-only.
- The custom-code editor limit and the retry-run error text called out in earlier rounds are already aligned with the evaluator and the run, not the workflow.

### Provider dependency matrix

| Area                  | Current provider                                                  | Seam                                                                           | Alternatives                             | Migration complexity                                                                                                                  |
| --------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication        | Neon Auth (Managed Better Auth), `better-auth` 1.7.7 override     | `apps/web/lib/auth/`, `ownerProcedure` session context                         | Clerk, Auth.js                           | High. Needs an identity map, cookie and redirect cutover, and a replacement for the organization calls in `lib/auth/organization.ts`. |
| Database              | Neon PostgreSQL, including pgvector                               | `packages/db` only. No Data API, no RLS. `workspaceId` is a required argument. | RDS, Supabase Postgres, any Postgres     | Medium. SQL is portable. Extensions, pooling, TLS, and migration history are not.                                                     |
| ORM                   | Prisma 8 RC                                                       | Data-access modules in `packages/db`                                           | Drizzle, Kysely                          | High, and not justified. The contract is the seam.                                                                                    |
| Storage               | Neon Object Storage via the S3 API                                | `apps/web/lib/storage/`, `apps/functions/src/storage.ts`                       | S3, R2                                   | Medium. Keys and presigns are already S3-shaped. CORS, bucket policy, and trigger auth are not.                                       |
| Functions             | Neon Functions (`neon.ts`)                                        | HTTP job routes in `apps/functions`                                            | Lambda, Workers                          | Medium. Neon strips client `X-Neon-*` headers at its edge. Another ingress must authenticate triggers itself.                         |
| AI                    | Neon AI Gateway, plus owner-configured OpenAI and Gemini origins  | `apps/web/lib/agent/models.ts`, `apps/functions/src/ai.ts`                     | Direct OpenAI, Anthropic, other gateways | Medium. Chat can move. An embedding-model change requires a rebuild; do not mix dimensions in one index.                              |
| Realtime              | Cloudflare PartyServer                                            | `packages/shared` event contracts, `apps/web/lib/realtime/`                    | Another socket host, Neon Realtime       | Medium. Postgres stays the store. Room auth and reconnect have to be re-proven.                                                       |
| Calendar and channels | Google Calendar; Telegram, WhatsApp, Messenger, SMS, email        | Booking service and channel registries                                         | Other vendors                            | Low to medium per adapter. Product behavior is still Google Calendar only.                                                            |
| Hosting               | Vercel (web), Cloudflare Workers (realtime), Neon (jobs and data) | Deployment config, not a runtime interface                                     | AWS or another host                      | High. Three runtimes on purpose. A fake runtime adapter would not make a move smaller.                                                |

### Not done this round

- No visual rewrite. The design system, `DESIGN.md`, and existing components already define the UI. Restyling every screen would fight that system.
- Playwright was not re-run here: `E2E_EMAIL` and `E2E_PASSWORD` are not set. The header spec now also expects `strict-dynamic` and no `unsafe-inline` in `script-src`.
- Impersonated writes store the operator's name on the message and CRM audit row (`actor_name` / `actor_user_id`). They do not create a second membership.
- Public Sites submits, page views, and the tracking pixel use `rate_limit_buckets` so the window is shared across instances. If that table is missing, they fall back to the in-process limiter.
- Script CSP uses a per-request nonce and `strict-dynamic`. Style attributes still need `'unsafe-inline'`. Verified on a production `next start`: sign-in sends `strict-dynamic`, no `unsafe-inline` in `script-src`, plus `X-Frame-Options` and `Permissions-Policy`.
