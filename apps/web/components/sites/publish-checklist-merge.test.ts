import assert from "node:assert/strict";
import test from "node:test";
import { buildMergeCatalog, type SiteDocument } from "@systemcraft/shared";
import { buildPublishChecklist } from "./object/publish-checklist";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function site(
  blocks: { type: string; content: string; settings?: Record<string, string> }[],
  seo = { title: "T", description: "D" },
) {
  return {
    kind: "websites",
    version: 1,
    settings: {},
    pages: [
      {
        id: uuid(1),
        name: "Home",
        slug: "home",
        seo,
        blocks: blocks.map((block, index) => ({
          id: uuid(100 + index),
          settings: {},
          ...block,
        })),
      },
    ],
  } as never as SiteDocument;
}

const catalog = buildMergeCatalog({
  customFields: [{ id: "f", slug: "plan", name: "Plan" }],
  customValues: [{ key: "brand", value: "Acme" }],
});

const codes = (document: SiteDocument, merge?: Parameters<typeof buildPublishChecklist>[1]) =>
  buildPublishChecklist(document, merge).issues.map((issue) => issue.code);

test("malformed tokens and tokens in a link's scheme or host block publishing", () => {
  const result = buildPublishChecklist(
    site([
      { type: "text", content: "Hello {{first_name}}" },
      { type: "button", content: "https://{{custom_values.brand}}.com/x Go" },
      { type: "image", content: "", settings: { url: "{{custom_values.brand}}/a.png" } },
    ]),
  );
  const blockers = result.blockers.map((issue) => issue.code);
  assert.deepEqual(blockers.sort(), ["mergeMalformed", "mergeUrlOrigin"]);
  const origin = result.blockers.find((issue) => issue.code === "mergeUrlOrigin");
  assert.equal(origin?.detail, "{{custom_values.brand}}");
  assert.deepEqual(origin?.target, { tab: "builder", id: uuid(1) });
});

test("a path token in a link is fine", () => {
  const result = buildPublishChecklist(
    site([{ type: "button", content: "https://x.com/{{custom_values.brand}}?q={{contact.email | a b}} Go" }]),
  );
  assert.equal(result.blockers.length, 0);
});

test("contact and custom field tokens without a fallback warn; with one they do not", () => {
  assert.ok(codes(site([{ type: "text", content: "Hi {{contact.first_name}}" }])).includes("mergeNoFallback"));
  assert.ok(codes(site([{ type: "text", content: "Plan {{custom_fields.plan}}" }])).includes("mergeNoFallback"));
  assert.ok(!codes(site([{ type: "text", content: "Hi {{contact.first_name | there}}" }])).includes("mergeNoFallback"));
  // A custom value always has a value to bake in.
  assert.ok(!codes(site([{ type: "text", content: "{{custom_values.brand}}" }])).includes("mergeNoFallback"));
  // SEO fields count too, and the fix points at the SEO tab.
  const seo = buildPublishChecklist(site([{ type: "text", content: "x" }], { title: "Hi {{contact.first_name}}", description: "D" }));
  assert.deepEqual(seo.warnings.find((issue) => issue.code === "mergeNoFallback")?.target, {
    tab: "seo",
    id: uuid(1),
  });
});

test("unknown keys warn once the workspace's fields are known, never while they load", () => {
  const document = site([{ type: "text", content: "{{custom_values.gone}} {{custom_fields.nope | x}}" }]);
  assert.ok(!codes(document, { forms: null }).includes("mergeUnknown"));
  assert.ok(codes(document, { forms: null, merge: { catalog } }).includes("mergeUnknown"));
  // A list that could not be read is not judged.
  assert.ok(
    !codes(document, {
      forms: null,
      merge: { catalog, skipNamespaces: ["custom_values", "custom_fields"] },
    }).includes("mergeUnknown"),
  );
  // Known keys are fine; unknown namespaces and contact keys always warn.
  const fine = site([{ type: "text", content: "{{custom_values.brand}} {{custom_fields.plan | x}}" }]);
  assert.ok(!codes(fine, { forms: null, merge: { catalog } }).includes("mergeUnknown"));
  assert.ok(codes(site([{ type: "text", content: "{{contact.nickname | x}}" }])).includes("mergeUnknown"));
});

test("custom values add an info note and no other severity", () => {
  const result = buildPublishChecklist(site([{ type: "text", content: "{{custom_values.brand}}" }]));
  assert.deepEqual(result.infos.map((issue) => issue.code), ["mergeBakedIn"]);
  assert.equal(result.blockers.length, 0);
  assert.ok(!result.warnings.some((issue) => issue.code === "mergeBakedIn"));
  assert.equal(buildPublishChecklist(site([{ type: "text", content: "plain" }])).infos.length, 0);
});
