# Sites builders upgrade: remaining work and fix plan

Branch: `feat/native-sites-builders` · Written 2026-12-06 · Status: implementation paused by the user. Nothing is committed, pushed or deployed. The database migration has not been applied.

## 1. Where things stand

### Done and verified by automated checks (last full run)
| Check | Result |
|---|---|
| `tsc --noEmit` (apps/web, packages/shared) | clean |
| ESLint on all changed web files (284) and changed shared/db files | clean |
| Web tests | 753/753 |
| Shared tests | 267/267 |
| Db tests | 36/36 |
| `pnpm i18n:check` | OK, 5947 keys, en/ar parity |

After that run, two small edits were made and checked with tsc, ESLint and the 40 preview tests: the proxy CSP exemption and the draft-preview custom-value baking (section 3, items P1 and P2). The full suite was **not** re-run after them.

### Delivered
- Page builder: sections, columns and blocks; responsive overrides (`tablet.*`, `phone.*`); global styles; new blocks (testimonial, FAQ, logos); canvas that matches the published page; redesigned left rail and palette; countdown preview.
- Publisher: sections published, allowlist HTML sanitizer, SEO head output, responsive CSS.
- Email builder: columns, document style, checks panel, test send (restricted recipient, rate limited), HTML-only template protection, "preview in new tab".
- Templates (section and page) and AI (generate section, rewrite, SEO, translate) behind the `siteAi` flag with a workspace quota.
- Capture editors (forms, surveys, quizzes), submissions view and CSV, QR wizard and a new phone-emulator preview, portal fixes, area list improvements.
- Preview buttons that open a new tab, plus a draft preview route `/s/preview/<id>` and an email preview route `/api/marketing/email-preview/<id>`.
- Merge fields (`{{contact.*}}`, `{{custom_fields.*}}`, `{{custom_values.*}}`, with `| fallback`) in the email builder, AI prompts, page builder and publisher, and forms/surveys/quizzes.

### Not seen with human eyes
No one has used any of this in the real signed-in dashboard (no credentials were available). Individual agents used isolated SSR/Playwright harnesses outside the repo for the QR preview, capture/QR/submissions, the left rail and some wireframes. Treat every screen as untested in the real app until section 2 is done.

## 2. Must do before any commit or PR (blocking)

| # | Task | How | Done when |
|---|---|---|---|
| B1 | Re-run the whole verification after the last two edits | `cd apps/web && npx tsc --noEmit -p .`; web, shared and db test commands from section 7; `pnpm i18n:check`; eslint on changed files (list via `git diff HEAD --name-only --relative --diff-filter=d` plus `git ls-files --others --exclude-standard`) | all green |
| B2 | Finish the second review round | The correctness/compatibility reviewer was **stopped before it reported**. Re-launch it (read-only, fresh) over the areas in section 4, confirm each finding in code, fix, re-run B1. Max one more remediation cycle. | no confirmed high/medium findings left |
| B3 | Next.js production build | `cd apps/web && pnpm build` (read `apps/web/node_modules/next/dist/docs/` if it fails on a Next 16 convention). Catches route-handler, `server-only` and client/server boundary errors that tsc does not. | build succeeds |
| B4 | Manual pass in a real signed-in dashboard | Run the app, sign in, and walk the checklist in section 6 in English and Arabic (RTL), light and dark, at 1440, 1024 and 390 px. | checklist passes, defects filed or fixed |
| B5 | Graph change analysis required by `CLAUDE.md` | The GitNexus index is missing (`.gitnexus` absent). Run `node .gitnexus/run.cjs analyze --index-only` (or `bunx gitnexus@latest analyze`), then `detect_changes({scope:"all"})` before committing, and `impact` on the shared symbols changed: `BuilderSection`, `siteDocumentSchema` block/section schemas, `EditorHeader` props, `PageBuilder` props. All earlier impact checks were grep plus tsc only. | `partial`/`truncated` false, no unexpected blast radius |
| B6 | Migration | See section 5. | applied to a dev database and checked |

