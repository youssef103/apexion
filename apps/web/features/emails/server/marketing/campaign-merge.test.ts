import assert from "node:assert/strict";
import test from "node:test";
import {
  campaignHasMergeTokens,
  resolveCampaignMerge,
} from "./campaign-merge.ts";

const values = [
  { key: "brand", value: "Acme & Co" },
  { key: "empty", value: "" },
];

test("workspace custom values are filled in, escaped for HTML", () => {
  const result = resolveCampaignMerge(
    {
      subject: "News from {{custom_values.brand}}",
      html: '<p>{{custom_values.brand}} {{custom_values.empty | team}}</p><a href="https://x.com/?b={{custom_values.brand}}">x</a>',
      text: "{{custom_values.brand}}",
    },
    values,
  );
  assert.ok(result.ok);
  assert.equal(result.content.subject, "News from Acme & Co");
  assert.equal(
    result.content.html,
    '<p>Acme &amp; Co team</p><a href="https://x.com/?b=Acme%20%26%20Co">x</a>',
  );
  assert.equal(result.content.text, "Acme & Co");
});

test("recipient-dependent tokens refuse the send instead of leaking braces", () => {
  const result = resolveCampaignMerge(
    {
      subject: "Hi {{contact.first_name | there}}",
      html: "<p>{{custom_fields.tier}}</p>",
      text: null,
    },
    values,
  );
  assert.equal(result.ok, false);
  assert.match(!result.ok ? result.error : "", /contact\.first_name/);
});

test("unknown or malformed tokens refuse the send", () => {
  for (const html of [
    "<p>{{custom_values.gone}}</p>",
    "<p>{{first_name}}</p>",
  ]) {
    const result = resolveCampaignMerge(
      { subject: "s", html, text: null },
      values,
    );
    assert.equal(result.ok, false);
  }
});

test("content without tokens is untouched", () => {
  const content = { subject: "s", html: "<p>hi</p>", text: null };
  assert.equal(campaignHasMergeTokens(content), false);
  const result = resolveCampaignMerge(content, []);
  assert.ok(result.ok);
  assert.deepEqual(result.content, content);
});

test("per-recipient sends keep contact tokens for the send step and still refuse unknown ones", () => {
  const options = { recipient: { customFields: [] } };
  const content = {
    subject: "Hi {{contact.first_name | there}}",
    html: "<p>{{contact.first_name}} at {{custom_values.brand}}</p>",
    text: null,
  };
  const ok = resolveCampaignMerge(content, values, options);
  assert.equal(ok.ok, true);
  const resolved = ok.ok ? ok.content : null;
  // Handed back as written: each recipient's copy is filled in at send time.
  assert.deepEqual(resolved, content);
  const bad = resolveCampaignMerge(
    { ...content, html: "<p>{{contact.nope}}</p>" },
    values,
    options,
  );
  assert.equal(bad.ok, false);
});
