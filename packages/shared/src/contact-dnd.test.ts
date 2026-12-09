import assert from "node:assert/strict";
import test from "node:test";
import { dndBlockingField } from "./contact-dnd.ts";

const off = { dnd: false, dndEmail: false, dndSms: false };

test("each channel is blocked only by its own switch or all channels", () => {
  assert.equal(dndBlockingField(off, "email"), null);
  assert.equal(
    dndBlockingField({ ...off, dndEmail: true }, "email"),
    "dndEmail",
  );
  assert.equal(dndBlockingField({ ...off, dndEmail: true }, "sms"), null);
  assert.equal(dndBlockingField({ ...off, dndSms: true }, "sms"), "dndSms");
  assert.equal(dndBlockingField({ ...off, dndSms: true }, "whatsapp"), null);
  for (const channel of [
    "email",
    "sms",
    "whatsapp",
    "telegram",
    "messenger",
  ] as const) {
    assert.equal(
      dndBlockingField({ ...off, dnd: true }, channel),
      "dnd",
      channel,
    );
  }
});

test("all channels wins over a channel's own switch, so lifting it is one step", () => {
  assert.equal(
    dndBlockingField({ dnd: true, dndEmail: true, dndSms: true }, "email"),
    "dnd",
  );
});

test("website chat is never blocked", () => {
  assert.equal(
    dndBlockingField({ dnd: true, dndEmail: true, dndSms: true }, "widget"),
    null,
  );
});
