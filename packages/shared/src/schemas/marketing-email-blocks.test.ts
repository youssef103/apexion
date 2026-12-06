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

const ID = (n: number) =>
  `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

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

test("quote, list and colour options render safely", () => {
  const styled: EmailTemplateDocument = {
    version: 1,
    blocks: [
      {
        id: "77777777-7777-4777-8777-777777777777",
        type: "button",
        label: "Go",
        url: "https://example.com",
        align: "left",
        background: "#ff0000",
        color: "#ffffff",
      },
      {
        id: "88888888-8888-4888-8888-888888888888",
        type: "quote",
        text: "Great <b>stuff</b>",
        author: "Ada",
        align: "left",
      },
      {
        id: "99999999-9999-4999-8999-999999999999",
        type: "list",
        items: ["One", "", "Two & three"],
        ordered: true,
      },
    ],
  };
  assert.equal(emailTemplateDocumentSchema.safeParse(styled).success, true);
  const html = renderEmailTemplateBlocks(styled);
  assert.match(html, /background:#ff0000/);
  assert.match(html, /Great &lt;b&gt;stuff&lt;\/b&gt;/);
  assert.match(
    html,
    /<ol [^>]*><li [^>]*>One<\/li><li [^>]*>Two &amp; three<\/li><\/ol>/,
  );
  assert.match(emailTemplatePlainText(styled), /1\. One\n2\. Two & three/);
});

test("colour values that could carry css are rejected", () => {
  const bad = {
    version: 1,
    blocks: [
      {
        id: "77777777-7777-4777-8777-777777777777",
        type: "text",
        text: "x",
        align: "left",
        color: "red;background:url(x)",
      },
    ],
  };
  assert.equal(emailTemplateDocumentSchema.safeParse(bad).success, false);
});

// A payload exactly as the first (pre-columns, pre-style) release stored it.
// Regression guard: it must keep decoding and rendering forever.
const LEGACY_V1_DOCUMENT = {
  version: 1,
  blocks: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      type: "heading",
      text: "Legacy",
      level: "h2",
      align: "left",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      type: "button",
      label: "Go",
      url: "https://example.com",
      align: "left",
    },
  ],
};

function legacyStored() {
  const payload = Buffer.from(JSON.stringify(LEGACY_V1_DOCUMENT)).toString(
    "base64url",
  );
  return `<!-- systemcraft-blocks:v1:${payload} -->\n<div>old html</div>`;
}

test("legacy stored documents without style or columns still decode and render", () => {
  const decoded = decodeEmailTemplateDocument(legacyStored());
  assert.deepEqual(decoded, LEGACY_V1_DOCUMENT);
  const html = renderEmailTemplateBlocks(decoded!);
  // No style means the original 600px white card, no outer wrapper, no <style>.
  assert.match(
    html,
    /^<div style="max-width:600px;margin:0 auto;padding:24px;background:#ffffff;color:#1f2937;font-family:Arial,Helvetica,sans-serif;/,
  );
  assert.doesNotMatch(html, /<style>|<table/);
  assert.match(
    emailTemplatePlainText(decoded!),
    /Legacy\nGo: https:\/\/example\.com/,
  );
});

const columnsDocument: EmailTemplateDocument = {
  version: 1,
  blocks: [
    {
      id: ID(1),
      type: "columns",
      cells: [
        [
          {
            id: ID(2),
            type: "heading",
            text: "Left <b>",
            level: "h3",
            align: "left",
          },
          { id: ID(3), type: "text", text: "A", align: "left" },
        ],
        [
          {
            id: ID(4),
            type: "button",
            label: "Right",
            url: "https://example.com/r",
            align: "left",
          },
        ],
        [{ id: ID(5), type: "divider" }],
      ],
    },
  ],
};

test("columns render as an email-safe table that stacks on mobile", () => {
  assert.equal(
    emailTemplateDocumentSchema.safeParse(columnsDocument).success,
    true,
  );
  const html = renderEmailTemplateBlocks(columnsDocument);
  assert.match(html, /<table role="presentation"[^>]*width="100%"/);
  assert.equal(html.match(/<td class="sc-col"/g)?.length, 3);
  assert.match(html, /width="33%"/);
  assert.match(
    html,
    /@media only screen and \(max-width:480px\)\{\.sc-col\{display:block!important/,
  );
  assert.match(html, /Left &lt;b&gt;/);
  const stored = encodeEmailTemplateDocument(html, columnsDocument);
  assert.deepEqual(decodeEmailTemplateDocument(stored), columnsDocument);
});

test("columns plain text reads cells in order", () => {
  assert.equal(
    emailTemplatePlainText(columnsDocument),
    "Left <b>\nA\nRight: https://example.com/r\n---",
  );
});

test("columns cannot nest and need 2 or 3 cells", () => {
  const nested = structuredClone(columnsDocument) as unknown as {
    blocks: { cells: unknown[][] }[];
  };
  nested.blocks[0]!.cells[0] = [columnsDocument.blocks[0]];
  assert.equal(emailTemplateDocumentSchema.safeParse(nested).success, false);
  const single = {
    version: 1,
    blocks: [{ id: ID(1), type: "columns", cells: [[]] }],
  };
  assert.equal(emailTemplateDocumentSchema.safeParse(single).success, false);
  const four = {
    version: 1,
    blocks: [{ id: ID(1), type: "columns", cells: [[], [], [], []] }],
  };
  assert.equal(emailTemplateDocumentSchema.safeParse(four).success, false);
});

test("document styles apply width, background, font and link colour", () => {
  const styled: EmailTemplateDocument = {
    version: 1,
    style: {
      width: 680,
      background: "#f1f5f9",
      font: "georgia",
      link: "#ff0066",
    },
    blocks: [
      {
        id: ID(6),
        type: "text",
        text: "Read https://example.com/a?b=1&c=2. Thanks",
        align: "left",
      },
    ],
  };
  assert.equal(emailTemplateDocumentSchema.safeParse(styled).success, true);
  const html = renderEmailTemplateBlocks(styled);
  assert.match(
    html,
    /^<div style="background:#f1f5f9;padding:24px 0;"><div style="max-width:680px;/,
  );
  assert.match(html, /font-family:Georgia,'Times New Roman',serif/);
  assert.match(
    html,
    /<a href="https:\/\/example\.com\/a\?b=1&amp;c=2" style="color:#ff0066;[^"]*">https:\/\/example\.com\/a\?b=1&amp;c=2<\/a>\. Thanks/,
  );
  const stored = encodeEmailTemplateDocument(html, styled);
  assert.deepEqual(decodeEmailTemplateDocument(stored), styled);
});

test("auto-linked URLs keep balanced brackets and drop trailing quotes and punctuation", () => {
  const render = (text: string) =>
    renderEmailTemplateBlocks({
      version: 1,
      blocks: [{ id: ID(7), type: "text", text, align: "left" }],
    });
  const linked = (html: string) =>
    [...html.matchAll(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => m[2]);

  assert.deepEqual(
    linked(render("See https://en.wikipedia.org/wiki/Foo_(bar) now")),
    ["https://en.wikipedia.org/wiki/Foo_(bar)"],
  );
  assert.deepEqual(
    linked(render("(see https://en.wikipedia.org/wiki/Foo_(bar))")),
    ["https://en.wikipedia.org/wiki/Foo_(bar)"],
  );
  assert.deepEqual(linked(render("(see https://example.com/a)")), [
    "https://example.com/a",
  ]);
  assert.deepEqual(linked(render("Go to \u201Chttps://example.com\u201D.")), [
    "https://example.com",
  ]);
  assert.deepEqual(linked(render("Go to \u00ABhttps://example.com\u00BB")), [
    "https://example.com",
  ]);
  assert.deepEqual(linked(render("Say 'https://example.com/x'?")), [
    "https://example.com/x",
  ]);
  const html = render("\u201Chttps://example.com\u201D.");
  assert.match(html, /\u201C<a [^>]*>https:\/\/example\.com<\/a>\u201D\./);
});

test("document style values outside the allowlist or range are rejected", () => {
  for (const style of [
    { width: 300 },
    { width: 900 },
    { font: "comic-sans" },
    { font: "Arial;color:red" },
    { background: "url(x)" },
    { link: "javascript:1" },
  ]) {
    assert.equal(
      emailTemplateDocumentSchema.safeParse({ version: 1, blocks: [], style })
        .success,
      false,
      JSON.stringify(style),
    );
  }
});
