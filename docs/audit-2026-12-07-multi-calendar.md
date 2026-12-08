# Audit 2026-12-07: Multi-calendar appointments and Sites booking block

Branch: `feat/calendar-widget`. Status values: TODO, IN_PROGRESS, DONE, BLOCKED.

## Checklist

| Item | Status |
| --- | --- |
| `WorkspaceCalendar` model, migration `20261207T2021_workspace_calendars` | DONE (applied) |
| `Appointment.calendarExternalId`, `AppointmentType.calendarId`, `read_only` column, migration `20261207T2058_appointment_type_calendar` | DONE (owner must apply) |
| oRPC `workspaceCalendars` (list, discover, add, update, remove), gated by `settings.manage` | DONE |
| Google calendar discovery (`calendar.calendarlist.readonly`, optional scope) | DONE (existing connections reconnect once) |
| Booking routing: type calendar, else default; read-only fallback | DONE |
| Busy-time union over `blocksBusy` calendars, fail-closed | DONE |
| Disconnect clears workspace calendars | DONE |
| Appointments page redesign (board layout), `/dashboard/appointments/calendars` | DONE (browser re-check pending migration) |
| Sites `booking` block: builder, preview, publish render, CSP `frame-src` | DONE |
| Per-calendar booking hours | TODO (out of scope this round) |
| Outlook, iCloud, ICS providers | BLOCKED (no implementations; UI shows "Coming soon") |
| Independent review (opus; tenant isolation and correctness lenses) | DONE |

## What changed and why

- Calendars are layered on the existing single Google connection: `WorkspaceCalendar` rows hold roles (show in schedule, block busy, default for bookings, read-only). The overlap check stays workspace-wide.
- A null `calendarExternalId` on an appointment means the legacy "primary" calendar, so existing data keeps working.
- The Sites `booking` block stores only `settings.widgetId`. The published page renders the inline widget loader with the snapshot nonce, only for a UUID-shaped id. `snapshotCsp` gains `frame-src <app origin>` (from `NEXT_PUBLIC_APP_URL`); script-src stays nonce-only.

## Review findings

Tenant isolation: no issues found. Every `WorkspaceCalendar` query is scoped by `workspaceId` from context, type calendars are validated against the workspace, `add` only accepts ids Google returns, and the CSP adds only `frame-src <app origin>`.

Necessary fixes (verified in code; all DONE):

1. The slot picker and the booking check used different calendars for busy time. Both now use the type's resolved calendar.
2. A type pointing at a removed calendar could not be saved. The calendar is now validated only when the owner changes it.
3. Reconnecting with a different Google account kept the old account's calendar rows. They are now cleared when the verified account changes.
4. Removing the default could promote a read-only calendar. Promotion now picks the oldest non-read-only calendar.
5. `update` could save a rename and then reject `isDefault` on a read-only calendar. The check now runs before any write.

Open recommendations (not fixed):

- TODO: the seeded legacy row uses id "primary" while Google lists the primary calendar by email, so the same calendar can be added twice.
- TODO: nothing guarantees a single default calendar (no partial unique index or transaction).
- TODO: `WorkspaceCalendarNotFoundError` is not declared in `appointmentTypeErrors` and shares NOT_FOUND with the type error.
- TODO: publish does not check a booking block's widget belongs to the site's workspace (the widget is public; no data exposed).

## Tests run

- Node tests: 181 pass across `features/appointments` and `lib/google-calendar`; `lib/sites/snapshot.test.ts` and `components/sites` pass (new booking-block, CSP and block-list tests).
- ESLint clean on the touched areas. i18n parity OK (en, ar, 6229 keys).
- `tsc`: clean except a stale generated-route error for `/dashboard/appointments/widgets` in `nav-main.tsx`; `pnpm typecheck` runs `next typegen` first (it could not run in the sandbox without network).

## Remaining owner steps

`pnpm db:migrate`, reconnect Google once, apply `calendar-widget-proxy.patch` and run `pnpm embed:build`. A booking widget must list the site's domain in its allowed domains to render on a Site.

## Addendum: board redesign and per-calendar hours (same day)

| Item | Status |
| --- | --- |
| Calendars page: header action, provider cards with actions, connected list plus inline detail panel | DONE |
| Appointments page: stat subtext; add-calendar dialogs match the board | DONE |
| Per-calendar booking hours (`workspace_calendars.booking_settings`, migration `20261207T2225_workspace_calendar_hours`) | DONE (owner must apply) |
| Appointment types assignable from the calendar panel | DONE (one calendar per type) |
| Colors beside calendars in the choose list | BLOCKED (Google gives no color before a calendar is added) |

- A calendar with its own hours replaces the shared schedule, booking window and notice for types that book into it (picker, booking and reschedule checks). Invalid stored hours fall back to the shared schedule.
- Tests: new schema test; 119 appointments tests pass; lint and typecheck clean.
- Not verified in a browser: saving custom hours (needs the migration applied) and the wide two-column layout.

## Addendum 2026-12-08: Outlook, iCloud and calendar links

