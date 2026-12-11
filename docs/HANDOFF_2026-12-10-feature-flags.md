# Handoff — feature flags redesign + workspace-wide audit log (2026-12-10, updated 2026-12-11)

Read this first if you're picking the work up from another account or session.

- **Branch:** `feat/feature-flags-redesign` (from `main` at `38aa134`). About 110 files changed, **not committed, not pushed**. Some changes were staged by Youssef mid-session; treat the working tree as the source of truth.
- **Also read:** `AGENTS.md` (rules, including the two new "on every change" checks), `docs/AUDIT_2026-12-10-feature-flags.md` (what was verified), design canvas "Features page redesign, 3 directions" (built: **direction A**).
- **Tooling in a Linux sandbox:** the repo's TypeScript 7 binary is macOS-only. Fetch `@typescript/typescript-linux-x64@7.0.2` with `npm pack` into a scratch dir and run its `lib/tsc`. `pnpm` isn't installed there; call `node_modules/.bin/eslint`, `prettier`, and `node --test` directly. Neon isn't reachable from the sandbox.

---

## Status at a glance

| # | Work | Status |
|---|------|--------|
| 1 | Feature catalog, 97 flags, dependency rules, batch save API | DONE |
| 2 | Features page, design A (grouped cards, red confirm dialog, filters, en/ar, RTL) | DONE |
| 3 | Enforcement: nav, pages, procedures, webhooks, background sends | DONE |
| 4 | Independent review: 11 findings, 9 fixed | DONE |
| 5 | `pnpm typecheck` / `pnpm verify` fixes (`_to_delete` excluded, 2 lint errors fixed) | DONE |
| 6 | AGENTS.md: check translation keys AND values in every locale; update MCP on every change | DONE |
| 7 | MCP: feature flags readable, previewable and changeable; tool descriptions from contract summaries | DONE |
| 8 | Audit log records every write in every feature | DONE in code, **migration not applied** |
| 9 | One Audit log page (CRM + all features), `auditLogs` flag, filter labels fixed | DONE |
| 10 | Final format + lint pass on this round's files | **INTERRUPTED — re-run** |
| 11 | Apply migration on Neon development | **TODO (Youssef)** |
| 12 | Browser check that new writes appear in the audit log | **TODO (after 11)** |
| 13 | `pnpm verify` green on the Mac | **TODO** |
| 14 | Commit (and PR) | **TODO — only when Youssef asks** |
| 15 | Two open product decisions | **TODO (decide)** |

---

## What was done, in detail

### 1. Feature catalog and rules (`packages/shared`)
- `src/feature-catalog.ts`: every flag once, by category, parent → children, with provider groups. Page and guards both read it. Message keys: `settings.featureFlags.items.<id>` (`social:x` → `social_x`).
- New flags (no DB migration; stored in `disabledLocationFeatures`): `phoneSystem`, `voiceCalls`, `voiceAi`, `voiceElevenlabs`, `voiceChatterbox`, `agentOpenai`, `agentGemini`, `agentCustom`, `reports` + `reportAgent`, `reportAppointment`, `reportAttribution`, `reportCall`, `reportCustom`, `reportGoogleAds`, `reportMetaAds`, `crmImports`, `auditLogs` (was `crmAuditLogs`; now a workspace feature).
- `src/location-features.ts` rules: agent → inbox; knowledge → agent; snippets → inbox; SMS → inbox + phoneSystem; voiceAi → phoneSystem + agent; voice providers → voiceAi; analytics/siteAi → any site builder; each report → reports + its source; crmImports → any CRM area. Plus `applyLocationFeatureChanges`, `previewLocationFeatureChanges`, `locationFeatureDependency`.
- A parent that's off blocks its children **without** changing their saved setting, so turning it on restores them.
- Tests: `src/feature-catalog.test.ts` (catalog complete, graph acyclic, parent blocks children, restore, Inbox/phone cascades, any-of rules, batch).

### 2. API and DB
- `features.updatePolicyBatch` (dashboard): one transaction, one optimistic revision check (`replaceWorkspaceFeaturePolicy` in `packages/db/src/features.ts`). A stale revision is a conflict, never an overwrite.
- `features.changePolicy` and `features.previewPolicyChanges` (no `workspaceId` in the input), so MCP and API keys can use them.
- `getPolicy.unconfiguredIntegrations` now also covers Google/Microsoft calendars and Outlook/Google/Yahoo mailboxes.

### 3. Features page (`apps/web/components/features/`)
- `features-screen.tsx` (sections, search, All/On/Off/Blocked, expand all, summary line), `feature-card.tsx` (master switch, "On N of M", "Needs …", red blocked note with one-click fix, Turn all on/off), `disable-dialog.tsx` (red list of what stops; Cancel is focused by default), `use-feature-policy.ts` (saves run one at a time; the latest revision is held in a ref; no flicker), `feature-policy-model.ts` (+ tests).
- Same screen at `/dashboard/features` (redirects to agency settings) and agency settings › Features.
- Shared `Switch` RTL fix in `packages/design-system/src/components/ui/switch.tsx` (affects every switch in Arabic).

