import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeEmailTemplateDocument,
  emailTemplatePlainText,
  emailTemplateDocumentSchema,
  encodeEmailTemplateDocument,
  renderEmailTemplateBlocks,
  stripEmailTemplateDocument,
  type EmailTemplateDocument,
} from "./marketing.ts";

const document: EmailTemplateDocument = {
  version: 1,
  blocks: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      type: "heading",
      text: "Hello & welcome",
      level: "h1",
      align: "center",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      type: "text",
      text: "First line\nSecond line",
      align: "left",
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      type: "button",
      label: "Shop now",
      url: "https://example.com/shop?a=1&b=2",
      align: "center",
    },
    {
      id: "44444444-4444-4444-8444-444444444444",
      type: "image",
      url: "javascript:alert(1)",
      alt: "Banner",
      width: 100,
      align: "center",
    },
    { id: "55555555-5555-4555-8555-555555555555", type: "divider" },
    {
      id: "66666666-6666-4666-8666-666666666666",
      type: "spacer",
      height: 24,
    },
  ],
};

test("block document validates and round-trips through the html marker", () => {
  assert.equal(emailTemplateDocumentSchema.safeParse(document).success, true);
  const html = renderEmailTemplateBlocks(document);
  const stored = encodeEmailTemplateDocument(html, document);
  assert.deepEqual(decodeEmailTemplateDocument(stored), document);
  assert.equal(stripEmailTemplateDocument(stored), html);
  assert.equal(decodeEmailTemplateDocument(html), null);
});

test("rendering escapes text and rejects unsafe urls", () => {
  const html = renderEmailTemplateBlocks(document);
  assert.match(html, /Hello &amp; welcome/);
  assert.match(html, /First line<br \/>Second line/);
  assert.match(html, /href="https:\/\/example\.com\/shop\?a=1&amp;b=2"/);
  assert.match(html, /src="#"/);
});

test("plain text companion follows the blocks", () => {
  const text = emailTemplatePlainText(document);
  assert.match(text, /Hello & welcome/);
  assert.match(text, /Shop now: https:\/\/example\.com\/shop/);
  assert.match(text, /---/);
});

test("a malformed marker is ignored without throwing", () => {
  assert.equal(
    decodeEmailTemplateDocument("<!-- systemcraft-blocks:v1:not-base64 -->"),
    null,
  );
});
