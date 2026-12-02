import assert from "node:assert/strict";
import test from "node:test";
import { findContactMatches } from "./contact-match.ts";

const contacts = [
  {
    id: "a",
    name: "Sara Ali",
    emails: [{ value: "Sara@Example.com" }],
    phones: [{ value: "+20 100 123 4567" }],
  },
  {
    id: "b",
    name: "Omar Hassan",
    emails: [{ value: "omar@example.com" }],
    phones: [{ value: "0100 987 6543" }],
  },
  {
    id: "c",
    name: "No details",
    emails: [],
    phones: [],
  },
];

test("matches an email regardless of case and spacing", () => {
  const matches = findContactMatches(contacts, {
    email: "  sara@example.COM ",
    phone: null,
  });
  assert.deepEqual(
    matches.map((contact) => contact.id),
    ["a"],
  );
});

test("matches a phone despite a country code or formatting", () => {
  const matches = findContactMatches(contacts, {
    email: null,
    phone: "1001234567",
  });
  assert.deepEqual(
    matches.map((contact) => contact.id),
    ["a"],
  );
});

test("matches on either email or phone", () => {
  const matches = findContactMatches(contacts, {
    email: "omar@example.com",
    phone: "01001234567",
  });
  assert.deepEqual(
    matches.map((contact) => contact.id),
    ["a", "b"],
  );
});

test("no details never match a contact", () => {
  assert.deepEqual(
    findContactMatches(contacts, { email: null, phone: null }),
    [],
  );
});

test("a short phone number is not treated as a match key", () => {
  assert.deepEqual(
    findContactMatches(
      [{ emails: [], phones: [{ value: "123456" }] }],
      { email: null, phone: "123456" },
    ),
    [],
  );
});