### 4. Enforcement (a switched-off flag really switches the feature off)
- Nav, command palette, CRM tabs, report tabs, agency settings sidebar use `isLocationFeatureEnabled`.
- `requireFeature` on report pages (+ `lib/reports/tabs.ts`), Social Planner sub-pages, Calendar widgets, imports, and the phone/calendars/email/import/audit settings sections.
- Server: channels (`assertChannelFeature`), mailboxes (+ OAuth start), calendars (+ Google/Microsoft OAuth start), calendar widgets (owner and public), agent provider (update and runtime fallback to the built-in model), voice provider + Twilio route, ad platforms/pixels/conversions, email providers, Social Planner sub-features, custom reports, CRM imports/audit.
- Inbound channel webhooks: 2xx, skip processing (`lib/channels/inbound.ts`). Replies to an off channel are refused (`assertReplyAllowed`) and outbound delivery is skipped.
- Background: `sendFromMailbox` refuses off mailbox providers; booking emails, workflow emails and campaign dispatch respect their flags.

### 5. Audit log for every feature
- **Recording:** `ownerProcedure` (`lib/orpc/procedures.ts`) logs each successful mutating procedure through `lib/orpc/audit-writes.ts`: module by router area, action by verb, item name from output/input, details = procedure path + **field names only** (never values). Feature flag saves list "inbox off, channelSms on". Skips areas that keep their own trail (crm, customValues, users, workspace, externalTracking, privateIntegrations) and noise (chat replies, read markers, upload links, AI drafts, …). A logging failure never fails the change. Tests: `lib/orpc/audit-writes.test.ts`.
- **Modules:** `AUDIT_LOG_MODULES` in `packages/shared/src/schemas/audit-log.ts` (26 areas, unknown → `other`). Labels: `settings.auditLogs.modules.*` (en + ar).
- **DB:** `module` is now plain text; the CHECK constraint is dropped so future areas need no migration. Migration: `packages/db/migrations/app/20261210T1643_audit_log_any_module` (one op: `DROP CONSTRAINT audit_log_events_module_check_278ff8aa`).
- **One page:** agency settings › Audit log (`routes.agencyAuditLogs`) merges feature events + the CRM record history (`lib/orpc/handlers/audit-log.ts`). The sidebar link and the contact page point there; `/dashboard/crm/audit-logs` redirects. Filter selects now show "All modules / All actions".
- **Until the migration runs, new-area events fail the old CHECK and are skipped silently** (logged to the server console); everything else works.

### 6. MCP (`apps/web/platform/mcp/`)
- Tools are generated from the contract. `discovery.ts` now passes the OpenAPI `summary` as each tool's description (`tools.ts`). New tools: `sc_features_previewPolicyChanges` (read), `sc_features_changePolicy` (write, `features.manage`). `discovery.test.ts` covers both and the descriptions.

