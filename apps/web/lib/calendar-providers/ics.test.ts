import assert from "node:assert/strict";
import test from "node:test";
import {
  IcsUnsupportedError,
  icsBusyIntervals,
  icsCalendarName,
  looksLikeIcs,
} from "./ics.ts";

const wrap = (body: string, head = "") =>
  `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${head}${body}END:VCALENDAR\r\n`;

const ev = (lines: string[]) =>
  `BEGIN:VEVENT\r\n${lines.join("\r\n")}\r\nEND:VEVENT\r\n`;

const WINDOW = ["2026-12-07T00:00:00Z", "2026-12-21T00:00:00Z"] as const;

test("a timed UTC event becomes one busy interval", () => {
  const ics = wrap(
    ev([
      "UID:a",
      "DTSTART:20261209T100000Z",
      "DTEND:20261209T120000Z",
      "SUMMARY:Workshop",
    ]),
  );
  assert.deepEqual(icsBusyIntervals(ics, ...WINDOW), [
    { start: "2026-12-09T10:00:00Z", end: "2026-12-09T12:00:00Z" },
  ]);
});

test("TZID times are converted, including Windows zone names", () => {
  const ics = wrap(
    ev([
      "UID:a",
      "DTSTART;TZID=Europe/Stockholm:20261209T100000",
      "DTEND;TZID=Europe/Stockholm:20261209T110000",
    ]) +
      ev([
        "UID:b",
        "DTSTART;TZID=W. Europe Standard Time:20261209T140000",
        "DTEND;TZID=W. Europe Standard Time:20261209T150000",
      ]),
  );
  assert.deepEqual(icsBusyIntervals(ics, ...WINDOW), [
    { start: "2026-12-09T09:00:00Z", end: "2026-12-09T10:00:00Z" },
    { start: "2026-12-09T13:00:00Z", end: "2026-12-09T14:00:00Z" },
  ]);
});

test("free, cancelled and out-of-window events do not block", () => {
  const ics = wrap(
    ev([
      "UID:a",
      "DTSTART:20261209T100000Z",
      "DTEND:20261209T110000Z",
      "TRANSP:TRANSPARENT",
    ]) +
      ev([
        "UID:b",
        "DTSTART:20261210T100000Z",
        "DTEND:20261210T110000Z",
        "STATUS:CANCELLED",
      ]) +
      ev(["UID:c", "DTSTART:20270101T100000Z", "DTEND:20270101T110000Z"]),
  );
  assert.deepEqual(icsBusyIntervals(ics, ...WINDOW), []);
});

test("a weekly rule with COUNT, EXDATE and an exception", () => {
  const ics = wrap(
    ev([
      "UID:w",
      "DTSTART:20261207T090000Z",
      "DTEND:20261207T100000Z",
      "RRULE:FREQ=WEEKLY;COUNT=3",
      "EXDATE:20261214T090000Z",
    ]) +
      ev([
        "UID:w",
        "RECURRENCE-ID:20261221T090000Z",
        "DTSTART:20261221T150000Z",
        "DTEND:20261221T160000Z",
      ]),
  );
  // Third instance (21 Dec) was moved to 15:00; 14 Dec is excluded.
  assert.deepEqual(
    icsBusyIntervals(ics, "2026-12-07T00:00:00Z", "2026-12-23T00:00:00Z"),
    [
      { start: "2026-12-07T09:00:00Z", end: "2026-12-07T10:00:00Z" },
      { start: "2026-12-21T15:00:00Z", end: "2026-12-21T16:00:00Z" },
    ],
  );
});

test("weekly BYDAY and a daily rule with UNTIL expand inside the window", () => {
  const ics = wrap(
    ev([
      "UID:a",
      "DTSTART:20261207T080000Z",
      "DTEND:20261207T083000Z",
      "RRULE:FREQ=WEEKLY;BYDAY=MO,WE",
    ]) +
      ev([
        "UID:b",
        "DTSTART:20261208T120000Z",
        "DTEND:20261208T123000Z",
        "RRULE:FREQ=DAILY;UNTIL=20261210T235959Z",
      ]),
  );
  const starts = icsBusyIntervals(
    ics,
    "2026-12-07T00:00:00Z",
    "2026-12-15T00:00:00Z",
  )
    .map((i) => i.start)
    .sort();
  assert.deepEqual(starts, [
    "2026-12-07T08:00:00Z",
    "2026-12-08T12:00:00Z",
    "2026-12-09T08:00:00Z",
    "2026-12-09T12:00:00Z",
    "2026-12-10T12:00:00Z",
    "2026-12-14T08:00:00Z",
  ]);
});

