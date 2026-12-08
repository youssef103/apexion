# Appointments redesign audit — 2026-12-08

| Area                             | Status  | Result                                                                                                                                                                                                     |
| -------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Appointments dashboard           | DONE    | Gave Schedule the wider column and grouped Next up, Calendars, Booking schedule, and Blocked-off time in the side column. Month opens by default (PRD B-8).                                                |
| Day and Week                     | DONE    | Added an hourly grid, calendar-colored appointment blocks, and a live current-time line in the schedule's time zone. The line appears only in a period containing today and advances at minute boundaries. |
| Calendar management              | DONE    | Aligned provider cards and the connected-calendars list with the reference; kept the calendar settings panel, booking hours, appointment type assignments, and widget link.                                |
| Add a calendar                   | DONE    | Used a wider, scrollable provider and calendar picker with design-system checkboxes, selection feedback, and recovery for discovery errors. Google remains the supported provider.                         |
| Signed-in workspace verification | BLOCKED | The local sign-in rejected the supplied credentials. The browser checks rendered the actual feature components with fixture data; live Google OAuth and workspace writes were not exercised.               |

## Verification

- Chromium, desktop dark and narrow light: switched between List, Day, Week, and Month, moved periods, selected a date, opened and dismissed the cancellation dialog, and filtered by calendar (PRD manual check 39).
- Verified the current-time line appeared only when the period included today. A simulated one-minute advance changed the time from 11:09 to 11:10 in Europe/Stockholm and moved the line down.
- Switched the calendar detail panel, opened both picker steps, selected calendars using the pointer and keyboard, checked the read-only restriction and selection count, and verified Escape returned focus to the trigger.
- `pnpm typecheck`, `pnpm i18n:check`, all 119 appointment tests, and the Impeccable detector passed.
- `pnpm lint` passed with 11 warnings in the existing generated `apps/web/public/calendar-embed.js` bundle.

## Follow-up

- **DONE:** Day and Week have a nine-hour viewport into the full day. Changing dates or views scrolls to the first configured opening, including calendar-specific hours. Closed days center on the current time of day.
- **DONE:** List shows the first meeting today or an empty message, five upcoming bookings with a labelled disclosure for the rest, and a status filter for both upcoming and past appointments.
- **DONE:** Selected-date details use the stored booking title, date, time, duration, optional notes, and visitor name and email. The avatar uses initials and the count reflects the one stored attendee. The Join meeting button uses the stored Google Meet link. Reminders, guest RSVP data, and attendee photos are not available in the appointment record.
- **DONE:** Booking schedule and Blocked-off time use compact cards and modal editors. The schedule selector supports shared and calendar-specific hours.
- **DONE:** The dashboard's collapsed sidebar scrolls vertically and opens submenu links in click- and keyboard-accessible flyouts. Expanded navigation keeps its inline submenus.
- **Verified in Chromium with fixtures:** schedule scroll positions, both List summary messages, the five-row disclosure, all status options, date details, meeting link, schedule modal and focus restoration, blocked time validation and add/remove with mocked RPC, and sidebar wheel scrolling, menu keyboard scrolling, Escape focus restoration, and expanded links.
- **DONE:** The Calendars manager header now contains the public booking link and Google Calendar disconnect action. The redundant connected-account summary is removed from this page. Chromium verified the booking URL, the narrow layout, and cancel, error, and retry states with mocked disconnect responses.
- **DONE:** Upcoming and past entries in List use the same appointment details and status styling as the selected-date view. Past appointments has a rotating chevron. Chromium verified all three statuses, the five-item preview, and keyboard expand and collapse at desktop and mobile widths.
- **DONE:** Edit schedule on the Calendars manager opens the shared booking schedule editor in place. Chromium verified same-page opening, saving with a mocked response, and focus returning to the trigger.
- **DONE:** Calendar provider labels share the Google mark, [Microsoft's Outlook icon](https://res-h3.public.cdn.office.net/assets/mail/pwa/v1/pngs/Outlook.64x64x32.png), and [Apple's Calendar icon](https://support.apple.com/guide/icloud/overview-of-apps-and-features-that-use-icloud-mm203ae070a2/icloud). ICS uses the link icon; unrecognized providers use the calendar icon. Chromium verified that the provider images load in the picker and Calendars manager. Provider availability is unchanged.
