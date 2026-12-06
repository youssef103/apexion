import assert from "node:assert/strict";
import test from "node:test";
import { buildSampleContact } from "@systemcraft/shared";
import {
  buildButtonContentWithTokens,
  createSiteMerger,
  mergeFieldsOf,
  parseButtonContentWithTokens,
  splitLogoLine,
  visitorOutcome,
  type MergeBlockLike,
} from "./merge-publish.ts";

const values = [
  { key: "brand", value: "Acme <Co>" },
  { key: "link", value: "javascript:alert(1)" },
];

const block = (
  type: string,
  content: string,
  settings: Record<string, string> = {},
): MergeBlockLike => ({ type, content, settings });

test("buttons split on the first whitespace outside a token", () => {
  const content = "https://x.com/{{contact.id | a b}}?r={{custom_values.brand}} Buy now";
  assert.deepEqual(parseButtonContentWithTokens(content), {
    url: "https://x.com/{{contact.id | a b}}?r={{custom_values.brand}}",
    label: "Buy now",
  });
  assert.deepEqual(parseButtonContentWithTokens("Just text"), {
    url: "",
    label: "Just text",
  });
  // Building keeps the spaces inside a token and strips the rest.
  assert.equal(
    buildButtonContentWithTokens(" https://x.com/{{a.b | c d}} /z ", "Go"),
    "https://x.com/{{a.b | c d}}/z Go",
  );
  assert.deepEqual(splitLogoLine("https://l.com/{{custom_values.brand}}.svg  The {{contact.company | team}}"), {
    url: "https://l.com/{{custom_values.brand}}.svg",
    alt: "The {{contact.company | team}}",
  });
});

test("a visitor gets custom values, and fallbacks (or nothing) for contact tokens", () => {
  const merger = createSiteMerger({ customValues: values });
  assert.equal(merger.visitor, true);
  assert.equal(
    merger.text("Hi {{contact.first_name | there}}, {{contact.last_name}}|{{custom_fields.plan}}|{{custom_values.brand}}"),
    "Hi there, ||Acme <Co>",
  );
  // Unknown tokens stay as written.
  assert.equal(merger.text("{{custom_values.nope}} {{contact.nickname}} {{x}}"), "{{custom_values.nope}} {{contact.nickname}} {{x}}");
});

test("a sample contact fills contact and custom field tokens in previews", () => {
  const merger = createSiteMerger({
    contact: buildSampleContact([{ id: "f1", slug: "plan", name: "Plan", type: "select", options: ["Pro"] }]),
    customFields: [{ id: "f1", slug: "plan", name: "Plan", type: "select", options: ["Pro"] }],
    customValues: values,
  });
  assert.equal(merger.visitor, false);
  assert.equal(merger.text("{{contact.first_name}} on {{custom_fields.plan}}"), "Alex on Pro");
  // A field slug that does not exist still resolves to its fallback, like the published page.
  assert.equal(merger.text("[{{custom_fields.gone | n/a}}]"), "[n/a]");
});

test("the resolver is single pass: values are never scanned for tokens", () => {
  const merger = createSiteMerger({
    customValues: [
      { key: "a", value: "{{custom_values.b}}" },
      { key: "b", value: "secret" },
    ],
  });
  assert.equal(merger.text("{{custom_values.a}}"), "{{custom_values.b}}");
  assert.equal(merger.url("https://x.com/{{custom_values.a}}"), "https://x.com/%7B%7Bcustom_values.b%7D%7D");
});

test("urls: values are percent-encoded and origin or malformed tokens are refused", () => {
  const merger = createSiteMerger({ customValues: values });
  assert.equal(
    merger.url("https://x.com/{{custom_values.link}}?q={{contact.email | none@x.io}}"),
    "https://x.com/javascript%3Aalert%281%29?q=none%40x.io",
  );
  assert.equal(merger.url("{{custom_values.link}}"), null);
  assert.equal(merger.url("https://{{custom_values.brand}}.com/x"), null);
  assert.equal(merger.url("https://x.com/{{first_name}}"), null);
  assert.equal(merger.url("https://x.com/{{custom_values.nope}}"), null);
  assert.equal(merger.url("/path/{{custom_values.brand}}"), "/path/Acme%20%3CCo%3E");
  assert.equal(merger.url("https://plain.example.com"), "https://plain.example.com");
});

test("blocks resolve only their content fields and keep identity when untouched", () => {
  const merger = createSiteMerger({ customValues: values });
  const plain = block("text", "No tokens");
  assert.equal(merger.block(plain), plain);

  const heading = block("heading", "{{custom_values.brand}}", {
    color: "{{custom_values.brand}}",
  });
  const out = merger.block(heading);
  assert.equal(out.content, "Acme <Co>");
  // Style settings are never resolved.
  assert.equal(out.settings["color"], "{{custom_values.brand}}");
  assert.equal(heading.content, "{{custom_values.brand}}");

  const popup = merger.block(
    block("popup", "Open", { title: "{{custom_values.brand}}", message: "{{contact.first_name | friend}}" }),
  );
  assert.deepEqual(popup.settings, { title: "Acme <Co>", message: "friend" });

  const image = merger.block(
    block("image", "{{custom_values.brand}}", { url: "{{custom_values.link}}" }),
  );
  assert.equal(image.settings["url"], "");
  assert.equal(image.content, "Acme <Co>");
});

test("buttons keep a safe encoded link or fall back to their label", () => {
  const merger = createSiteMerger({ customValues: values });
  assert.equal(
    merger.block(block("button", "https://x.com/{{custom_values.brand}} Buy {{contact.first_name | now}}")).content,
    "https://x.com/Acme%20%3CCo%3E Buy now",
  );
  assert.equal(
    merger.block(block("button", "https://{{custom_values.link}}/x Buy")).content,
    "Buy",
  );
});

test("faq and logos resolve per line without breaking their structure", () => {
  const merger = createSiteMerger({ customValues: values });
  const faq = merger.block(
    block("faq", "Q {{custom_values.brand}}?\nA1\nA {{contact.first_name | you}}\n\n{{contact.last_name}}\nHidden question"),
  );
  assert.equal(faq.content, "Q Acme <Co>?\nA1\nA you");
  const logos = merger.block(
    block("logos", "", {
      urls: "{{custom_values.link}}\nhttps://l.com/{{custom_values.brand}}.svg {{contact.company | Partner}}",
    }),
  );
  assert.equal(logos.settings["urls"], "https://l.com/Acme%20%3CCo%3E.svg Partner");
});

test("mergeFieldsOf and visitorOutcome describe what publishes", () => {
  const button = block("button", "https://x.com/{{contact.id}} Hi {{contact.first_name | there}}");
  assert.deepEqual(
    mergeFieldsOf(button).map((field) => field.kind),
    ["url", "text"],
  );
  assert.equal(visitorOutcome(button), "empty");
  assert.equal(visitorOutcome(block("text", "{{contact.first_name | there}}")), "fallback");
  assert.equal(visitorOutcome(block("text", "{{custom_values.brand}}")), "none");
  assert.equal(visitorOutcome(block("spacer", "{{contact.first_name}}")), "none");
});
