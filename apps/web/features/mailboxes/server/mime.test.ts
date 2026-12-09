import assert from "node:assert/strict";
import test from "node:test";
import {
  composeRawEmail,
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
