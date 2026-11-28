import assert from "node:assert/strict";
import test from "node:test";
import {
  calendarDates,
  calendarPeriodLabel,
  moveCalendarAnchor,
  dateKeyAtInstant,
} from "./calendar.ts";

test("calendar day keys use the workspace time zone", () => {
  assert.equal(
    dateKeyAtInstant("2026-11-17T00:30:00Z", "America/Los_Angeles"),
    "2026-11-16",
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
