# Audit: mailboxes (Dec 8, 2026)

Scope: the `feat/mailboxes` change (PRD section 15). Connected mailboxes for the Inbox, booking emails, the workflow "Send email" action and paced campaigns. Reviewed by two independent read-only reviewers (security and correctness lenses) after implementation; their confirmed findings are fixed below.

## Status

| Item                                                                                                                                      | Status                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Data model, migration `20261208T1701_mailboxes` (Resend channel accounts become mailboxes)                                                | DONE                                                               |
| Providers: Outlook (Graph), Google (Gmail API), IMAP+SMTP, SMTP services, Resend                                                          | DONE                                                               |
| OAuth connect for Outlook and Google (PKCE, sealed state, capability + tenant checks)                                                     | DONE                                                               |
| Inbox: folder-only, new-mail-only sync; push (Graph, Gmail Pub/Sub) plus minute sync; threading; agent switch; read-only after disconnect | DONE                                                               |
| Booking emails: confirmation (.ics), reschedule, cancellation, 24-hour reminder; per-calendar mailbox                                     | DONE                                                               |
| Workflow "Send email" action (replaces the planned catalog entry)                                                                         | DONE                                                               |
| Campaigns through a mailbox, paced under the campaign share                                                                               | DONE                                                               |
| Settings → Email services UI, calendar mailbox picker, campaign sender choice, en + ar copy                                               | DONE                                                               |
| Apply the migration to the Neon development branch                                                                                        | TODO (owner)                                                       |
| Register redirect URIs and mail permissions on the Microsoft and Google OAuth clients                                                     | TODO (owner, see `docs/mailboxes-setup.md`)                        |
| Google restricted-scope verification and CASA assessment                                                                                  | TODO (owner)                                                       |
| Deploy the `mailboxes` schedule (`pnpm functions:deploy:dev`)                                                                             | TODO (owner)                                                       |
| Browser walkthrough of the new screens against a running app                                                                              | BLOCKED here (no database or app credentials in the build sandbox) |

## Review findings and fixes

Security (P1–P3):

- **P1 OAuth connect skipped the `integrations.manage` gate and the agency tenant session.** Fixed: both mailbox OAuth routes resolve the workspace and capabilities with `resolveOwnerAccess` (the same rules as `ownerProcedure`), require `integrations.manage`, and re-check on the callback.
- **P2 a disconnected migrated Resend mailbox still received mail through the old channel account.** Fixed: the Resend webhook no longer falls back to the channel account when the address is a mailbox; disconnecting a Resend mailbox deletes the matching email channel account; the migration copies a disabled account without its credentials and doesn't make it the default.
- **P2 agent replies could loop with other auto-responders.** Fixed: agent replies carry `Auto-Submitted: auto-replied` and `X-Auto-Response-Suppress: All`; the Resend webhook now drops automated mail like the other providers.
- **P3** folder listing is back under the `integrations.manage` gate; provider error bodies are reduced to status and error code.

Correctness (P1–P3):

- **P1 a failed send kept its idempotency key, so a retried workflow step reported "already sent".** Fixed: reserving a key that only ever failed re-opens it (`ON CONFLICT … WHERE status = 'failed'`); reminders ignore failed rows.
- **P1 Gmail lost mail when more than 25 messages arrived between syncs.** Fixed: the history cursor moves only past records whose messages were all collected (test added).
- **P2 a scheduled campaign could block another campaign's queue.** Fixed: only due campaigns are claimed; a campaign whose merge fields stop resolving is failed instead of retried.
- **P3** disconnect settles affected campaigns (no stuck "sending"); reconnect keeps the webhook token so Outlook push keeps working; the one-default race uses the real index name; Gmail and Graph quota 403s no longer ask the owner to reconnect; one email cc'd to two mailboxes is stored once (dedupe on Message-ID).

## Tests and checks run

- `tsc` for shared, db, functions and web: clean.
- Tests: web 945 pass, functions 110 pass, db 49 pass, shared 271 pass and 2 fail. The two failing appointment-type schema tests fail on the base commit too and are untouched by this change.
- ESLint: no new findings. Two errors remain in files this change doesn't touch (`calendars-manager-screen.tsx` setState in effect, a deep import in `calendar-widgets.ts`).
- `pnpm i18n:check`: parity OK.
- `next build --webpack`: compiled successfully; the Turbopack build in the sandbox stops on Google Fonts (no network), unrelated to this change.
- GitNexus impact run before editing `handleInboundMessage` (CRITICAL: every inbound webhook; only optional parameters added), `deliverSavedMessage` (LOW), `outboundMessageContext` and `createMessageDelivery` (HIGH; additive return field and a new sibling function), booking lifecycle functions (LOW, `cancelOwnerAppointment` HIGH: left unchanged, emails hooked in its callers). `detect-changes` against the base: 108 files, risk critical, affected flows are the Resend webhook, booking cancel/reschedule and the new routes.

## Remaining risks and follow-ups

- Raw SQL in `packages/db/src/mailboxes.ts` (send reservation upsert, campaign claims, reminders) has no database test here; exercise it on the development branch.
- The Inbox composer doesn't yet show that a conversation is read-only before sending; the server refuses the reply with a clear message.
- Campaign mail through a mailbox has no unsubscribe handling.
- `isBlockedIp` (shared with media import) doesn't block NAT64 `64:ff9b::/96`; only relevant on NAT64 hosts.
- The default `prisma migration plan` picks a stale leaf in this repo (it reported an unrelated `calendar_widgets.calendar_id` type change); the migration was planned with `--from 9226940c…`.
