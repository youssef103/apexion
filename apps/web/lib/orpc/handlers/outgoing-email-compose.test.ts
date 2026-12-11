import assert from "node:assert/strict";
import test from "node:test";
import {
  EMAIL_RECIPIENT_LIMIT,
  sendBulkMessageInputSchema,
  startEmailConversationInputSchema,
} from "@systemcraft/shared";
import { z } from "zod";
import {
  composeOutgoingEmail,
  normalizeRecipients,
  storedEmailDetails,
} from "./outgoing-email-compose.ts";

const merge = {
  contact: {
    name: "Dana Lee",
    emails: [{ value: "dana@example.com" }],
    companyName: 'Acme <img src=x onerror="alert(1)"> & Co',
  },
  customValues: [
    { key: "office.phone", value: "+1 555 0100" },
    { key: "site.link", value: "javascript:alert(1)" },
  ],
};

const base = { contactId: "7d4a3f4e-5a5e-4c8a-9d5b-1f4f3c3b9a10", subject: "Hello" };

test("merge values are escaped in the HTML and cannot add markup", () => {
  const composed = composeOutgoingEmail(
    {
      subject: "Hi {{contact.first_name}}",
      body: "",
      bodyHtml:
        "<p>Hi {{contact.first_name}} at {{contact.company}}</p><p>{{contact.phone | <script>x</script>}}</p>",
    },
    merge,
    "dana@example.com",
  );
  assert.equal(composed.subject, "Hi Dana");
  assert.ok(composed.bodyHtml);
  assert.doesNotMatch(composed.bodyHtml, /<(?:img|script)|<[^>]*onerror/);
  assert.match(composed.bodyHtml, /Hi Dana at Acme &lt;img/);
  assert.match(composed.body, /^Hi Dana at Acme <img src=x onerror="alert\(1\)"> & Co/);
});

