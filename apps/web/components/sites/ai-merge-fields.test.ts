import assert from "node:assert/strict";
import test from "node:test";
import { applyRewrite, rewriteRequestFor } from "./ai/rewrite-logic";
import { applyTranslations, collectTranslatable } from "./ai/translate-logic";
import type { BuilderBlock, BuilderPage } from "./page-builder-blocks";

let counter = 0;
const uuid = () =>
  `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;
const block = (type: BuilderBlock["type"], content: string): BuilderBlock => ({
  id: uuid(),
  type,
  content,
  settings: {},
});
const page = (blocks: BuilderBlock[]): BuilderPage => ({
  id: uuid(),
  name: "Home",
  slug: "home",
  blocks,
  seo: { title: "", description: "" },
});

test("merge fields are sent to translation as they are stored", () => {
  const p = page([block("heading", "Hi {{contact.first_name | there}}")]);
  assert.deepEqual(
    collectTranslatable(p).items.map((item) => item.text),
    ["Hi {{contact.first_name | there}}"],
  );
});

test("translated pages keep merge fields: mangled ones are restored, lost ones refuse the piece", () => {
  const p = page([
    block("heading", "Hi {{contact.first_name | there}}"),
    block("text", "Tier: {{custom_fields.tier}}"),
    block("text", "Company {{contact.company}}"),
  ]);
  const { items } = collectTranslatable(p);
  const result = applyTranslations(p, items, [
    "مرحبا {{ جهة.الاسم | صديقي }}",
    "المستوى: {{custom_fields.tier}}",
    "الشركة",
  ]);
  assert.equal(result.applied, 2);
  assert.equal(result.skipped, 1);
  const contents = result.page.blocks.map((b) => b.content);
  assert.deepEqual(contents, [
    "مرحبا {{contact.first_name | صديقي}}",
    "المستوى: {{custom_fields.tier}}",
    "Company {{contact.company}}",
  ]);
});

test("rewrites are applied only when every merge field survived", () => {
  const original = {
    type: "text",
    content: "Hi {{contact.first_name}}, welcome.",
  } as const;
  assert.equal(
    applyRewrite(original, "Hello {{contact.first_name}}, glad you are here."),
    "Hello {{contact.first_name}}, glad you are here.",
  );
  assert.equal(applyRewrite(original, "Hello, glad you are here."), null);
  assert.equal(
    applyRewrite(original, "Hello {{contact.first_name}} {{contact.email}}"),
    null,
  );
  const button = {
    type: "button",
    content:
      "https://example.com/a?n={{contact.first_name}} Hi {{contact.first_name}}",
  } as const;
  assert.equal(
    applyRewrite(
      button,
      "https://example.com/a?n={{contact.first_name}} Open for {{contact.first_name}}",
    ),
    "https://example.com/a?n={{contact.first_name}} Open for {{contact.first_name}}",
  );
});

test("rewrite requests carry merge fields unchanged", () => {
  const result = rewriteRequestFor({
    type: "text",
    content: "Hi {{contact.first_name | there}}",
    settings: {},
  });
  assert.ok(result.ok);
  assert.equal(result.request.text, "Hi {{contact.first_name | there}}");
});
