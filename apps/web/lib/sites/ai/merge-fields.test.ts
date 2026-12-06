import assert from "node:assert/strict";
import test from "node:test";
import { SiteAiMeterError, type SiteAiLedger } from "./metered.ts";
import type { SiteAiGenerate, SiteAiRunSpec } from "./run.ts";
import {
  allowedMergeTokenIds,
  buildSectionFromAiOutput,
  plainText,
  sanitizeFaqContent,
  sanitizeRewrite,
  sanitizeSeo,
  sanitizeTranslations,
  truncateAtWord,
} from "./sanitize.ts";
import {
  generateSection,
  rewriteText,
  suggestSeo,
  translateTexts,
} from "./service.ts";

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

test("plainText leaves merge fields untouched and never cuts one in half", () => {
  const text =
    "Hi {{contact.first_name | there}}, <b>welcome</b> to {{custom_values.brand}}";
  assert.equal(
    plainText(text, 200),
    "Hi {{contact.first_name | there}}, welcome to {{custom_values.brand}}",
  );
  assert.equal(
    plainText("Hello {{contact.first_name | there}} friend", 20),
    "Hello",
  );
  assert.equal(
    plainText("Hi {{contact.first_name}}\n\n\n\n{{contact.email}}", 100),
    "Hi {{contact.first_name}}\n\n{{contact.email}}",
  );
  assert.equal(
    plainText("{{ contact.first_name  |  a   b }}", 100, { singleLine: true }),
    "{{ contact.first_name | a b }}",
  );
  assert.equal(
    truncateAtWord("Dear {{contact.full_name}} and others", 14).includes("{{"),
    false,
  );
  assert.ok(
    sanitizeFaqContent(
      "Who is {{contact.first_name}}?\nThey are {{contact.company}}.",
      200,
    ).includes("{{contact.company}}"),
  );
});

test("generated sections keep allowed merge fields and drop invented ones", () => {
  const section = buildSectionFromAiOutput(
    output([
      block({ type: "heading", content: "Hi {{contact.first_name | friend}}" }),
      block({
        content:
          "Your tier: {{custom_fields.tier}}, {{custom_fields.invented | gold}} {{broken}}",
      }),
      block({
        type: "testimonial",
        content: "Great",
        author: "{{contact.nick}}",
      }),
    ]),
    undefined,
    allowedMergeTokenIds(["custom_fields.tier"]),
  );
  const blocks = section.columns[0]!.blocks;
  assert.equal(blocks[0]!.content, "Hi {{contact.first_name | friend}}");
  assert.equal(blocks[1]!.content, "Your tier: {{custom_fields.tier}}, gold");
  assert.equal(blocks[2]!.settings["author"], undefined);
});

test("allowed ids always include the standard contact fields and ignore junk", () => {
  const ids = allowedMergeTokenIds([
    "{{custom_values.brand}}",
    "custom_fields.tier",
    "evil.thing",
    "not a token",
    "{{contact.x}} <script>",
  ]);
  assert.ok(ids.has("contact.first_name"));
  assert.ok(ids.has("custom_values.brand"));
  assert.ok(ids.has("custom_fields.tier"));
  assert.ok(!ids.has("evil.thing"));
});

test("rewrites must return the same merge fields", () => {
  const source =
    "Hi {{contact.first_name | there}}, your tier is {{custom_fields.tier}}";
  assert.equal(
    sanitizeRewrite(
      "text",
      {
        text: "Hello <i>{{ contact.first_name | pal }}</i>, tier {{custom_fields.tier}}",
      },
      { sourceText: source },
    ),
    "Hello {{ contact.first_name | pal }} , tier {{custom_fields.tier}}",
  );
  assert.throws(
    () =>
      sanitizeRewrite("text", { text: "Hello there" }, { sourceText: source }),
    /merge fields changed/,
  );
  assert.throws(
    () =>
      sanitizeRewrite(
        "text",
        { text: `${source} {{contact.email}}` },
        { sourceText: source },
      ),
    /merge fields changed/,
  );
});