test("a merge value in a link is encoded and a javascript: link is dropped", () => {
  const composed = composeOutgoingEmail(
    {
      body: "",
      bodyHtml:
        '<p><a href="{{custom_values.site.link}}">Open</a> <a href="https://acme.test/?q={{contact.company}}">Go</a></p>',
    },
    merge,
    "dana@example.com",
  );
  assert.ok(composed.bodyHtml);
  assert.doesNotMatch(composed.bodyHtml, /javascript/i);
  assert.match(composed.bodyHtml, /<p>Open <a href="https:\/\/acme\.test\/\?q=Acme%20/);
  assert.doesNotMatch(composed.bodyHtml, /href="https:\/\/acme\.test\/\?q=[^"]*[<>' ]/);
});

test("a plain email has no HTML and keeps the old text path", () => {
  const composed = composeOutgoingEmail(
    { subject: "Hi", body: "Call {{custom_values.office.phone}}" },
    merge,
    "dana@example.com",
  );
  assert.equal(composed.bodyHtml, null);
  assert.equal(composed.body, "Call +1 555 0100");
  assert.equal(storedEmailDetails(composed), undefined);
});

test("html that sanitizes to nothing falls back to the text body", () => {
  const composed = composeOutgoingEmail(
    { body: "Hello", bodyHtml: "<script>x</script><p></p>" },
    merge,
    "dana@example.com",
  );
  assert.equal(composed.bodyHtml, null);
  assert.equal(composed.body, "Hello");
});

test("the stored details carry the html, recipients and sender name", () => {
  const composed = composeOutgoingEmail(
    {
      body: "",
      bodyHtml: "<p>Hi</p>",
      cc: ["Boss@Example.com"],
      bcc: ["audit@example.com"],
      fromName: "Acme Support",
    },
    merge,
    "dana@example.com",
  );
  assert.deepEqual(storedEmailDetails(composed), {
    bodyHtml: "<p>Hi</p>",
    cc: ["boss@example.com"],
    bcc: ["audit@example.com"],
    fromName: "Acme Support",
  });
  assert.equal(composed.body, "Hi");
});

test("recipients are lowercased, listed once and never repeat To or Cc", () => {
  assert.deepEqual(
    normalizeRecipients(["A@x.test", "a@x.test", "dana@example.com", "b@x.test"], [
      "dana@example.com",
    ]),
    ["a@x.test", "b@x.test"],
  );
  const composed = composeOutgoingEmail(
    { body: "Hi", cc: ["a@x.test"], bcc: ["a@x.test", "c@x.test"] },
    merge,
    "dana@example.com",
  );
  assert.deepEqual(composed.bcc, ["c@x.test"]);
});

test("the server refuses bad addresses, too many recipients and header breaks", () => {
  assert.throws(() => normalizeRecipients(["not-an-address"], []));
  assert.throws(() => normalizeRecipients(["a@x.test\r\nBcc: evil@x.test"], []));
  assert.throws(() =>
    normalizeRecipients(
      Array.from({ length: EMAIL_RECIPIENT_LIMIT + 1 }, (_, i) => `u${i}@x.test`),
      [],
    ),
  );
  assert.throws(() =>
    composeOutgoingEmail({ body: "Hi", fromName: "Acme\r\nBcc: evil@x.test" }, merge, "d@x.test"),
  );
});

test("a merge value cannot put a line break in the subject", () => {
  const composed = composeOutgoingEmail(
    { subject: "Re: {{contact.company}}", body: "Hi" },
    { contact: { name: "Dana", emails: [], companyName: "Acme\r\nBcc: evil@x.test" } },
    "d@x.test",
  );
  assert.doesNotMatch(composed.subject ?? "", /[\r\n]/);
});

test("the contract refuses header injection in subject, cc, bcc and fromName", () => {
  const reject = (extra: Record<string, unknown>) =>
    assert.equal(
      startEmailConversationInputSchema.safeParse({ ...base, body: "Hi", ...extra }).success,
      false,
      JSON.stringify(extra),
    );
  reject({ subject: "Hi\r\nBcc: evil@x.test" });
  reject({ subject: "Hi\nBcc: evil@x.test" });
  reject({ cc: ["a@x.test\r\nBcc: evil@x.test"] });
  reject({ bcc: ["a@x.test\nevil@x.test"] });
  reject({ cc: ["nope"] });
  reject({ fromName: "Acme\r\nBcc: evil@x.test" });
  reject({ fromName: "Acme <evil@x.test>" });
  reject({ fromName: "" });
  reject({ cc: Array.from({ length: EMAIL_RECIPIENT_LIMIT + 1 }, (_, i) => `u${i}@x.test`) });
  reject({ body: "", bodyHtml: "  " });
});

test("the contract accepts a rich email and normalizes addresses", () => {
  const parsed = startEmailConversationInputSchema.parse({
    ...base,
    body: "",
    bodyHtml: "<p>Hi</p>",
    cc: [" Boss@Example.com "],
    bcc: Array.from({ length: EMAIL_RECIPIENT_LIMIT }, (_, i) => `u${i}@x.test`),
    fromName: "Acme Support",
  });
  assert.deepEqual(parsed.cc, ["boss@example.com"]);
  assert.equal(parsed.bcc?.length, EMAIL_RECIPIENT_LIMIT);
});

test("bulk email takes html and a sender name but not Cc or Bcc", () => {
  const input = {
    contactIds: [base.contactId],
    channel: "email",
    subject: "Hi",
    body: "",
    bodyHtml: "<p>Hi</p>",
    fromName: "Acme",
  };
  assert.equal(sendBulkMessageInputSchema.safeParse(input).success, true);
  const parsed = z.looseObject({}).parse(
    sendBulkMessageInputSchema.parse({ ...input, cc: ["a@x.test"] }),
  );
  assert.equal("cc" in parsed, false);
  assert.equal(
    sendBulkMessageInputSchema.safeParse({ ...input, channel: "sms", subject: undefined }).success,
    false,
  );
  assert.equal(
    sendBulkMessageInputSchema.safeParse({ ...input, subject: "Hi\r\nBcc: x@y.test" }).success,
    false,
  );
});