### 7. Repo hygiene done this session
- `apps/web/tsconfig.json` excludes `_to_delete` (52 stale errors from Youssef's local holding folder).
- Lint errors fixed: restricted deep import in `calendar-widgets.ts` (now via `@/features/appointments/server`), `setState` in an effect in `calendars-section.tsx` (initial state from the URL instead).
- Helper scripts in `.tmp-d/` (git-ignored) can be deleted.

---

## What's left: plan, in order

1. **Re-run the interrupted format + lint pass** (only Prettier-clean-at-HEAD files and new files, so Youssef's code isn't reformatted):
   `node_modules/.bin/prettier --write <changed files>` then `cd apps/web && ../../node_modules/.bin/eslint <changed files>`. Expect only the existing warnings.
2. **Apply the migration to Neon development** (on the Mac; the sandbox can't reach Neon):
   `pnpm --filter @systemcraft/db db:migrate`. First check that `packages/db/.env` points at the **development** branch. Never production.
3. **Check it in the browser** (local dev, `/en/agency/settings/audit-logs`): toggle a sub-feature, connect/disconnect something, create a site page. Each should show up with the right module, action and actor; filter by module; export CSV. Also turn **Inbox** off and on (confirm the dialog) and check the nav, Channels page and agent behaviour, then turn it back on.
4. **`pnpm verify`** on the Mac (typecheck, lint, test, i18n:check, build). Last known: typecheck 0 errors, lint 0 errors, web 1,111 tests + shared 324 pass, i18n parity OK, build passed earlier.
5. **Decide the open items** (below), then **commit** when Youssef asks. A suggested PR split:
   1. Shared catalog + rules + batch/change/preview API + DB function (+ tests).
   2. Enforcement across the app (+ test mock updates).
   3. Features page redesign + i18n + Switch RTL fix.
   4. Audit log for every feature + migration + merged page.
   5. MCP descriptions/tools + AGENTS.md rules + verify fixes.

## Open decisions
- **Chat widget flag** doesn't block the live visitor widget (its description is "the chat widget library and its insights"). Should turning it off also stop visitors chatting?
- **Integrations without server keys:** the server still accepts turning them on (only the page prevents it). Reject in `features.updatePolicyBatch`/`changePolicy`?
- **Audit noise:** the skip list in `audit-writes.ts` is a first pass. Review after a day of real use and trim or extend.

## Behavior changes to remember (tell users / QA)
- Inbox off ⇒ AI agent, knowledge base, handoff, snippets, chat widget, all channels and the agent report stop too.
- Site AI and Analytics need at least one site builder on.
- Messages on a switched-off channel are acknowledged and dropped; replies to it are refused.
- Audit logs are now a workspace feature (`auditLogs`), no longer tied to CRM.

---

## Update 2026-12-11

| Work | Status |
|------|--------|
| Chat widget off stops visitor chat; server refuses enabling integrations without keys | DONE (implemented in the other session's work) |
| Audit log retention: setting on the Audit log page (7/14/30/60/90/180/365 days, **default 30**) | DONE, checked in the browser |
| Retention changes are themselves audited (`auditLogs` → module `settings`) | DONE, checked in the browser |
| Hourly cleanup job (`neon.ts` trigger `audit-log-cleanup`, cron `17 * * * *` → `/api/internal/audit-logs/cleanup/tick` → `purgeExpiredAuditEvents`) | DONE in code, **deploy needed** |
| Migrations `20261210T1643_audit_log_any_module` + `20261210T1716_audit_log_retention` | Applied on development (the page reads the new column and new events are recorded) |

**How retention works**
- `workspaces.audit_log_retention_days` (int, default 30). `auditLogs.getSettings` / `auditLogs.updateSettings` (writes need `settings.manage`; both also exposed to MCP with clear summaries).
- `packages/db/src/audit-log.ts › purgeExpiredAuditEvents` deletes **feature and CRM** audit events older than each workspace's retention, in batches of 5,000 (at most 20 batches per table per run), and returns the counts.
- UI: `apps/web/components/settings/audit-log-retention.tsx` (shown on agency settings › Audit log), en + ar copy under `settings.auditLogs.retention`.
- Tests: `packages/shared/src/schemas/audit-log.test.ts`, `platform/mcp/discovery.test.ts`, `lib/orpc/audit-writes.test.ts`.

**Still to do**
1. **Deploy the functions** so the hourly cleanup actually runs: `pnpm functions:plan:dev` then `pnpm functions:deploy:dev`. Until then nothing is purged (no harm).
2. After the first run, check the `jobs` function logs for `audit_log_cleanup.tick` (status 200, with `featureEvents` / `crmEvents` counts). The purge SQL couldn't be run from the build sandbox (no network to Neon).
3. Then continue the plan above: `pnpm verify` on the Mac, then commit when asked. A leftover duplicate migration folder was moved to `_to_delete/migrations_dup/` (delete it).

**Deploy note: the first cleanup run deletes old CRM history.** Retention covers the whole audit trail, CRM record history included, and defaults to 30 days. CRM history was never deleted before, so the first hourly run after deploy removes everything older than each workspace's retention. Before deploying, raise `audit_log_retention_days` for workspaces that should keep more, or deploy the functions only once owners have been told.

## Merge fields everywhere (added after the review)

- Chat widget, SMS and WhatsApp replies (`inbox.reply`) and bulk SMS/WhatsApp now fill merge fields from the linked contact, as email already did. A conversation with no linked contact resolves to each token's fallback.
- Workflow actions (`sendEmail` to/subject/body, `contactAddNote`, `bookingNote`, `contactAddTask`, `conversationContinue` message, `aiMessage` prompt) fill `{{contact.*}}`, `{{custom_fields.*}}` and `{{custom_values.*}}` on the server from the enrolled contact's CRM record. The older `{{contact.email}}` / `{{values.x}}` tokens still work.
- Per-recipient campaign paths (dispatch engine and the legacy mailbox queue) validate tokens at send time and personalize each recipient's copy just before sending. Provider campaigns (one body to a whole list) still refuse per-recipient tokens by design.
- Editor: typing `{{` in a merge-capable field opens a filtered field list (arrows, Enter/Tab, Escape); the Insert-field button is on the chat reply box and the workflow fields above. `isWorkflowMergeField` in `packages/shared/src/workflow-fields.ts` lists which workflow fields take tokens.
- Not run here: `tsc` (the repo's TypeScript has no Linux binary in this sandbox). Run `pnpm verify` on your machine.
- Checked and left alone: booking emails (fixed built-in text, no custom body), the widget and voice greetings (shown before the visitor is a known contact), AI agent replies (model-written), and webhook bodies (JSON, so a raw substitution could break the payload).