test("translations keep token names, repair mangled ones and may translate fallbacks", () => {
  const inputs = ["Hi {{contact.first_name | there}}", "", "Plain"];
  assert.deepEqual(
    sanitizeTranslations(inputs, {
      texts: ["مرحبا {{contact.first_name | صديقي}}", "", "عادي"],
    }),
    ["مرحبا {{contact.first_name | صديقي}}", "", "عادي"],
  );
  assert.deepEqual(
    sanitizeTranslations(inputs, {
      texts: ["مرحبا {{ جهة_الاتصال.الاسم | صديقي }}", "", "عادي"],
    })[0],
    "مرحبا {{contact.first_name | صديقي}}",
  );
  assert.throws(
    () => sanitizeTranslations(inputs, { texts: ["مرحبا", "", "عادي"] }),
    /merge fields changed/,
  );
});

test("seo output never carries merge fields", () => {
  const seo = sanitizeSeo({
    title: "Hello {{contact.first_name | friend}}",
    description: "For {{contact.company}} teams",
  });
  assert.equal(seo.title, "Hello friend");
  assert.equal(seo.description, "For teams");
});

function trivialDeps(generate: SiteAiGenerate) {
  const ledger: SiteAiLedger = {
    reserve: async () => ({ status: "reserved", used: 1 }),
    commit: async () => true,
    refund: async () => true,
  };
  return {
    generate,
    ledger,
    limit: 5,
    now: () => new Date("2026-12-05T10:00:00Z"),
    newId: (() => {
      let n = 0;
      return () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
    })(),
  };
}
const ws = { workspaceId: "ws-1", requestId: "req-00000001" };

test("services tell the model about merge fields and enforce them", async () => {
  const seen: SiteAiRunSpec[] = [];
  const record =
    (out: unknown): SiteAiGenerate =>
    async (spec) => {
      seen.push(spec);
      return { output: out, usage: { inputTokens: 1, outputTokens: 1 } };
    };

  const generated = await generateSection(
    trivialDeps(
      record(
        output([
          block({
            content: "Hi {{contact.first_name}} {{custom_fields.tier}}",
          }),
        ]),
      ),
    ),
    ws,
    {
      requestId: ws.requestId,
      prompt: "A greeting",
      locale: "en",
      mergeTokens: ["{{custom_fields.tier}}"],
    },
  );
  assert.equal(
    generated.section.columns[0]!.blocks[0]!.content,
    "Hi {{contact.first_name}} {{custom_fields.tier}}",
  );
  const data = JSON.parse(seen[0]!.prompt);
  assert.ok(data.availableMergeFields.includes("{{custom_fields.tier}}"));
  assert.ok(data.availableMergeFields.includes("{{contact.first_name}}"));
  assert.match(seen[0]!.system, /merge fields/);

  await assert.rejects(
    rewriteText(trivialDeps(record({ text: "Hello" })), ws, {
      requestId: "req-00000002",
      blockType: "text",
      text: "Hi {{contact.first_name}}",
      locale: "en",
    }),
    (error: unknown) =>
      error instanceof SiteAiMeterError && /invalid_output/.test(error.message),
  );

  await suggestSeo(
    trivialDeps(record({ title: "T {{contact.email}}", description: "D" })),
    ws,
    {
      requestId: "req-00000003",
      content: "Page for {{contact.first_name | you}} and {{contact.email}}",
      locale: "en",
    },
  );
  assert.equal(JSON.parse(seen.at(-1)!.prompt).pageContent, "Page for you and");

  const translated = await translateTexts(
    trivialDeps(record({ texts: ["Salut {{contact.first_name | toi}}"] })),
    ws,
    {
      requestId: "req-00000004",
      texts: ["Hi {{contact.first_name | you}}"],
      targetLocale: "fr",
    },
  );
  assert.deepEqual(translated.texts, ["Salut {{contact.first_name | toi}}"]);
});
