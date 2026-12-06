import assert from "node:assert/strict";
import test from "node:test";
import {
  siteTemplateSectionSchema,
  sanitizeStyleValue,
} from "@systemcraft/shared";
import {
  buildSectionFromAiOutput,
  plainText,
  safeHttpsUrl,
  sanitizeFaqContent,
  sanitizeRewrite,
  sanitizeSeo,
  sanitizeTranslations,
  splitButtonContent,
  truncateAtWord,
} from "./sanitize.ts";

let counter = 0;
const nextId = () =>
  `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

const block = (over: Record<string, string> = {}) => ({
  type: "text",
  content: "Hello",
  url: "",
  author: "",
  role: "",
  align: "",
  ...over,
});
const output = (blocks: unknown[], over: Record<string, unknown> = {}) => ({
  name: "Hero",
  background: "",
  color: "",
  columns: [{ blocks }],
  ...over,
});

const RLO = String.fromCharCode(0x202e);
const NUL = String.fromCharCode(0);

test("plainText strips markup, script bodies, control and bidi characters", () => {
  assert.equal(plainText("Hi <script>alert(1)</script>there", 100), "Hi there");
  assert.equal(
    plainText("<b>bold</b> <img src=x onerror=alert(1)>text", 100),
    "bold text",
  );
  assert.equal(plainText("<style>body{}</style>ok", 100), "ok");
  assert.equal(plainText("a<scr", 100), "a", "an unterminated tag is dropped");
  assert.equal(plainText(`x${NUL}y${RLO}z`, 100), "xyz");
  assert.equal(plainText("1 < 2 > 0", 100), "1 2 0");
  assert.equal(plainText("a\r\n\n\n\nb", 100), "a\n\nb");
  assert.equal(plainText("a\nb  c", 100, { singleLine: true }), "a b c");
  assert.equal(plainText("x".repeat(50), 10).length, 10);
  assert.equal(plainText(42, 10), "");
  assert.equal(plainText(null, 10), "");
});

test("only https urls survive", () => {
  assert.equal(
    safeHttpsUrl("https://example.com/a?b=1"),
    "https://example.com/a?b=1",
  );
  for (const bad of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html;base64,AAAA",
    "http://example.com",
    "//evil.example",
    "/relative",
    "https://x.example/a b",
    'https://x.example/"onclick=',
    "https://x.example/(1)",
    "",
    "   ",
  ]) {
    assert.equal(safeHttpsUrl(bad), null, bad);
  }
  assert.equal(safeHttpsUrl(undefined), null);
});

test("a good model section becomes a schema-valid section with fresh ids", () => {
  const section = buildSectionFromAiOutput(
    output(
      [
        block({ type: "heading", content: "Fair pricing" }),
        block({ content: "Pay for what you use." }),
        block({
          type: "button",
          content: "Start now",
          url: "https://example.com/start",
          align: "center",
        }),
        block({
          type: "testimonial",
          content: "Great!",
          author: "Sam",
          role: "CEO",
        }),
        block({
          type: "faq",
          content: "Is it free?\nNo.\n\nCan I cancel?\nYes, any time.",
        }),
        block({ type: "divider", content: "ignored" }),
      ],
      { background: "#112233", color: "#ffffff" },
    ),
    nextId,
  );
  assert.equal(siteTemplateSectionSchema.safeParse(section).success, true);
  const blocks = section.columns[0]!.blocks;
  assert.equal(blocks.length, 6);
  assert.equal(blocks[2]!.content, "https://example.com/start Start now");
  assert.equal(blocks[2]!.settings["align"], "center");
  assert.deepEqual(blocks[3]!.settings, { author: "Sam", role: "CEO" });
  assert.equal(
    blocks[4]!.content,
    "Is it free?\nNo.\n\nCan I cancel?\nYes, any time.",
  );
  assert.equal(blocks[5]!.content, "");
  assert.deepEqual(section.settings, {
    background: "#112233",
    color: "#ffffff",
  });
  const ids = [
    section.id,
    ...section.columns.flatMap((c) => [c.id, ...c.blocks.map((b) => b.id)]),
  ];
  assert.equal(new Set(ids).size, ids.length);
});

test("hostile model output is neutralized", () => {
  const section = buildSectionFromAiOutput(
    output(
      [
        block({
          type: "heading",
          content: "<script>alert(1)</script><h1>Title</h1>\nsecond line",
        }),
        block({
          type: "button",
          content: "<a href=javascript:alert(1)>Go</a>",
          url: "javascript:alert(document.cookie)",
        }),
        block({
          type: "button",
          content: "Docs",
          url: "http://insecure.example",
        }),
        block({
          type: "text",
          content: "<iframe src=https://evil.example></iframe>",
        }),
        block({
          type: "testimonial",
          content: "Nice",
          author: "<img src=x onerror=1>Eve",
          role: "x".repeat(500),
        }),
      ],
      {
        name: "<b>Hero</b>",
        background: "url(javascript:alert(1))",
        color: "red; position: fixed",
      },
    ),
    nextId,
  );
  const blocks = section.columns[0]!.blocks;
  assert.equal(blocks[0]!.content, "Title second line");
  assert.equal(blocks[1]!.content, "Docs", "http links are dropped");
  assert.equal(
    blocks.length,
    3,
    "the script-only button and the iframe-only text block are empty and dropped",
  );
  assert.equal(blocks[2]!.settings["author"], "Eve");
  assert.equal(blocks[2]!.settings["role"]!.length, 80);
  assert.equal(section.name, "Hero");
  assert.deepEqual(section.settings, {}, "unsafe style values are dropped");
  for (const value of JSON.stringify(section).split('"')) {
    assert.ok(!/<|javascript:/i.test(value), value);
  }
});

test("style values only pass through the shared sanitizer", () => {
  const section = buildSectionFromAiOutput(
    output([block({ align: "center; color:red" })], {
      background: "#abc",
      color: "#12345",
    }),
    nextId,
  );
  assert.equal(
    section.settings?.["background"],
    sanitizeStyleValue("background", "#abc"),
  );
  assert.equal("color" in (section.settings ?? {}), false);
  assert.equal("align" in section.columns[0]!.blocks[0]!.settings, false);
});

test("counts are capped: 12 blocks, 3 columns", () => {
  const many = Array.from({ length: 200 }, (_, n) =>
    block({ content: `Block ${n}` }),
  );
  const section = buildSectionFromAiOutput(
    {
      name: "Big",
      background: "",
      color: "",
      columns: Array.from({ length: 50 }, () => ({ blocks: many })),
    },
    nextId,
  );
  const total = section.columns.reduce((sum, c) => sum + c.blocks.length, 0);
  assert.equal(total, 12);
  assert.ok(section.columns.length <= 3);
});

test("lengths are capped per block type", () => {
  const section = buildSectionFromAiOutput(
    output([
      block({ type: "heading", content: "h".repeat(5_000) }),
      block({ content: "t".repeat(50_000) }),
      block({ type: "button", content: "b".repeat(500) }),
    ]),
    nextId,
  );
  const blocks = section.columns[0]!.blocks;
  assert.equal(blocks[0]!.content.length, 200);
  assert.equal(blocks[1]!.content.length, 2_000);
  assert.equal(blocks[2]!.content.length, 60);
});

test("wrong shapes and empty results are invalid output", () => {
  const cases: unknown[] = [
    null,
    "text",
    [],
    { name: "x" },
    { ...output([block()]), columns: "nope" },
    output([block({ type: "script" })]),
    output([{ type: "text", content: 5 }]),
    output([block({ content: "<script>x</script>" })]),
    output([]),
    { ...output([block()]), columns: [] },
  ];
  for (const raw of cases) {
    assert.throws(
      () => buildSectionFromAiOutput(raw, nextId),
      (error: Error) => error.name === "SiteAiInvalidOutputError",
      JSON.stringify(raw),
    );
  }
});

test("faq content keeps question/answer pairs and drops malformed ones", () => {
  assert.equal(
    sanitizeFaqContent(
      "Q1\nA1\n\nlonely line\n\n<b>Q2</b>\nA2 <script>x</script>",
      2_000,
    ),
    "Q1\nA1\n\nQ2\nA2",
  );
  assert.equal(sanitizeFaqContent("no pairs here", 2_000), "");
  const many = Array.from({ length: 30 }, (_, n) => `Q${n}\nA${n}`).join(
    "\n\n",
  );
  assert.equal(sanitizeFaqContent(many, 20_000).split("\n\n").length, 8);
});

test("rewrite keeps the block type's shape and the owner's button link", () => {
  assert.equal(
    sanitizeRewrite("heading", { text: "<b>New\nheading</b>" }),
    "New heading",
  );
  assert.equal(
    sanitizeRewrite(
      "button",
      { text: "Join <i>today</i>" },
      { buttonUrl: "https://example.com/join" },
    ),
    "https://example.com/join Join today",
  );
  assert.equal(
    sanitizeRewrite("button", { text: "https://evil.example Click" }),
    "Click",
    "a label is only a label: an address in it must not become the link",
  );
  assert.equal(
    sanitizeRewrite(
      "button",
      { text: "javascript:alert(1) Go https://evil.example" },
      { buttonUrl: "https://example.com/join" },
    ),
    "https://example.com/join Go",
  );
  assert.equal(
    sanitizeRewrite("text", { text: "Para<script>1</script>" }),
    "Para",
  );
  assert.equal(
    sanitizeRewrite("text", { text: "x".repeat(9_000) }).length,
    5_000,
  );
  for (const bad of [
    { text: "" },
    { text: "<script>x</script>" },
    { text: 3 },
    "x",
    null,
  ]) {
    assert.throws(
      () => sanitizeRewrite("text", bad),
      (error: Error) => error.name === "SiteAiInvalidOutputError",
    );
  }
});

test("splitButtonContent separates the stored url from the label", () => {
  assert.deepEqual(splitButtonContent("https://a.example/x Buy now"), {
    url: "https://a.example/x",
    label: "Buy now",
  });
  assert.deepEqual(splitButtonContent("Just a label"), {
    url: null,
    label: "Just a label",
  });
});

test("seo output is single-line plain text within 60 and 160 characters", () => {
  const seo = sanitizeSeo({
    title: "<b>Best coffee in town</b> ".repeat(10),
    description: "Word ".repeat(100),
  });
  assert.ok(seo.title.length <= 60);
  assert.ok(seo.description.length <= 160);
  assert.ok(!seo.title.includes("<"));
  assert.ok(!/\s$/.test(seo.title));
  assert.deepEqual(sanitizeSeo({ title: "T", description: "D" }), {
    title: "T",
    description: "D",
  });
  for (const bad of [
    { title: "", description: "d" },
    { title: "t", description: "<p></p>" },
    { title: 1, description: "d" },
    {},
  ]) {
    assert.throws(
      () => sanitizeSeo(bad),
      (error: Error) => error.name === "SiteAiInvalidOutputError",
    );
  }
});

test("truncateAtWord prefers a word boundary", () => {
  assert.equal(truncateAtWord("alpha beta gamma", 12), "alpha beta");
  assert.equal(truncateAtWord("short", 12), "short");
  assert.equal(truncateAtWord("abcdefghijklmnop", 8), "abcdefgh");
});

test("translations keep count and order, and empty inputs stay empty", () => {
  assert.deepEqual(
    sanitizeTranslations(["Hello", "", "World"], {
      texts: ["مرحبا <b>x</b>", "ignored", "عالم"],
    }),
    ["مرحبا x", "", "عالم"],
  );
  for (const bad of [
    { texts: ["only one"] },
    { texts: ["a", "b", "c", "d"] },
    { texts: "nope" },
    { texts: ["a", 2, "c"] },
    { texts: ["a", "b", "<script>x</script>"] },
    null,
  ]) {
    assert.throws(
      () => sanitizeTranslations(["a", "b", "c"], bad),
      (error: Error) => error.name === "SiteAiInvalidOutputError",
      JSON.stringify(bad),
    );
  }
  const huge = sanitizeTranslations(["a"], { texts: ["z".repeat(50_000)] });
  assert.equal(huge[0]!.length, 5_000);
});
