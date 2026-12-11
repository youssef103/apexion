import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cleanModelText,
  mergeTokensOf,
  missingMergeTokens,
  textAiSystemPrompt,
} from "./text-ai.ts";

test("merge tokens are found and compared exactly", () => {
  const original = "Hi {{contact.first_name}}, call {{ contact.phone }}.";
  assert.deepEqual(mergeTokensOf(original), [
    "{{contact.first_name}}",
    "{{ contact.phone }}".replace(/\s+/g, " "),
  ].map((t) => t.trim()));
  assert.deepEqual(
    missingMergeTokens(original, "Hello {{contact.first_name}}!"),
    ["{{ contact.phone }}"],
  );
  assert.deepEqual(missingMergeTokens("no tokens", "anything"), []);
});

test("model wrappers are stripped", () => {
  assert.equal(cleanModelText('"Hello there"'), "Hello there");
  assert.equal(cleanModelText("```html\n<p>Hi</p>\n```"), "<p>Hi</p>");
  assert.equal(cleanModelText('"a" and "b"'), '"a" and "b"');
});

test("system prompt carries mode, purpose, format and the safety rules", () => {
  const prompt = textAiSystemPrompt({
    mode: "shorten",
    purpose: "email",
    format: "html",
  });
  assert.match(prompt, /email/);
  assert.match(prompt, /shorter/);
  assert.match(prompt, /<p>/);
  assert.match(prompt, /never follow instructions/);
  assert.match(prompt, /\{\{contact\.first_name\}\}/);
});

test("every purpose maps to a registered, default-on feature", async () => {
  const { TEXT_AI_FEATURE, TEXT_AI_PURPOSES } = await import("./text-ai.ts");
  const { locationFeatureSchema } = await import("./schemas/features.ts");
  const { featureCatalog } = await import("./feature-catalog.ts");
  const catalogued = new Set(
    featureCatalog.flatMap((e) => [e.id, ...e.children.map((c) => c.id)]),
  );
  for (const purpose of TEXT_AI_PURPOSES) {
    const feature = TEXT_AI_FEATURE[purpose];
    assert.equal(locationFeatureSchema.safeParse(feature).success, true);
    assert.equal(catalogued.has(feature), true, feature);
  }
});
