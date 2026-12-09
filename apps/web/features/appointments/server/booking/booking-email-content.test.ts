import assert from "node:assert/strict";
import test from "node:test";
import {
  bookingEmailSubject,
  bookingEmailText,
  bookingIcs,
} from "./booking-email-content.ts";

const facts = {
  appointmentId: "0193d0c4-2222-7000-8000-000000000002",
  businessName: "Acme, Inc.",
  visitorName: "Ada",
  typeTitle: "Intro call",
  startAt: "2026-12-10T09:00:00Z",
  endAt: "2026-12-10T09:30:00Z",
  timeZone: "Europe/Stockholm",
  meetLink: "https://meet.google.com/abc-defg-hij",
  location: null,
  manageUrl: "https://app.example.com/booking?token=t",
};

test("the confirmation names the time in the schedule's time zone", () => {
  assert.equal(
    bookingEmailSubject("confirmation", facts),
    "Confirmed: Intro call with Acme, Inc.",
  );
  const text = bookingEmailText("confirmation", facts);
  assert.match(text, /10:00/);
  assert.match(text, /Europe\/Stockholm/);
  assert.match(text, /Join: https:\/\/meet\.google\.com/);
  assert.match(text, /change or cancel\? https:\/\/app\.example\.com/);
});

test("a cancellation carries no manage link or join link", () => {
  const text = bookingEmailText("cancellation", facts);
  assert.doesNotMatch(text, /booking\?token/);
  assert.doesNotMatch(text, /meet\.google/);
});

test("an unknown time zone falls back to UTC instead of throwing", () => {
  assert.match(
    bookingEmailText("reminder", { ...facts, timeZone: "Mars/Base" }),
    /UTC/,
  );
});

test("the calendar file is a PUBLISH event with escaped text and CRLF lines", () => {
  const ics = bookingIcs(facts, 1, new Date("2026-12-01T00:00:00Z"));
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /\r\nMETHOD:PUBLISH\r\n/);
  assert.match(ics, /\r\nDTSTART:20261210T090000Z\r\n/);
  assert.match(ics, /\r\nSEQUENCE:1\r\n/);
  assert.match(ics, /SUMMARY:Intro call with Acme\\, Inc\./);
  assert.ok(ics.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
});
