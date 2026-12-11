import assert from "node:assert/strict";
import test from "node:test";
import {
  CRM_BULK_ACTION_LIMIT,
  sendBulkMessageInputSchema,
  setContactsCompanyInputSchema,
} from "@systemcraft/shared";
import {
  bulkMessageGate,
  summarizeBulkResults,
  type BulkMessageContact,
} from "./bulk-message.ts";

const contact: BulkMessageContact = {
  dnd: false,
  dndEmail: false,
  dndSms: false,
  emails: [{ value: "sara@example.com" }],
  phones: [{ value: "+20 100 123 4567" }],
};

test("email is ready for a contact with an address and a mailbox", () => {
  assert.deepEqual(
    bulkMessageGate({
      channel: "email",
      channelState: "ready",
      contact,
      openConversationAddress: null,
    }),
    { status: "ready" },
  );
});

test("a channel that is switched off skips everyone", () => {
  for (const channel of ["sms", "whatsapp", "email"] as const) {
    assert.deepEqual(
      bulkMessageGate({
        channel,
        channelState: "off",
        contact,
        openConversationAddress: "+201001234567",
      }),
      { status: "skipped", reason: "channelOff" },
    );
  }
});

test("a channel without an account or mailbox skips with its own reason", () => {
  assert.deepEqual(
    bulkMessageGate({
      channel: "sms",
      channelState: "notConnected",
      contact,
      openConversationAddress: null,
    }),
    { status: "skipped", reason: "channelNotConnected" },
  );
  assert.deepEqual(
    bulkMessageGate({
      channel: "email",
      channelState: "notConnected",
      contact,
      openConversationAddress: null,
    }),
    { status: "skipped", reason: "noMailbox" },
  );
});

test("Do Not Disturb blocks the matching channels only", () => {
  const all = { ...contact, dnd: true };
  const emailOnly = { ...contact, dndEmail: true };
  const smsOnly = { ...contact, dndSms: true };
  const gate = (channel: "sms" | "whatsapp" | "email", who: typeof contact) =>
    bulkMessageGate({
      channel,
      channelState: "ready",
      contact: who,
      openConversationAddress: "+201001234567",
    });
  assert.equal(gate("email", all).status, "skipped");
  assert.equal(gate("whatsapp", all).status, "skipped");
  assert.equal(gate("email", emailOnly).status, "skipped");
  assert.equal(gate("sms", emailOnly).status, "ready");
  assert.equal(gate("sms", smsOnly).status, "skipped");
  assert.equal(gate("whatsapp", smsOnly).status, "ready");
  assert.deepEqual(gate("email", emailOnly), {
    status: "skipped",
    reason: "dnd",
  });
});

test("a missing address skips the contact", () => {
  assert.deepEqual(
    bulkMessageGate({
      channel: "email",
      channelState: "ready",
      contact: { ...contact, emails: [] },
      openConversationAddress: null,
    }),
    { status: "skipped", reason: "noAddress" },
  );
  assert.deepEqual(
    bulkMessageGate({
      channel: "sms",
      channelState: "ready",
      contact: { ...contact, phones: [] },
      openConversationAddress: "",
    }),
    { status: "skipped", reason: "noAddress" },
  );
});

test("SMS and WhatsApp need an open conversation to reply in", () => {
  assert.deepEqual(
    bulkMessageGate({
      channel: "whatsapp",
      channelState: "ready",
      contact,
      openConversationAddress: null,
    }),
    { status: "skipped", reason: "noOpenConversation" },
  );
});

test("a deleted or unknown contact is skipped", () => {
  assert.deepEqual(
    bulkMessageGate({
      channel: "email",
      channelState: "ready",
      contact: null,
      openConversationAddress: null,
    }),
    { status: "skipped", reason: "notFound" },
  );
});

test("a partial failure is counted, never folded into success", () => {
  assert.deepEqual(
    summarizeBulkResults([
      { status: "done" },
      { status: "skipped" },
      { status: "failed" },
      { status: "done" },
    ]),
    { done: 2, skipped: 1, failed: 1 },
  );
});

test("bulk inputs cap the selection and reject duplicates", () => {
  const ids = Array.from(
    { length: CRM_BULK_ACTION_LIMIT + 1 },
    (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  );
  const body = { channel: "sms" as const, body: "Hello" };
  assert.equal(
    sendBulkMessageInputSchema.safeParse({ ...body, contactIds: ids }).success,
    false,
  );
  assert.equal(
    sendBulkMessageInputSchema.safeParse({
      ...body,
      contactIds: ids.slice(0, CRM_BULK_ACTION_LIMIT),
    }).success,
    true,
  );
  assert.equal(
    sendBulkMessageInputSchema.safeParse({
      ...body,
      contactIds: [ids[0], ids[0]],
    }).success,
    false,
  );
  assert.equal(
    setContactsCompanyInputSchema.safeParse({ contactIds: [], companyId: null })
      .success,
    false,
  );
});

test("an email needs a subject", () => {
  const contactIds = ["00000000-0000-4000-8000-000000000001"];
  assert.equal(
    sendBulkMessageInputSchema.safeParse({
      contactIds,
      channel: "email",
      body: "Hi",
    }).success,
    false,
  );
  assert.equal(
    sendBulkMessageInputSchema.safeParse({
      contactIds,
      channel: "email",
      subject: "Hello",
      body: "Hi",
    }).success,
    true,
  );
});
