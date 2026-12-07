# Feature and sidebar review (2026-12-07)

Status: recommendations only. No code was changed.

## How this was checked
- Read `apps/web/components/dashboard/nav-main.tsx` (sidebar definition) and the `apps/web/app/dashboard` route tree.
- Live route sweep in the built-in browser: 6 of 20 routes finished (all 200: `/crm`, `/crm/companies`, `/crm/tasks`, `/crm/smart-lists`, `/crm/smart_list/abc`, `/crm/duplicates`). The dev server compiles each route on first load, so the sweep is slow.
- Not done yet: screen-by-screen click-through, accessibility and reduced-motion probes, Playwright E2E, `pnpm build`, `detect-changes`. Run the last three on the Mac.

## Current sidebar order
Workspace (Dashboard) > Sites > Support (Inbox, Notifications, Channels, Knowledge) > Sales (Opportunities, Contacts, Audit logs) > Bookings (Appointments) > Media > Marketing > Automation (Workflows) > AI (Agent) > Manage (Settings, Superadmin).

## Proposed sidebar order
1. Dashboard
2. Inbox, Contacts (daily use). Notifications moves to the header bell.
3. Sales: Opportunities, Contacts, Appointments
4. Marketing: Marketing, Sites
5. Automation and AI: Workflows, AI Agent, Knowledge, Channels
6. Reports
7. Manage: Media storage, Settings, Audit logs, Superadmin

Reasons:
- Bookings, Media and AI are one-item groups; merging them removes headings that add no navigation value.
- Audit logs is an admin tool; it should sit under Manage, next to its `settings.manage` capability check.
- Reports is reachable only through Settings > "Other settings". It should be top level.
- Sites (funnels, websites, forms, surveys) is mostly marketing and should sit beside it.
- Knowledge and Channels mainly feed the agent and inbox.

Implementation: edit the group array in `nav-main.tsx` and the `nav` group label keys in the messages files. Keep `isActive` logic for Contacts in sync if Audit logs moves.

## Findings
| # | Finding | Action |
|---|---------|--------|
| 1 | Reports area (agent, appointment, attribution, call, Google Ads, Meta Ads, custom, local marketing audit) has no top-level nav item | Add Reports to the sidebar |
| 2 | `/dashboard/features`, `/dashboard/live-demo` have no sidebar link | Decide: remove, or gate behind superadmin |
| 3 | `/dashboard/report` (print view) and `/dashboard/reports` have confusingly similar names | Merge or rename |
| 4 | `crm/smart_list` and `crm/smart-lists` both exist; sweep got 200 for `smart_list/abc` | Confirm it redirects; if it renders, make it redirect |
| 5 | `/crm/pipeline` and `/crm/opportunities` both exist | Confirm pipeline redirects (not verified) |
| 6 | Contacts owns most CRM sub-areas (companies, tasks, smart lists, duplicates, custom fields, bulk, imports) | Consider a Tasks item or a due-count badge |

## Feature ideas (rough priority)
1. Command palette: one already exists (`components/dashboard/command-palette.tsx`, built from `navGroups`). Extend it to search contacts, deals and conversations and to run actions such as "New opportunity".
2. "My day" view: open tasks, live workflows, today's appointments and unread conversations on the dashboard.
3. Workflow run history with success/failure per run and retry; templates.
4. Contact timeline combining emails, calls, appointments, workflow actions and notes.
5. Saved views for opportunities and inbox, reusing the smart-list mechanism.
6. Agent test panel and a log of human handoffs.
7. Scheduled report email delivery; dashboard tiles link to matching reports.
8. Keyboard shortcuts (G then I for Inbox, G then C for Contacts, "?" help).

## Open items
- Approve the sidebar order, then apply it with the redirects (findings 4-5) and the decision on finding 2.
- Finish the route sweep and accessibility checks.
- Run `pnpm build`, Playwright E2E and `detect-changes` before committing.

## Follow-up fixes (same day, from code review)
- P1/P2: `CrmScreen` is now the scroll frame for Contacts, Companies and saved smart lists; Companies passes `withSettings` to restore the CRM settings gear and sheet.
- P2: legacy `smart_list/:id` redirects to `/<locale>/dashboard/crm/smart-lists/:id` with the original query string.
- P2: light entry points added (`inbox/realtime`, `knowledge/realtime`, `knowledge/helpers`, `appointments/booking`, `appointments/public-booking`, `workflows/navigation`) and the dashboard realtime layer, widget, public booking pages and Sites editor now use them.
- P2: ESLint feature boundaries are generated per feature: only the owning feature may deep-import its own files, and only `index`, `/server` and the listed light entries are public.
- P3: `@/features/workflows/dispatch` exports `dispatchWorkflowTriggers` on its own; `workflows/server` now exports only the handlers.

