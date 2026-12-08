import assert from "node:assert/strict";
import test from "node:test";
import {
  calendarDates,
  calendarPeriodLabel,
  moveCalendarAnchor,
  dateKeyAtInstant,
  firstOpeningMinute,
} from "./calendar.ts";

test("calendar day keys use the workspace time zone", () => {
  assert.equal(
    dateKeyAtInstant("2026-11-17T00:30:00Z", "America/Los_Angeles"),
    "2026-11-16",
  );
});

test("the grid focuses the earliest opening on the selected day", () => {
  const schedule = {
    timezone: "Europe/Stockholm",
    intervals: [
      { day: 2, open: "13:00", close: "17:00" },
      { day: 2, open: "08:30", close: "12:00" },
    ],
  };
  assert.equal(
    firstOpeningMinute("2026-12-08", schedule.timezone, schedule),
    510,
  );
  assert.equal(
    firstOpeningMinute("2026-12-09", schedule.timezone, schedule),
    null,
  );
});

test("custom calendar hours are projected onto the displayed date", () => {
  const schedule = {
    timezone: "America/Los_Angeles",
    intervals: [
      { day: 1, open: "17:00", close: "18:00" },
      { day: 2, open: "10:00", close: "12:00" },
    ],
  };
  assert.equal(
    firstOpeningMinute("2026-12-08", "Europe/Stockholm", schedule),
    120,
  );
  assert.equal(
    firstOpeningMinute("2026-12-08", "UTC", {
      timezone: schedule.timezone,
      intervals: [{ day: 1, open: "15:30", close: "18:00" }],
    }),
    0,
  );
});

test("week view starts on Sunday and crosses year boundaries", () => {
  assert.deepEqual(calendarDates("week", "2027-01-01"), [
    "2026-12-27",
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
  ]);
});

test("month view fills complete Sunday-first weeks", () => {
  const dates = calendarDates("month", "2026-11-16");

  assert.equal(dates.length, 35);
  assert.equal(dates[0], "2026-11-01");
  assert.equal(dates.at(-1), "2026-12-05");

  const sixWeekMonth = calendarDates("month", "2026-05-15");
  assert.equal(sixWeekMonth.length, 42);
  assert.equal(sixWeekMonth[0], "2026-04-26");
  assert.equal(sixWeekMonth.at(-1), "2026-06-06");
});

test("calendar navigation advances by the selected unit", () => {
  assert.equal(moveCalendarAnchor("day", "2026-12-31", 1), "2027-01-01");
  assert.equal(moveCalendarAnchor("week", "2026-11-16", 1), "2026-11-23");
  const february = moveCalendarAnchor("month", "2026-01-31", 1, 31);
  assert.equal(february, "2026-02-28");
  assert.equal(moveCalendarAnchor("month", february, 1, 31), "2026-03-31");
});

test("calendar titles match the selected period", () => {
  assert.equal(
    calendarPeriodLabel("day", "2026-11-16"),
    "Monday, November 16, 2026",
  );
  assert.equal(calendarPeriodLabel("week", "2026-11-16"), "Nov 15–21, 2026");
  assert.equal(calendarPeriodLabel("month", "2026-11-16"), "November 2026");
});