## 3. Known defects and gaps, with how to fix

### Fixed during review but not yet re-verified in the full run
- **P1** `apps/web/proxy.ts`: the proxy replaced the CSP of the new preview routes with the app CSP. Fixed with an `ownsCsp` exemption for `/api/media/`, `/s/preview/` and `/api/marketing/email-preview/`. **Verify** with an integration test or `curl -I` against a running server that the served header is the route's own CSP (nonce for sites preview, `sandbox` for email preview) and that the draft preview's form/quiz scripts run without CSP console violations.
- **P2** `lib/sites/preview-deps.ts`: capture drafts now bake workspace custom values like publishing does. Add a test in `lib/sites/preview-route.test.ts` or a deps test that a draft with `{{custom_values.x}}` shows the value.

### Pre-existing issue found, not fixed
- **P3** Published `/s/[...path]` has the same CSP override on the app host (custom domains are fine because `customDomainProxy` sets it). Fix: either add `/s/` (excluding nothing) to `ownsCsp` after confirming the published route always sets its own CSP, or have the proxy generate the nonce, pass it as `x-snapshot-nonce` and set `snapshotCsp` itself, mirroring `customDomainProxy`. Add a header test. Treat as its own small PR because it changes production page headers.

### Functional gaps (by area)

**Email and merge fields**
- **E1 No per-recipient send path.** `campaigns.send` creates one provider campaign with a single HTML body, so contact and custom-field tokens cannot be filled per recipient. Today a send that contains them is refused (campaign returns to draft with `lastError`), and only workspace custom values are filled. Fix: build or choose a per-recipient send (provider-side merge tags per connector, or an app-side loop), calling `resolveMergeTokens` (subject, text) and `resolveMergeTokensInHtml` (html) from `packages/shared/src/merge-fields.ts` with each contact, the active custom fields and the workspace custom values. Product decision needed first (provider merge syntax vs own sending).
- **E2** Image width and spacer height inputs in `components/marketing/email-block-fields.tsx` probably clamp on every keystroke like the style width did (fixed there). Verify and apply clamp-on-blur.
- **E3** Email template delete has no confirmation (`emails-screen.tsx`). Add a confirm dialog.
- **E4** The unsaved email preview link opens only on a normal click (about:blank href). Acceptable; document or add a disabled-state hint.
- **E5** The email preview route lists every template and contact per request with no rate limit. Add `getEmailTemplate(workspaceId, id)` in `packages/db`, cap contacts loaded for the sample, and rate limit the route.
- **E6** Legacy templates change on re-save (bare URLs auto-linked, `dir="auto"`). Decide whether to keep; add a release note.
- **E7** `sendTest` over MCP uses a synthetic `mcp+<ws>@systemcraft.local` address and would produce a real failed Brevo send. Exclude `sendTest` from MCP discovery or reject synthetic accounts early. Also stop returning raw provider error text (up to 500 chars) to the client.

**Forms, surveys, quizzes**
- **F1 CRM mapping is stored only.** No code creates or updates CRM contacts from a submission. Fix: add an email-deduped upsert in `packages/db/src/crm.ts` (find by email, else create, then `setContactCustomValues`), add a nullable `contactId` to `site_submissions` (new migration), and call it from the submit handler using the already computed `captureMappedValues`. Cheaper first step: put the mapped values in the workflow trigger payload.
- **F2** Quiz `resultPages` are not rendered on the public page (only tier messages are). Either render them or remove the editor surface.
- **F3** Quiz scoring supports whole-number option values only; there are no radio or rating field types. Add if wanted.
- **F4** Hidden fields prefilled from the query string and mapped to `contact.*` can flow into the confirmation message (200-char text-only spoofing). Either do not resolve hidden fields into messages or document it.
- **F5** The capture editor preview shows merge tokens raw. Resolve them with the sample contact like the page builder.
- **F6** A required field listed on both a skipped slide and an on-path slide can make every submission fail (legacy or API-written data only; the editor prevents it). Make `captureFieldsOnPath` and the renderer agree.

