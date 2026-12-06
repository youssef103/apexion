import assert from "node:assert/strict";
import test from "node:test";
import {
  twimlSayAndGather,
  twimlSayAndHangUp,
  twimlSayThen,
} from "./twilio-adapter.ts";

test("hang-up TwiML says the message then hangs up", () => {
  const xml = twimlSayAndHangUp("Goodbye.");
  assert.match(xml, /<Say>Goodbye\.<\/Say>/);
  assert.match(xml, /<Hangup\/>/);
});

test("gather TwiML omits Say when there is no text", () => {
  const xml = twimlSayAndGather({
    text: "",
    url: "https://example.com/hook",
    language: "en-US",
  });
  assert.doesNotMatch(xml, /<Say/);
  assert.match(xml, /<Gather[^>]*action="https:\/\/example\.com\/hook"/);
});

test("handoff replies dial the number and do not gather", () => {
  const xml = twimlSayThen({
    text: "One moment.",
    language: "es-ES",
    then: { kind: "dial", number: "+15550100" },
  });
  assert.match(xml, /<Dial>\+15550100<\/Dial>/);
  assert.doesNotMatch(xml, /<Gather/);
});
