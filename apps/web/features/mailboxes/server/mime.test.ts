import assert from "node:assert/strict";
import test from "node:test";
import {
  composeRawEmail,
  envelopeRecipients,
  htmlToPlainText,
  inboxMessageKey,
  isAutomatedEmail,
  parseRawEmail,
  stripQuotedReply,
} from "./mime.ts";

test("a composed reply parses back with its threading headers and attachment", async () => {
  const raw = await composeRawEmail(
    {
      from: { address: "support@acme.test", name: "Acme Support" },
      to: ["ada@example.com"],
      subject: "Re: Order 42",
      text: "Thanks, it's on its way.",
      inReplyTo: "<original@example.com>",
      attachments: [
        {
          filename: "booking.ics",
          content: Buffer.from("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n"),
          contentType: "text/calendar",
        },
      ],
    },
    "<fixed@acme.test>",
  );
  const text = raw.toString("utf8");
  assert.match(text, /^Message-ID: <fixed@acme\.test>/m);
  assert.match(text, /^In-Reply-To: <original@example\.com>/m);
  assert.match(text, /^References: <original@example\.com>/m);

  const parsed = await parseRawEmail(raw);
  assert.equal(parsed.from, "support@acme.test");
  assert.equal(parsed.fromName, "Acme Support");
  assert.deepEqual(parsed.to, ["ada@example.com"]);
  assert.equal(parsed.subject, "Re: Order 42");
  assert.equal(parsed.messageId, "<fixed@acme.test>");
  assert.equal(parsed.inReplyTo, "<original@example.com>");
  assert.equal(parsed.text, "Thanks, it's on its way.");
  assert.equal(parsed.attachments.length, 1);
  assert.equal(parsed.attachments[0]?.name, "booking.ics");
});

test("an HTML-only email becomes readable text", async () => {
  const raw = [
    "From: Ada <ADA@Example.com>",
    "To: support@acme.test",
    "Subject: Hello",
    "Message-ID: <m1@example.com>",
    "Content-Type: text/html; charset=utf-8",
    "",
    "<p>Hi there</p><p>Is it &amp; open?</p><style>p{}</style>",
  ].join("\r\n");
  const parsed = await parseRawEmail(raw);
  assert.equal(parsed.from, "ada@example.com");
  assert.equal(parsed.text, "Hi there\n Is it & open?");
});

test("quoted history below a reply separator is dropped", () => {
  const body = [
    "Yes, Tuesday works.",
    "",
    "On Mon, 7 Dec 2026 at 10:00, Acme <support@acme.test> wrote:",
    "> When suits you?",
  ].join("\n");
  assert.equal(stripQuotedReply(body), "Yes, Tuesday works.");
  // A message that is only a quote keeps its text rather than going empty.
  assert.equal(stripQuotedReply("> only a quote"), "> only a quote");
});

test("htmlToPlainText keeps paragraphs apart", () => {
  assert.equal(htmlToPlainText("<div>a</div><div>b</div>"), "a\n b");
});

test("mail no person wrote is recognised so it never opens a conversation", () => {
  const mailbox = "support@acme.test";
  const person = { from: "ada@example.com", headers: {} };
  assert.equal(isAutomatedEmail(person, mailbox), false);
  assert.equal(
    isAutomatedEmail({ from: "support@acme.test", headers: {} }, mailbox),
    true,
  );
  assert.equal(
    isAutomatedEmail({ from: "no-reply@shop.test", headers: {} }, mailbox),
    true,
  );
  assert.equal(
    isAutomatedEmail({ from: "MAILER-DAEMON@mx.test", headers: {} }, mailbox),
    true,
  );
  assert.equal(
    isAutomatedEmail(
      {
        from: "ada@example.com",
        headers: { "auto-submitted": "auto-replied" },
      },
      mailbox,
    ),
    true,
  );
  assert.equal(
    isAutomatedEmail(
      { from: "ada@example.com", headers: { "auto-submitted": "no" } },
      mailbox,
    ),
    false,
  );
  assert.equal(
    isAutomatedEmail(
      { from: "news@shop.test", headers: { "list-unsubscribe": "<mailto:x>" } },
      mailbox,
    ),
    true,
  );
  assert.equal(
    isAutomatedEmail(
      { from: "ada@example.com", headers: { precedence: "bulk" } },
      mailbox,
    ),
    true,
  );
  assert.equal(isAutomatedEmail({ from: "", headers: {} }, mailbox), true);
});

test("the same email in two mailboxes has one dedupe key", () => {
  assert.equal(
    inboxMessageKey({
      messageId: "<ABC@Example.com>",
      providerMessageId: "gmail:1",
    }),
    inboxMessageKey({
      messageId: "<abc@example.com>",
      providerMessageId: "outlook:2",
    }),
  );
  assert.equal(
    inboxMessageKey({ messageId: null, providerMessageId: "imap:1" }),
    "imap:1",
  );
  assert.equal(
    inboxMessageKey({ messageId: "  ", providerMessageId: "imap:2" }),
    "imap:2",
  );
});

const richEmail = {
  from: { address: "support@acme.test", name: "Acme Sales" },
  to: ["ada@example.com"],
  cc: ["boss@example.com"],
  bcc: ["audit@example.com"],
  subject: "Hello",
  text: "Hi Ada\n\n- One",
  html: '<div dir="auto"><p>Hi <strong>Ada</strong></p><ul><li>One</li></ul></div>',
};

test("a rich email is multipart with a text and an html alternative, Cc and a sender name", async () => {
  const raw = await composeRawEmail(richEmail, "<rich@acme.test>");
  const source = raw.toString("utf8");
  assert.match(source, /^Content-Type: multipart\/alternative/m);
  assert.match(source, /^Content-Type: text\/plain/m);
  assert.match(source, /^Content-Type: text\/html/m);
  assert.match(source, /^Cc: boss@example\.com/m);
  assert.match(source, /^From: "?Acme Sales"? <support@acme\.test>/m);
  assert.doesNotMatch(source, /audit@example\.com/);

  const parsed = await parseRawEmail(raw);
  assert.equal(parsed.fromName, "Acme Sales");
  assert.deepEqual(parsed.to, ["ada@example.com", "boss@example.com"]);
  assert.match(parsed.text, /Hi Ada/);
});

test("Bcc stays out of the bytes unless the provider reads it from the header", async () => {
  const hidden = (await composeRawEmail(richEmail)).toString("utf8");
  assert.doesNotMatch(hidden, /^Bcc:/im);
  const kept = (await composeRawEmail(richEmail, undefined, { keepBcc: true })).toString("utf8");
  assert.match(kept, /^Bcc: audit@example\.com/m);
});

test("every Cc and Bcc address is in the envelope", () => {
  assert.deepEqual(envelopeRecipients(richEmail), [
    "ada@example.com",
    "boss@example.com",
    "audit@example.com",
  ]);
  assert.deepEqual(
    envelopeRecipients({ from: richEmail.from, to: ["a@x.test"], subject: "s", text: "t" }),
    ["a@x.test"],
  );
});

test("an old plain-text email is still a single text/plain message", async () => {
  const source = (
    await composeRawEmail({
      from: { address: "support@acme.test", name: null },
      to: ["ada@example.com"],
      subject: "Re: Order",
      text: "Thanks",
    })
  ).toString("utf8");
  assert.doesNotMatch(source, /multipart\/alternative|text\/html/);
  assert.doesNotMatch(source, /^(Cc|Bcc):/im);
  assert.match(source, /^Content-Type: text\/plain/m);
});