**Page builder and publisher**
- **G1** Published countdown ticking script (inline in `snapshot.ts`) and the canvas formatter are two code paths. Move the formatter to a shared module used by both.
- **G2** `ensureSections` keeps the old flat `page.blocks` with the same ids, doubling document size and relying on `mapPageBlocks` keeping both in sync. Plan a migration that drops the flat copy once all readers use `sitePageBlocks`.
- **G3** `removeSectionFromPage` moves a deleted section's blocks into the first section instead of deleting them. Confirm intent; if unintended, delete them (with undo) or ask.
- **G4** Template gallery content has placeholder `example.com` button links and empty image sources. Replace with safe placeholders and make the publish checklist flag them.
- **G5** `floating-toolbar.tsx` renders a divider around `extensions.blockToolbar(...)` even when it returns null (double divider). Render the divider only when the extension returns content.
- **G6** "Reset global styles" does not clear `global.lang`; AI translate does not set `global.lang` or translate the page SEO fields. Fix both.
- **G7** The left rail is not resizable (skipped); the width is a grid variable in `page-builder.tsx`.
- **G8** Global Ctrl+Z undoes behind modal dialogs (also in the email gallery dialog). Ignore the shortcut while a dialog is open.
- **G9** Browser Back or confirming the leave prompt drops pending autosave and conflicted drafts. Flush on unmount where safe.
- **G10** Closing the AI generate dialog mid-request throws away a result that was already charged. Keep the request alive and show the result when reopened, or confirm before closing.
- **G11** `create-dialog.tsx`: Cancel while a create is pending still navigates afterwards. `publish-dialog.tsx` caps forms at 100 and flags a linked form beyond that as unpublished; a failed forms query skips the check silently. `qr-list.tsx` leaves a skeleton forever if the detail query fails. `row-actions.tsx`: Safari may block the clipboard write after an await.
- **G12** Prettier flags `components/sites/page-builder.tsx` and `page-builder/layers-panel.tsx`. Check whether that predates this branch; if not, format them.

**Previews**
- **V1** Webinars, QR codes, chat widgets, portals, analytics and WordPress have no preview button at all (nothing server-renderable). Decide whether to add a preview for each or leave as is.
- **V2** Blog posts have no per-post preview; `sitePreviewPath(objectId, { page: post.slug })` exists and needs `objectId` passed from `object/edit-panel.tsx`.
- **V3** The draft preview's fetch stub intercepts only relative string URLs. Harmless today; extend if absolute URLs or `Request` objects are ever used.

**QR**
- **Q1** There is no scan redirect, scan event tracking or usage-limit enforcement; copy is honest about it. Implementing them is a separate feature.
- **Q2** Downloaded PNG/SVG contain the code only; the caption and name appear only in the preview (the preview says so). Decide whether to bake the frame and label into downloads.
- **Q3** No Wi-Fi QR type in the schema.

**Portal**
- **Pt1** `portal.updateSettings` in `lib/orpc/handlers/portal.ts` does not bump the version. The UI no longer uses it, but any other caller has the stale-fence problem. Bump or remove.
- **Pt2** Missing: portal signOut for owners, session revoke and resend invite.

