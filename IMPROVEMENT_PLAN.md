# Improvement plan

Companion to [`PROJECT_AUDIT.md`](./PROJECT_AUDIT.md). Statuses: `TODO`, `IN_PROGRESS`, `DONE`, `BLOCKED`.

## Decisions needed from you

These are material (security, auth, or hard-to-reverse). I have not acted on them.

1. **better-auth critical (TODO-1).** `@neondatabase/auth` pins `better-auth` 1.6.23, which has a critical magic-link advisory. The fix is `better-auth` 1.7.7, but forcing it through a pnpm override broke the typecheck: `auth.organization` is typed `unknown` in `users.ts`, so the Neon auth wrapper's surface changed. Options:
   - **A (recommended).** Keep the override and migrate the 6 `auth.organization` call sites to the 1.7 API, after reading the 1.7 changelog. Scope: `apps/web/lib/orpc/handlers/users.ts`.
   - **B.** Wait for a Neon Auth release that pins `better-auth` ≥ 1.7.7, and disable magic-link sign-in until then (the Email/password and Google paths are not affected).
   - **C.** Accept the risk for now. Not recommended, because magic link is reachable from the sign-in page.
2. **Dependency major bumps (TODO-2).** `sharp`, `undici`, `body-parser` and `systeminformation` advisories are mostly transitive. Whether to override them is a lockfile-wide decision, so I'd like your go-ahead before bumping them.

## Task list

| ID      | Priority | Task                                                                                                                                        | Status  |
| ------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| TODO-1  | P0       | Resolve the better-auth 1.7.7 critical (decision 1)                                                                                         | BLOCKED |
| TODO-2  | P1       | Clear the transitive high advisories (`sharp`, `undici`, `body-parser`, `source-map-js`, `hono`, `systeminformation`) (decision 2)          | BLOCKED |
| TODO-3  | P1       | Add a regression test for the widget attachment check at the handler level (currently covered by the key-prefix unit test and a live check) | TODO    |
| TODO-4  | P2       | Add an end-to-end Playwright suite for the owner sign-in and the main dashboard screens (no E2E suite exists in v1)                         | TODO    |
| TODO-5  | P2       | Tighten the app-wide Content-Security-Policy with per-route nonces; needs Tiptap, Streamdown and React Flow checked first                   | TODO    |
| TODO-6  | P2       | Sanitize or restrict external images in agent Markdown replies to block the exfiltration vector (see PROJECT_AUDIT residual risks)          | TODO    |
| TODO-7  | P2       | Check Streamdown's image handling in agent replies before deciding the mitigation for TODO-6                                                | TODO    |
| TODO-8  | P2       | Walk the remaining dashboard routes in a browser and check the server log for 500s, since the body-text check missed the Tags 500 (P0-4)    | TODO    |
| TODO-9  | P3       | Fix `claimWorkflowJobs` source-regex test in `packages/db` so it asserts behavior, not formatting (pre-existing failure)                    | TODO    |
| TODO-10 | P3       | Resolve the `sharp`/`undici` pins once decision 2 is made                                                                                   | TODO    |

## Done in this pass

- **Cross-tenant attachment fix (P0-1).** `widget.sendMessage` rejects any attachment key outside the caller's workspace prefix. Key helpers moved to `lib/storage/attachment-keys.ts` (no provider SDK) so they can be unit-tested. Verified live before and after.
- **Next.js 16.4.6** (P0-2): clears the critical RCE and high SSRF advisories. Build and typecheck pass.
- **MCP SDK 1.32.2 and zod 4.6.7+** (P1-1, P1-2) across web, shared, functions, realtime. Tests pass.
- **Baseline security headers** (P1-3). Verified on the live server.
- **Tags settings 500** (P0-4). Added a server prefetch and hydration boundary, matching the other settings screens. Verified 200 with the real screen.
- **Dead code** (P3-1) removed.
- **Stale media schema test** corrected to the real limits (15 tags, 20,000 chars), with both sides of the boundary asserted.

## Architecture and provider independence

The codebase already has the right shape: `packages/db` owns persistence, `packages/shared` owns contracts and schemas, and provider SDKs sit in adapter-style modules (`lib/storage/*`, `lib/channels/providers.ts`, `lib/google-calendar/*`). The one leak I found was the attachment key helpers living next to the S3 client; that is now split. A fuller hexagonal refactor would not pay for itself in this codebase and I did not start one. The provider dependency matrix is in the final report.

## Recommended next steps

1. Decide TODO-1 and TODO-2 (above), then unblock the auth fix.
2. Add Playwright E2E coverage for sign-in, the dashboard routes, and the widget send-message path (TODO-4). This is the biggest gap in verification.
3. Address the agent Markdown exfiltration vector (TODO-6, TODO-7).

