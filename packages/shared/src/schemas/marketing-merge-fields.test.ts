import assert from "node:assert/strict";
import test from "node:test";
import { resolveMergeTokensInHtml } from "../merge-fields.ts";
import {
  renderEmailTemplateBlocks,
  type EmailTemplateDocument,
} from "./marketing.ts";

const doc = (
  url: string,
  text = "Hi {{contact.first_name | there}}",
): EmailTemplateDocument => ({
  version: 1,
  blocks: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      type: "text",
      text,
      align: "left",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      type: "button",
      label: "Open {{contact.company}}",
      url,
      align: "left",
    },
  ],
});

test("merge tokens in a button URL survive rendering and resolve per contact", () => {
  const html = renderEmailTemplateBlocks(
    doc(
      "https://example.com/p/{{custom_fields.plan-code}}?n={{contact.first_name | a b}}&x=1",
    ),
  );
  assert.ok(html.includes("{{custom_fields.plan-code}}"));
  assert.ok(html.includes("{{contact.first_name | a b}}"));
  assert.ok(html.includes("Hi {{contact.first_name | there}}"));
  const out = resolveMergeTokensInHtml(html, {
    contact: { name: "Zoë <b>", companyName: "A&B" },
    customFields: [{ id: "f1", slug: "plan-code", name: "Plan" }],
  });
  assert.ok(out.includes("Hi Zoë"));
  assert.ok(out.includes("Open A&amp;B"));
  assert.ok(out.includes("https://example.com/p/"));
  assert.ok(!out.includes("{{"));
  assert.ok(!out.includes("<b>"));
});

test("a merge token in the scheme or host renders a dead link", () => {
  for (const url of [
    "{{custom_values.link}}",
    "https://{{custom_values.host}}/x",
  ]) {
    assert.ok(renderEmailTemplateBlocks(doc(url)).includes('href="#"'));
  }
});

test("urls without tokens render as before", () => {
  assert.ok(
    renderEmailTemplateBlocks(doc("https://example.com/a b")).includes(
      'href="https://example.com/a%20b"',
    ),
  );
});