test("monthly ordinal weekday and yearly rules", () => {
  const ics = wrap(
    ev([
      "UID:m",
      "DTSTART:20261203T100000Z",
      "DTEND:20261203T110000Z",
      "RRULE:FREQ=MONTHLY;BYDAY=1TH",
    ]) +
      ev([
        "UID:y",
        "DTSTART:20251224T000000Z",
        "DTEND:20251224T010000Z",
        "RRULE:FREQ=YEARLY",
      ]),
  );
  const starts = icsBusyIntervals(
    ics,
    "2026-12-01T00:00:00Z",
    "2027-01-31T00:00:00Z",
  )
    .map((i) => i.start)
    .sort();
  assert.deepEqual(starts, [
    "2026-12-03T10:00:00Z",
    "2026-12-24T00:00:00Z",
    "2027-01-07T10:00:00Z",
  ]);
});

test("all-day events block the whole day in the feed's zone", () => {
  const ics = wrap(
    ev(["UID:d", "DTSTART;VALUE=DATE:20261209", "DTEND;VALUE=DATE:20261210"]),
    "X-WR-TIMEZONE:Europe/Stockholm\r\n",
  );
  assert.deepEqual(icsBusyIntervals(ics, ...WINDOW), [
    { start: "2026-12-08T23:00:00Z", end: "2026-12-09T23:00:00Z" },
  ]);
});

test("folded lines, junk and feed helpers are tolerated", () => {
  const ics = wrap(
    "X-WR-CALNAME:Team\r\n" +
      ev([
        "UID:a",
        "DTSTART:20261209T100000Z",
        "DTEND:20261209T1",
        " 10000Z",
        "SUMMARY:x",
      ]) +
      "BEGIN:VEVENT\r\nDTSTART:nonsense\r\nEND:VEVENT\r\n",
  );
  assert.equal(icsBusyIntervals(ics, ...WINDOW).length, 1);
  assert.equal(icsCalendarName(ics), "Team");
  assert.ok(looksLikeIcs(ics));
  assert.ok(!looksLikeIcs("<html></html>"));
});

test("an old open-ended daily series still blocks today", () => {
  const ics = wrap(
    ev([
      "UID:old",
      "DTSTART:20100101T090000Z",
      "DTEND:20100101T100000Z",
      "RRULE:FREQ=DAILY",
    ]),
  );
  assert.deepEqual(
    icsBusyIntervals(ics, "2026-12-09T00:00:00Z", "2026-12-10T00:00:00Z"),
    [{ start: "2026-12-09T09:00:00Z", end: "2026-12-09T10:00:00Z" }],
  );
  const weekly = wrap(
    ev([
      "UID:w",
      "DTSTART:20100104T090000Z",
      "DTEND:20100104T100000Z",
      "RRULE:FREQ=WEEKLY;INTERVAL=2",
    ]),
  );
  const found = icsBusyIntervals(
    weekly,
    "2026-12-01T00:00:00Z",
    "2027-01-01T00:00:00Z",
  );
  assert.ok(
    found.length >= 2 && found.every((i) => i.start.endsWith("T09:00:00Z")),
  );
});

test("feeds the reader can't place fail closed instead of reading as free", () => {
  const bad = (lines: string[]) =>
    wrap(
      ev([
        "UID:x",
        "DTSTART:20261209T100000Z",
        "DTEND:20261209T110000Z",
        ...lines,
      ]),
    );
  assert.throws(
    () => icsBusyIntervals(bad(["RRULE:FREQ=HOURLY"]), ...WINDOW),
    IcsUnsupportedError,
  );
  assert.throws(
    () =>
      icsBusyIntervals(
        bad(["RRULE:FREQ=MONTHLY;BYSETPOS=-1;BYDAY=MO"]),
        ...WINDOW,
      ),
    IcsUnsupportedError,
  );
  assert.throws(
    () =>
      icsBusyIntervals(
        wrap(
          ev([
            "UID:z",
            "DTSTART;TZID=Mars/Olympus:20261209T100000",
            "DTEND;TZID=Mars/Olympus:20261209T110000",
          ]),
        ),
        ...WINDOW,
      ),
    IcsUnsupportedError,
  );
});