**AI and quota**
- **A1** A `reserved` ledger row left behind when a request crashes between reserve and commit/refund is never reclaimed (unit stays used for the month). Add a reaper that refunds `reserved` rows older than N minutes.
- **A2** `reserveSiteAiRequest` calls `getSiteAiUsageForPeriod` on a second pooled connection while its transaction holds one. Reuse the transaction's connection to avoid pool starvation under bursts.
- **A3** Product decisions: `siteAi` defaults to ON for every existing workspace (cost); AI procedures are reachable via MCP discovery (`lib/mcp/discovery.ts`); `invalid_output` is charged (policy chosen to bound spend). Confirm each.
- **A4** Template rows that fail validation are dropped from `items` but still count toward `total` and the 200 cap and cannot be deleted from the UI. Count only valid rows or allow deleting invalid ones.
- **A5** Translated button labels go through `plainText`, so a URL placed first in a link-less label could become the link on publish (http(s) only, owner's own text). Use `buttonLabel` handling.
- **A6** `getAiUsage` now rethrows non-migration errors, so a DB outage shows an error instead of full quota; check the UI shows a clean error state.

**Backend and API**
- **Bk1** `sites.list` has no status filter; no folder rename; no bulk endpoints (the UI loops client-side).
- **Bk2** Stores and webinars are not publishable.
- **Bk3** "Embed" select has no effect because pages send `frame-ancestors none`.
- **Bk4** `lib/orpc/handlers/sites.ts` imports `sites-capture-journey.ts` by a relative path into `packages/shared/src` instead of `@systemcraft/shared`. Export it from the package index and import normally.
- **Bk5** Three redundant single-column `workspace_id` indexes in the new migration duplicate the composite keys. Drop them in the migration before it is ever applied.
- **Bk6** Two unfinished editor ideas from the notes: `useMergeSamples` fetches the first contacts on every canvas mount (swallowed 403 when the user has no CRM access); add a permission check to skip the call.

## 4. Areas the stopped correctness reviewer should cover (B2)
1. Left rail and palette: click-to-add now inserts a section after the selected one; collapse/RTL; recents persistence.
2. Countdown: published output unchanged after the CSS move into `snapshot-style.ts`; `BuilderData.timers` shape change.
3. Preview buttons: `editor-header.tsx` props change (`previewPath`, `livePath`, `onFlushForPreview`), `preview-link.tsx` unsaved flow, button visibility per kind.
4. Merge fields: `IssueSeverity` gained `"info"` (all switch statements exhaustive?), `campaign-merge.ts` must not wrongly block a legitimate send or silently send raw tokens, capture schema additions (`crmField`, `helpText`, slide `description`) stay optional and strict.
5. `emails-screen.tsx`: template dialog (max height and scroll was just fixed), HTML-only conversion flow, discard confirm.
6. i18n keys present in en and ar for all new code; physical left/right classes in new code.

## 5. Migration and deployment plan
The migration `packages/db/migrations/app/20261205T2230_site_templates_ai_usage/` was generated offline and is **not applied**. It adds `site_templates`, `site_ai_usage`, `site_ai_requests` and `workspace_features.site_ai`.

1. Drop the three redundant indexes (Bk5) and regenerate if the planner requires it.
2. Make sure `packages/db/migrations/app/refs/db.json` is staged with the migration (it is staged now).
3. Apply to a dev database first, then run `cd packages/db && node --experimental-strip-types --experimental-test-module-mocks --test "src/**/*.test.ts"`.
4. **Order in production: migrate before deploying the code.** `getWorkspaceFeatures` now selects `site_ai`, so new code on an old schema fails every owner call; the "ledger unavailable" fallbacks never get a chance to run.
5. Rollback: new block types and new capture keys (`crmField`, `helpText`, slide `description`) are rejected by an older strict schema. Section `settings` was made optional so older code can still read pages saved by new code, but anything using the new keys or block types is not backward compatible. Drain old instances before enabling the new editors, or ship a tolerant schema first.
6. Decide the `siteAi` default (A3) before applying: the migration sets it to `true` for existing workspaces.

## 6. Manual QA checklist (B4)
- Page builder: add every block type, drag and keyboard-move, undo/redo, responsive overrides at tablet/phone, global styles, merge-field picker and sample contact, countdown block with and without a timer, left rail at 280 px.
- Publish and view live; compare against the canvas (spacing, fonts, RTL, brand board).
- Draft Preview from the editor header for a draft and published page; list-row Preview and "View live page"; popup behaviour in Safari and Chrome.
- Email: create and edit a template (dialog scrolls, header and footer stay visible), HTML-only template conversion, merge picker, checks panel, test send, "Preview in new tab" from the list row, editor and send dialog.
- Forms, surveys, quizzes: multi-slide flow, field mapping select, thank-you message with tokens, submissions table and CSV.
- QR: wizard, new Live preview (Code/Scan modes, iPhone/Android, light/dark), downloads.
- Portal: owner settings save and rename without branding reverting, Files tab and uploads when switching tabs, error page retry, expired/claim flows.
- AI: generate, rewrite, SEO, translate; quota exhausted and rate limited states; template save and insert.
- Repeat in Arabic (RTL) and in dark and light themes.

## 7. Commands
```
# typecheck
cd apps/web && npx tsc --noEmit -p .
# web tests (Node 22.14)
cd apps/web && node --experimental-strip-types --experimental-test-module-mocks --test --import ./scripts/test-setup.mjs "lib/**/*.test.ts" "components/**/*.test.ts"
# shared / db tests
cd packages/shared && node --experimental-strip-types --test "src/**/*.test.ts"
cd packages/db && node --experimental-strip-types --experimental-test-module-mocks --test "src/**/*.test.ts"
# i18n parity (repo root)
pnpm i18n:check
# lint changed web files
cd apps/web && (git diff HEAD --name-only --relative --diff-filter=d -- . ; git ls-files --others --exclude-standard -- .) | grep -E '\.(ts|tsx)$' | sort -u | xargs npx eslint
```
Note: `components/sites/*.test.ts` does not recurse; use `components/**/*.test.ts`.

## 8. Proposed delivery (stacked PRs, do not open without approval)
The tree is about 320 changed paths, so split it. Proposed order, each PR keeping its tests:
1. **Foundation:** shared style module, schemas (sections, new blocks), publisher (sections, sanitizer, SEO), tests.
2. **Page builder UX:** builder split, left rail and palette, countdown, preview buttons and draft preview route, proxy CSP exemption.
3. **Templates:** DB, handlers, gallery, extensions (includes the migration).
4. **Email:** builder, checks, test send, email preview route, merge fields in email.
5. **Other editors:** capture editors and merge/mapping, QR, portal, area lists, analytics.
6. **AI and merge fields in pages:** AI backend and UI, quota, merge fields in the page builder and publisher.

Because several files span these slices (`snapshot.ts`, `sites.json`, `marketing.json`, `schemas/sites.ts`), expect to build the stack with `git add -p` or by committing per slice from a clean worktree and re-running the test suite on each PR. Before committing: run B1 to B5, add the attribution lines requested for commits and PR descriptions, and ask for explicit approval before any push or PR.

## 9. Open decisions for the product owner
1. Per-recipient email merge: provider-side tags or own sending loop (E1).
2. Create CRM contacts from form submissions, and whether to dedupe by email (F1).
3. `siteAi` default on or off for existing workspaces; AI procedures via MCP; charging `invalid_output` (A3).
4. Bake frame and caption into QR downloads (Q2); implement scan tracking (Q1).
5. Keep or revert legacy email rendering changes on re-save (E6).
6. Which non-publishable kinds (webinars, QR, portal) deserve a preview (V1).
7. Whether `removeSectionFromPage` should delete blocks or move them (G3).

## 10. Small notes
- Impeccable reported setup issues earlier (`CONTEXT_STALE`); run `/impeccable doctor`. A newer Impeccable version (4.13.2) is available.
- The reference designs (Pinterest, Dribbble, Creately) could not be read; no screenshots were provided for them. The builder follows the described structured Framer-style model instead of pixel-matching those shots.