New providers share one connection store (`calendar_provider_connections`, credentials AES-GCM sealed with the same key as Google) and a composite `calendarForWorkspace` that reads busy time from each calendar's own provider and fails closed when any of them can't answer.

| Provider | Connect | Busy time | Bookings |
| --- | --- | --- | --- |
| Microsoft Outlook | OAuth (`/auth/microsoft-calendar/start`, PKCE + sealed state cookie), Graph `Calendars.ReadWrite` | `calendarView` (recurrences expanded server side); free and working-elsewhere don't block | Yes; Teams link requested for remote types (work/school accounts only, otherwise the booking is cancelled the same way as a failed Meet) |
| Apple iCloud | Apple ID + app-specific password, CalDAV discovery; only `*.icloud.com` hosts are called | `calendar-query` with time-range, parsed by the shared ICS reader | Yes, no conferencing: a remote (Meet-style) type on an iCloud calendar is cancelled as "conference failed" |
| Calendar link (ICS) | Public https/webcal URL, fetched through the SSRF-safe fetcher (public IPs only, every redirect re-resolved, size and time capped) | ICS reader: time zones (incl. Windows names), RRULE (daily/weekly/monthly/yearly, BYDAY, COUNT, UNTIL), EXDATE, exceptions, all-day, TRANSP and CANCELLED | Never: read-only |

Behaviour worth knowing:
- Any provider failure while computing busy time fails the whole lookup. A broken ICS link or an expired Outlook sign-in therefore blocks new bookings until fixed (the Calendars page shows the account as needing sign-in again). Safer than offering a slot that may be taken.
- Disconnecting Google now only removes Google's calendar rows (it used to remove every row). Disconnecting another account removes its calendars (FK cascade).
- The first calendar that can hold bookings becomes the default; a read-only calendar never does.
- ICS limitations: unsupported RRULE parts (BYSETPOS, BYWEEKNO, BYHOUR) are treated as plain rules, so such events may be under-blocked; very large feeds (>5 MB) are rejected.

Owner steps: apply migration `20261208T1118_calendar_provider_connections` (plus the two earlier ones if not yet applied), set `MICROSOFT_OAUTH_CLIENT_ID`, `MICROSOFT_OAUTH_CLIENT_SECRET`, `MICROSOFT_OAUTH_REDIRECT_URI` (`<app>/auth/microsoft-calendar/callback`; register the same URI in Azure with Calendars.ReadWrite, User.Read, offline_access), then `pnpm embed:build` and restart the dev server.

Not verified here: the migration against a live database, the Microsoft sign-in round trip (needs Azure credentials) and the iCloud CalDAV exchange against Apple's servers; all three are covered by unit tests with faked servers only.

### Independent review of the new providers (fixed)
Old open-ended ICS series now fast-forward to the booking window; unsupported recurrence rules, unknown time zones and oversized feeds fail closed; a private ICS link is stored only as a hash in the clear (the URL itself stays sealed); a calendar that is gone no longer falls back to Google for cancel/reschedule; disconnecting an account or Google promotes a new default; iCloud empty If-Match and CR/LF injection fixed; Graph paging stays on graph.microsoft.com and unreadable events fail closed; ICS feed cache cut to 5 s; adding a link over the 20-calendar limit is refused before a connection is saved.

Still open: mid-call sign-in rejections (Outlook/iCloud) are not yet recorded as "needs sign-in again" in the UI; only the first Outlook account is shown in the Add dialog; VTIMEZONE blocks are not read (only IANA and common Windows names); a remote (Meet-style) appointment type on an iCloud calendar is cancelled rather than refused at save time.

## Review fixes: widget, Sites and data model (2026-12-08)

- Sites: booking blocks render only for widgets that exist in the workspace; templates strip the widget id.
- Widget server: per-widget calendar honoured, install marked on first config read, public read rate limit, result fields follow the widget's feature toggles, `calendarId` validated as a writable workspace calendar.
- Data: corrupt per-calendar hours fail closed; one default calendar is enforced in code; `appointment_types.calendar_id` gets an FK (`ON DELETE SET NULL`, migration `20261208T1342`); calendars with upcoming appointments cannot be removed or disconnected.
- UI: appointments on an unknown calendar show a neutral chip; the busy toggle is locked when bookings use the calendar; hours radios revert on failed save and are labelled; colour swatches and the domain hint are localized.

Closed afterwards (migration `20261208T1413_calendar_widget_fk_default_index`): partial unique index so a workspace has at most one default calendar (`setDefaultWorkspaceCalendar` now clears then sets in one transaction; a racing add retries as a non-default); `calendar_widgets.calendar_id` is now `uuid` with an FK to `workspace_calendars` (`ON DELETE SET NULL`; non-UUID and dangling values are nulled first). The `typeStep` toggle is a real display option (off books the first type) and its hint says so. The widget install section warns when no domain is added. Tests added for the frame CSP (`frame-csp.ts`), the loader's message filter (`acceptFrameMessage`) and the autosave queue (`autosave-queue.ts`).