## Browser verification (2026-12-07, dev server, desktop 1280x800)
Method: built-in browser, own DOM probe (text contrast via canvas-normalised colours, control names, target sizes, placeholder-word scan, running animations) plus one real Tab press. Not run: the `ux-ui-audit` probe scripts, an OS-level reduced-motion toggle, the Workflow builder canvas, light theme, Arabic.

Route sweep (20 routes): all returned 200. `/crm/pipeline`, `/reports`, `/sites` and `/marketing` redirect to a sub-route; `/dashboard/features` redirects to `/en/agency/settings/features`. `/ar/.../crm/smart_list/abc?foo=1&bar=2` ends on `/ar/.../smart-lists/abc?foo=1&bar=2`.

Sidebar (live): Workspace > Dashboard; Support > Inbox, Notifications; Sales > Opportunities, Contacts, Appointments; Marketing > Marketing, Sites; Automation > Workflows, AI agent, Knowledge base, Channels; Manage > Reports, Media storage, Settings, Audit logs.

CRM scroll: Companies and Contacts both scroll at a 380px-high viewport and the pagination row is reachable. A saved smart-list page was not opened (the lists on this workspace are managed on `/crm/smart-lists`).

Found and fixed:
- CRM section tabs had no active tab (`aria-current` missing) and unprefixed links such as `/dashboard/crm/smart-lists`. Cause: the layout used `next/link` and `next/navigation`'s `usePathname` while `isActive` compares unprefixed routes. Fixed with the locale-aware `Link` and `usePathname` from `@/i18n/navigation`. Verified: Companies tab shows `aria-current="page"` and hrefs start with `/en/`.
- Contacts and Companies had no `<h1>` (WCAG 1.3.1 / 2.4.6 best practice). Added a hidden `<h1>` in the tabs layout for those two tabs only; other tabs already render one.

Measured, passing: Emails, Agent, Contacts, Companies, Opportunities, Bulk actions and Smart lists have 0 text below the AA contrast threshold except the breadcrumb separator "/" (3.78:1, decorative). No unnamed visible controls, no placeholder words, no error boundary. Focus ring on the sidebar link after Tab: light ring at 13.07:1 on the sidebar background. No animations were running on any probed page; the app ships 4 `prefers-reduced-motion` rules.

Open findings (not changed, need a product decision):
- Workflows list shows "+ New smart list", which opens the templates dialog, so the label does not match the action. "Advanced filters" has no click handler (dead control). `features/workflows/components/workflows-screen.tsx` around lines 370-390.
- Workflows list: those two buttons are 20px high and the select checkboxes are 13px (WCAG 2.5.8 asks for 24px unless spaced). Contacts row checkboxes are 16px. Agent switches are 32x18.
- Workflows list row links are unprefixed (`/dashboard/workflows/<id>`), the same locale risk as the CRM tabs. 29 files under `app/dashboard`, `components/dashboard` and `features` import `next/link`; only 10 use the i18n navigation helpers. Worth an ESLint rule.
- Test data in the workspace ("Agent timeout check (safe to delete)").
- The app sends `frame-ancestors 'none'`, so pages cannot be embedded (good; it also blocks iframe-based probes).

## Follow-up fixes for the open findings (2026-12-07)
- Workflows list: "+ New smart list" now reads "View all templates" (it opens the templates dialog). The dead "Advanced filters" button and its separator are removed; the unused `newSmartList` and `advancedFilters` strings are gone from the en and ar files.
- Click targets: the native checkboxes on the Workflows list sit in a 24x24 label (verified in the browser), and the per-row label is now translated (`list.selectWorkflow`) instead of hard-coded English. The "View all templates" button is 24px high. The Contacts checkboxes and Agent switches were not defects: the design-system `Checkbox` and `Switch` already add a 44px hit area (`after:-inset-3.5`); the probe measured the visible control only.
- Locale-prefixed links: 36 dashboard-area files now use `Link` from `@/i18n/navigation` instead of `next/link`. Verified: workflow row links render as `/en/dashboard/workflows/<id>`. Left alone on purpose: the landing, auth, portal and agency pages, and 8 dashboard files that build hrefs with `localizedHref` (listed in `linkExempt` in `eslint.config.mjs`).
- ESLint guard: `next/link` is now a restricted import in `app/dashboard`, `components/{dashboard,reports,settings,sites,widget-settings,notifications}` and all of `features`, with the `linkExempt` list as the only exceptions. Tested with throwaway files: flagged in a settings component and in an Inbox file (together with the feature-boundary rule), accepted in an exempt file and in a landing component.
- Test data: the workflow "Agent timeout check (safe to delete)" was moved to the Deleted tab through the UI (a soft delete, restorable). Other test workflows were left alone: two "E2E canvas ..." entries, "QA workflow verification - contact trigger" and "Email Drip Sequence".