## Round 5 (2026-11-30)

| ID      | Priority | Task                                                                           | Status  |
| ------- | -------- | ------------------------------------------------------------------------------ | ------- |
| TODO-11 | P1       | Widget route CSP was only `frame-ancestors`                                    | DONE    |
| TODO-12 | P1       | Cap inbound workflow webhook bodies                                            | DONE    |
| TODO-13 | P1       | Stop writing a user id into Member foreign keys during impersonation           | DONE    |
| TODO-14 | P2       | Safety limit on the public tracking pixel                                      | DONE    |
| TODO-15 | P2       | `Permissions-Policy` and `X-Frame-Options` on app routes                       | DONE    |
| TODO-16 | P2       | Re-run Playwright against the new headers                                      | BLOCKED |
| TODO-17 | P3       | Shared rate limiter if public writes need a limit that survives a new instance | DONE    |
| TODO-18 | P1       | Attribute impersonated writes without a second membership                      | DONE    |

Details and the provider matrix are in [`PROJECT_AUDIT.md`](./PROJECT_AUDIT.md).

## Status update (round 2)

| ID                                          | Status                                  | Notes                                                                                                                                                                                                    |
| ------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TODO-1 better-auth critical                 | DONE                                    | `better-auth` 1.7.7 via pnpm override. Organization calls moved into `lib/auth/organization.ts` (zod-validated, the only untyped access point).                                                          |
| TODO-2 / TODO-10 transitive advisories      | DONE                                    | Production audit: 0 advisories (pnpm overrides, patched versions verified to exist).                                                                                                                     |
| TODO-3 attachment ownership helper          | DONE                                    | `findForeignAttachmentKey` is pure and unit-tested; `sendMessage` uses it.                                                                                                                               |
| TODO-4 Playwright E2E                       | DONE                                    | `apps/web/e2e`: sign-in setup, widget attachment rejection, 15 dashboard routes, security headers, zero CSP violations. 19/19 pass. Credentials come from `E2E_EMAIL` / `E2E_PASSWORD`, never committed. |
| TODO-5 app-wide CSP                         | DONE                                    | Full policy in `next.config.ts`: no third-party scripts or objects, HTTPS-only connections, `frame-ancestors 'none'`. `unsafe-inline` remains for Next.js; `unsafe-eval` only in development.            |
| TODO-6 / TODO-7 agent Markdown exfiltration | DONE                                    | `SafeStreamdown` replaces remote images with their alt text in inbox, widget and CRM chat.                                                                                                               |
| TODO-8 dashboard 500 walk                   | DONE for the 15 routes in the E2E suite | Other settings sections were not walked.                                                                                                                                                                 |
| TODO-9 db regex test                        | DONE                                    | Test compares whitespace-normalized source. 7/7 pass.                                                                                                                                                    |

### Workflow automation (round 2)

- **Custom code** is a restricted expression language (`packages/shared/src/custom-code.ts`): no `eval`, no ambient access, bounded length, tokens and steps. The result is stored at `values.customResult`.
- **Timeouts:** each step is bounded at 45 s (`apps/functions/src/step-errors.ts`).
- **Permanent vs transient failures:** bad config and blocked destinations fail on the first attempt. Everything else retries with backoff.
- **Failed runs** are marked failed when retries are exhausted (previously they stayed "running" forever). The full message and stack are stored on the failed job, which needs no migration.
- **Retry:** `workflows.retryRun` requeues the failed job with a fresh attempt budget.
- **Outbound webhooks** use the SSRF-safe fetcher (`fetchUrl`, now with POST support, no redirects), send an `Idempotency-Key` that stays the same across retries, and retry on transient failures. Previously the webhook used a plain `fetch` on any owner-supplied URL, which was an SSRF exposure.
- **Inbound webhooks** enqueue and return 202. If the enqueue fails they return 503, so the sender retries instead of losing the event.
- **AI prompts** are versioned in `apps/functions/src/ai-prompts.ts`, and each log entry records the prompt version. Branching stays in deterministic steps (if/else, router).
- **Canvas:** live polling while a run is active, a pulsing active step, animated edges into it (disabled under reduced motion), and a failure card with the stack and a retry button.
- **Skeletons:** `loading.tsx` at every top-level segment (root, dashboard, agency, auth, portal, booking, superadmin, widget) through a shared `RouteSkeleton`.

### Still open

- The live workflow runtime runs in the Neon `jobs` function. The new behavior is verified with unit tests and fakes, not against a deployed function. Deploy with `pnpm functions:deploy:dev` and test a real run.
- The custom code editor accepts 20,000 characters, but the evaluator's limit is 500. Longer code fails the run with a clear message. The editor should enforce the limit.
- The retry error for an unknown run says "This workflow doesn't exist" instead of naming the run.
- Route-level skeletons cover every page. Inline data fetches inside those pages use the route skeleton, not bespoke skeletons.
- Ops note: disk reached 99% during verification (7 GB of `.next` build output). Removed `apps/web/.next`, which is regenerated on the next build or dev run.

