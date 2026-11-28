import assert from "node:assert/strict";
import test from "node:test";
import { looksLikeBookingRequest } from "./booking-intent.ts";

test("messages clearly asking to book match", () => {
  const messages = [
    "Can I book an appointment?",
    "I'd like to book a call",
    "Do you have bookings available next week?",
    "I want to schedule a meeting",
    "Can we schedule a call tomorrow?",
    "Is it possible to book a consultation?",
    "I'd like to book a consultation with you",
    "Do you offer appointments?",
    "Let's meet sometime this week",
  ];
  for (const message of messages) {
    assert.equal(looksLikeBookingRequest(message), true, message);
  }
});

test("ordinary support messages don't match", () => {
  const messages = [
    "Nice to meet you!",
    "How do I reset my password?",
    "My invoice is wrong, can you help?",
    "What are your prices?",
    "Where are you located?",
    "Where can I see the holiday schedule?",
    "I already booked an appointment, but my invoice is wrong.",
    "The demo video won't play.",
    "Can you send me the meeting notes?",
    "I need to cancel my appointment.",
    "",
  ];
  for (const message of messages) {
    assert.equal(looksLikeBookingRequest(message), false, message);
  }
});
