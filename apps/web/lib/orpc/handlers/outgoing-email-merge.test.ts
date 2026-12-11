import assert from "node:assert/strict";
import test from "node:test";
import { EMAIL_SUBJECT_MAX_LENGTH } from "@systemcraft/shared";
import { resolveOutgoingEmail } from "./outgoing-email-merge.ts";

const merge = {
  contact: {
    name: "Dana Lee",
    emails: [{ value: "dana@example.com" }],
    companyName: "Acme <b>",
  },
  customValues: [{ key: "office.phone", value: "+1 555 0100" }],
};

test("fills contact and workspace tokens in the subject and body", () => {
  assert.deepEqual(
    resolveOutgoingEmail(
      {
        subject: "Hi {{contact.first_name}}",
        body: "Call {{custom_values.office.phone}} about {{contact.company}}",
      },
      merge,
    ),
    {
      subject: "Hi Dana",
      body: "Call +1 555 0100 about Acme <b>",
    },
  );
});

test("a missing value becomes its fallback or nothing, unknown tokens stay", () => {
  assert.deepEqual(
    resolveOutgoingEmail(
      {
        subject: "Hello {{contact.job_title | there}}",
        body: "{{contact.job_title}}|{{contact.nope}}",
      },
      merge,
    ),
    { subject: "Hello there", body: "|{{contact.nope}}" },
  );
});

test("a value cannot smuggle in another token or a line break in the subject", () => {
  const result = resolveOutgoingEmail(
    { subject: "{{contact.company}}", body: "x" },
    {
      contact: { companyName: "A\r\nBcc: evil@example.com {{contact.email}}" },
    },
  );
  assert.equal(result.subject?.includes("\n"), false);
  assert.equal(result.subject, "A Bcc: evil@example.com {{contact.email}}");
});

test("a reply has no subject and the result is cut to the limits", () => {
  assert.equal("subject" in resolveOutgoingEmail({ body: "Hi" }, merge), false);
  const long = resolveOutgoingEmail(
    { subject: "s".repeat(EMAIL_SUBJECT_MAX_LENGTH + 50), body: "b" },
    merge,
  );
  assert.equal(long.subject?.length, EMAIL_SUBJECT_MAX_LENGTH);
});

test("text without tokens passes through trimmed", () => {
  assert.deepEqual(resolveOutgoingEmail({ body: "  plain  " }, merge), {
    body: "plain",
  });
});
