# Feature flags redesign — 2026-12-10

Branch `feat/feature-flags-redesign`. Uncommitted; nothing pushed.

## What changed and why

| Status | Item |
| --- | --- |
| DONE | **One catalog** (`packages/shared/src/feature-catalog.ts`): all 97 flags, each once, by category, parent → children, with provider groups. Page and guards both read it. |
| DONE | **New flags**: `phoneSystem`, `voiceCalls`, `voiceAi`, `voiceElevenlabs`, `voiceChatterbox`, `agentOpenai`, `agentGemini`, `agentCustom`, `reports` + 7 report flags, `crmImports`, `crmAuditLogs`. Stored in `disabledLocationFeatures`, so no migration. |
| DONE | **Dependencies** (`location-features.ts`): agent → inbox; knowledge → agent; snippets → inbox; SMS → inbox + phoneSystem; voice → phoneSystem (Voice AI also → agent); analytics/siteAi → any site builder; each report → reports + its source; CRM imports/audit logs → any CRM area. Graph is acyclic (tested). |
| DONE | **Group switch**: a parent that's off blocks its children without changing their own setting, so turning it back on restores them. **Turn all on / Turn all off** per group save as one change. |
| DONE | **Batch save** `features.updatePolicyBatch` → `replaceWorkspaceFeaturePolicy`: one transaction, one optimistic revision check; a stale revision is a conflict, never an overwrite. `unconfiguredIntegrations` now also covers Google/Microsoft calendars and Outlook/Google/Yahoo mailboxes. |
| DONE | **Features page (design A)**: category sections, expandable cards with master switch and "On N of M", "Needs …" badges, red "Off because … is off" notes with a one-click fix, search, All/On/Off/Blocked filters, expand all, and a confirmation dialog listing every feature a disable stops. en + ar, RTL. Same screen at `/dashboard/features` and agency settings. |
| DONE | **Enforcement**: nav, command palette, CRM tabs, report tabs and agency settings sidebar hide flags that are off. Pages redirect (reports, social sub-pages, calendar widgets, audit logs, imports, phone/calendars/email/import settings). Procedures reject (channels, mailboxes, calendars, calendar widgets, agent and voice providers, ads platforms/pixels/conversions, email providers, social sub-features, custom reports, CRM imports/audit). OAuth start routes refuse. Inbound channel webhooks return 2xx but skip; replies to an off channel are refused; mailbox sends, booking/workflow emails and campaign dispatch skip off providers; the agent falls back to the built-in model when its provider is off. |
| DONE | Shared `Switch` thumb slid outside its track in RTL; fixed with `rtl:` variants (affects every switch in Arabic). |

## Behavior changes to know
- Turning **Inbox off** now also stops the AI agent, knowledge base, handoff, snippets, chat widget, all channels and the agent report.
- **Site AI and Analytics** need at least one site builder on.
- Messages arriving on a switched-off channel are acknowledged and **dropped** (not stored).

## Verification
- `packages/shared`: tsc clean; 324 tests pass (8 new catalog tests).
- `apps/web`: tsc clean apart from 52 pre-existing errors in the untracked `_to_delete/` folder; 1,103 tests pass across lib, features, platform and components (8 new view-model tests; 4 test mocks updated for the new guards).
- ESLint clean on changed files apart from one pre-existing restricted-import error in `calendar-widgets.ts` (present on `main`).
- `i18n:check` parity OK.
- Browser (local dev): desktop, mobile (375px), Arabic RTL, expand/collapse, dialog open and cancel (nothing saved, focus returned), Not configured providers.
- Independent review: 11 findings. Fixed: save-queue revision race and flicker, mailbox provider not enforced on sends, replies on off channels, agent provider not enforced at runtime, custom-report procedures unguarded, raw `agent`/`knowledge`/`agentHandoff` reads, Voice AI rule, Arabic list separators, double screen-reader announcement.

## Open / not done
- `chatWidget` was **not** made to block the live visitor widget: the flag reads "the chat widget library and its insights", and blocking it would switch off the core chat. Decide if it should.
- The server still accepts enabling an integration with no server keys (the UI blocks it).
- `next build` not run here: the sandbox only has macOS-native binaries for it.