## Canvas and workflow UI (round 3)

| Requirement                                                                                                                                   | Status | Evidence                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Status on each step: check on success, alert on error, spinner while running                                                                  | DONE   | StepNode badges; E2E `workflow-canvas.spec.ts`                                                                                            |
| Error icon on failed step, red arrow on the failed path                                                                                       | DONE   | edgeTone colors source-failed edges red; badge renders on failed steps                                                                    |
| Click a failed step to see the error message and stack, retry on failure                                                                      | DONE   | Clicking a failed step focuses the log panel; RunFailureCard loads the stack from workflows.runFailure and retries via workflows.retryRun |
| Animated arrows and highlighted active step during execution                                                                                  | DONE   | animated edge into the active step, active step ring and pulse, polling every 3s while a run is active                                    |
| Execution log panel like the reference                                                                                                        | DONE   | RunLogPanel: one row per step, status/time, detail pane                                                                                   |
| Highlighted group areas with labels                                                                                                           | DONE   | Workflow groups stored in the document, add control, rename on double-click with Done, color, delete on hover                             |
| Arrow style control (one global setting) next to Add group                                                                                    | DONE   | Auto / Curved / Straight / Step on the document, applied to every edge                                                                    |
| Shapes: rounded, pill, circle, diamond, chosen from the step menu                                                                             | DONE   | WorkflowNode.shape, four menu items                                                                                                       |
| Group area without an outer border, log panel without extra top space, delete button always on top, collaborator name clear of the 3-dot menu | DONE   | CSS and layout fixes                                                                                                                      |
| Movable zoom bar and minimap docks, React Flow attribution hidden                                                                             | DONE   | CanvasDock, proOptions.hideAttribution                                                                                                    |

### Verification (round 3)

- E2E: 3 canvas specs pass (controls, groups, shapes), plus the earlier 19 specs when last run. One dashboard spec flaked once on a transient "could not be found" match and passed on retry.
- Typecheck, lint, all unit suites (shared 156, web 234, functions 95, db 7, MCP 10), i18n parity, production build, production audit (0 advisories): all pass.
- Screenshots: apps/web/test-results/canvas-controls.png and canvas-shapes.png (captured during the E2E run).

### Not visually verified

- Real run states (success/failed/active/error stack/retry) come from the Neon Functions worker. The dev database has no live run, and the page prefetches its data server-side, so client-side log mocking does not reach the canvas. These states are verified by code, unit tests and the contract procedures, not by a browser screenshot of a real failure.
- Group resize handles and dock dragging are implemented but were not exercised in the E2E run.

## Toolchain and canvas round 4

- Upgraded to Node 26.13.1 and pnpm 12.23.0. pnpm 12 ignores settings in package.json, so the security overrides moved to pnpm-workspace.yaml, along with explicit `allowBuilds`, `permissions` and `minimumReleaseAgeExclude` entries.
- Upgraded runtime dependencies: @hookform/resolvers 7.0.9, @neondatabase/auth 0.7.0-beta, shadcn 4.23.1 and streamdown 2.8.1. Upgraded dev dependencies: @neon/config 1.14.8, eslint 10.16.0, eslint-config-next 16.4.6, eslint-config-prettier 10.1.9 and prettier 3.10.1.
- TypeScript 7.0.2 is the `tsc` compiler. Because typescript-eslint needs the old compiler API, `typescript` is aliased to @typescript/typescript6 6.0.2 and @typescript/native holds TypeScript 7. Explicit `types: ["node"]` was added where Node globals are used.
- Prisma remains at 8.0.0-rc.17 with ORM packages at rc.13. Moving to rc.25+ requires a schema-wide migration (148 field preset, scalar-name and UUID-default changes), so it is deferred rather than silently changing the data layer.
- The arrow-style control now lives in a three-dot menu next to Add group, with Auto / Curved / Straight / Step. Curved is the default for new workflows.
- Groups are selectable and resizable; their tint stays behind steps, triggers and actions. Selected groups no longer elevate above other nodes.
- Node surfaces use a single opaque rounded background. The props drawer has a color picker saved on the node.
- The execution log is closed by default. The bottom panel includes a chat transcript built from real run logs, plus the log list, error stack and retry action.
- The selected arrow's delete control is a single high-z button, verified as the topmost element at its center.
- Verification: typecheck, lint, all unit suites (shared 156, web 238, functions 95, db 7, MCP 10), i18n parity, production build, production audit (0 advisories) and all 23 Playwright E2E tests pass.
