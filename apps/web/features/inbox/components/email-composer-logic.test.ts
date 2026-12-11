import assert from "node:assert/strict";
import test from "node:test";
import {
  EMAIL_RECIPIENT_LIMIT,
  EMAIL_SUBJECT_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
  buildMergeCatalog,
} from "@systemcraft/shared";
import {
  addRecipients,
  emailPayload,
  textToEditorNodes,
  canSendEmailDraft,
  checkEmailDraft,
} from "./email-composer-logic.ts";

const catalog = buildMergeCatalog({
  customFields: [],
  customValues: [{ key: "office.phone", value: "123" }],
});

function check(overrides: Partial<Parameters<typeof checkEmailDraft>[0]>) {
  return checkEmailDraft({
    mode: "new",
    subject: "Hello",
    body: "Hi there",
    hasAttachments: false,
    catalog,
    skipNamespaces: [],
    ...overrides,
  });
}

test("a complete new email can be sent", () => {
  assert.equal(canSendEmailDraft(check({})), true);
});

test("a new email needs a subject and a body, a reply only a body", () => {
  assert.deepEqual(check({ subject: "  ", body: " " }).issues, [
    "subjectRequired",
    "bodyRequired",
  ]);
  assert.equal(
    canSendEmailDraft(check({ mode: "reply", subject: "", body: "Thanks" })),
    true,
  );
});

test("an attachment alone is enough for the body", () => {
  assert.equal(
    canSendEmailDraft(check({ body: "", hasAttachments: true })),
    true,
  );
});

test("the subject and body limits are enforced", () => {
  assert.deepEqual(
    check({ subject: "a".repeat(EMAIL_SUBJECT_MAX_LENGTH + 1) }).issues,
    ["subjectTooLong"],
  );
  assert.deepEqual(check({ body: "a".repeat(MESSAGE_MAX_LENGTH + 1) }).issues, [
    "bodyTooLong",
  ]);
});

test("known tokens pass, unknown and malformed tokens block the send", () => {
  assert.equal(
    canSendEmailDraft(
      check({
        subject: "Hi {{contact.first_name | there}}",
        body: "Call {{custom_values.office.phone}}",
      }),
    ),
    true,
  );
  const bad = check({
    subject: "Hi {{contact.nope}}",
    body: "Hello {{first_name}}",
  });
  assert.deepEqual(bad.issues, ["unknownTokens"]);
  assert.deepEqual(bad.badTokens, ["{{contact.nope}}", "{{first_name}}"]);
});

test("a namespace that could not load is not judged", () => {
  const result = check({
    body: "{{custom_values.gone}}",
    skipNamespaces: ["custom_values"],
  });
  assert.equal(canSendEmailDraft(result), true);
});

test("a valid Cc, Bcc and sender name keep the draft sendable", () => {
  assert.equal(
    canSendEmailDraft(
      check({ cc: ["a@x.test"], bcc: ["b@x.test"], fromName: "Acme Sales" }),
    ),
    true,
  );
});

test("a bad address, too many recipients or an unsafe sender name block the send", () => {
  assert.deepEqual(check({ cc: ["nope"] }).issues, ["recipientsInvalid"]);
  assert.deepEqual(
    check({
      bcc: Array.from({ length: EMAIL_RECIPIENT_LIMIT + 1 }, (_, i) => `u${i}@x.test`),
    }).issues,
    ["recipientsInvalid"],
  );
  assert.deepEqual(check({ fromName: "Acme\r\nBcc: x@y.test" }).issues, [
    "fromNameInvalid",
  ]);
  assert.deepEqual(check({ fromName: "Acme <x@y.test>" }).issues, [
    "fromNameInvalid",
  ]);
  assert.deepEqual(check({ subject: "Hi\r\nBcc: x@y.test" }).issues, [
    "subjectInvalid",
  ]);
  assert.equal(canSendEmailDraft(check({ fromName: "  " })), true);
});

test("typed or pasted addresses are validated, lowercased and listed once", () => {
  assert.deepEqual(addRecipients(["a@x.test"], "B@X.test, a@x.test; c@x.test\nbad d@x.test"), {
    list: ["a@x.test", "b@x.test", "c@x.test", "d@x.test"],
    invalid: ["bad"],
    full: false,
  });
});

test("the Cc and Bcc lists stop at the limit", () => {
  const result = addRecipients(["a@x.test", "b@x.test"], "c@x.test d@x.test e@x.test", 3);
  assert.deepEqual(result.list, ["a@x.test", "b@x.test", "c@x.test"]);
  assert.equal(result.full, true);
});

test("the send payload leaves out empty extras", () => {
  const base = { subject: "S", body: "Hi", bodyHtml: "", cc: [], bcc: [], attachments: [] };
  assert.deepEqual(emailPayload(base), { body: "Hi" });
  assert.deepEqual(
    emailPayload({ ...base, bodyHtml: "<p>Hi</p>", cc: ["a@x.test"], bcc: ["b@x.test"], fromName: "Acme" }),
    { body: "Hi", bodyHtml: "<p>Hi</p>", cc: ["a@x.test"], bcc: ["b@x.test"], fromName: "Acme" },
  );
});

test("inserted text keeps its line breaks as editor nodes", () => {
  assert.deepEqual(textToEditorNodes("a\n\nb"), [
    { type: "text", text: "a" },
    { type: "hardBreak" },
    { type: "hardBreak" },
    { type: "text", text: "b" },
  ]);
  assert.deepEqual(textToEditorNodes("<b>x</b>"), [{ type: "text", text: "<b>x</b>" }]);
});
