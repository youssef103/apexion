import assert from "node:assert/strict";
import test from "node:test";
import {
  GENERIC_MERGE_CONTACT,
  buildMergeCatalog,
  buildSampleContact,
  extractMergeTokens,
  findMalformedMergeTokens,
  findMergeTokensInUrlOrigin,
  formatMergeToken,
  neutralizeMergeTokens,
  parseMergeTokens,
  resolveMergeTokens,
  resolveMergeTokensInHtml,
  restoreMergeTokens,
  stripMergeTokens,
  truncateKeepingMergeTokens,
  validateMergeTokens,
  type MergeContext,
} from "./merge-fields.ts";

const FIELD_ID = "11111111-1111-4111-8111-111111111111";

const context: MergeContext = {
  contact: {
    name: "  Layla   Al Hassan ",
    companyName: "Acme",
    jobTitle: null,
    emails: [
      { value: "second@example.com", position: 1 },
      { value: "first@example.com", position: 0 },
    ],
    phones: [],
    customValues: [{ fieldId: FIELD_ID, value: "Gold" }],
  },
  customFields: [
    { id: FIELD_ID, slug: "loyalty-tier", name: "Loyalty tier", type: "text" },
    {
      id: "22222222-2222-4222-8222-222222222222",
      slug: "old",
      name: "Old",
      archivedAt: "2025-01-01",
    },
  ],
  customValues: [
    { key: "company.phone", name: "Company phone", value: "+1 555 0199" },
    { key: "empty", value: "" },
  ],
};

test("parses tokens with namespaces, dotted keys and fallbacks", () => {
  const text =
    "Hi {{contact.first_name | there}}, {{ custom_fields.loyalty-tier }} {{custom_values.company.phone}}";
  const tokens = parseMergeTokens(text);
  assert.deepEqual(
    tokens.map((t) => [t.id, t.fallback]),
    [
      ["contact.first_name", "there"],
      ["custom_fields.loyalty-tier", null],
      ["custom_values.company.phone", null],
    ],
  );
  assert.equal(text.slice(tokens[0]!.start, tokens[0]!.end), tokens[0]!.raw);
  assert.deepEqual(extractMergeTokens("{{contact.email}} {{contact.email}}"), [
    "contact.email",
  ]);
  assert.deepEqual(
    parseMergeTokens("plain text, {single} braces, {{nodot}}"),
    [],
  );
  assert.equal(
    formatMergeToken("contact.email", "a|b {x}"),
    "{{contact.email | a b x}}",
  );
});

test("resolves standard, custom field and custom value tokens", () => {
  assert.equal(
    resolveMergeTokens(
      "{{contact.first_name}} / {{contact.last_name}} / {{contact.full_name}} / {{contact.email}} / {{contact.company}}",
      context,
    ),
    "Layla / Al Hassan / Layla   Al Hassan / first@example.com / Acme",
  );
  assert.equal(
    resolveMergeTokens(
      "{{custom_fields.loyalty-tier}} {{custom_values.company.phone}}",
      context,
    ),
    "Gold +1 555 0199",
  );
});

test("missing values follow the onMissing policy; unknown tokens stay intact", () => {
  const text =
    "{{contact.phone | n/a}}|{{contact.job_title}}|{{custom_values.empty | x}}";
  assert.equal(resolveMergeTokens(text, context), "n/a||x");
  assert.equal(
    resolveMergeTokens(text, { ...context, onMissing: "empty" }),
    "||",
  );
  assert.equal(
    resolveMergeTokens(text, { ...context, onMissing: "keep" }),
    text,
  );
  const unknown =
    "{{contact.nickname}} {{custom_fields.nope | x}} {{other.thing}} {{first_name}}";
  for (const onMissing of ["fallback", "keep", "empty"] as const) {
    assert.equal(
      resolveMergeTokens(unknown, { ...context, onMissing }),
      unknown,
    );
  }
  assert.equal(
    resolveMergeTokens("{{contact.first_name | there}}", {}),
    "there",
  );
});

test("html mode escapes values and fallbacks", () => {
  const hostile: MergeContext = {
    contact: { name: `<img src=x onerror=alert(1)> "Bob" & 'Co'` },
  };
  const out = resolveMergeTokens("<p>{{contact.full_name}}</p>", {
    ...hostile,
    mode: "html",
  });
  assert.equal(
    out,
    "<p>&lt;img src=x onerror=alert(1)&gt; &quot;Bob&quot; &amp; &#39;Co&#39;</p>",
  );
  // The fallback arrives already escaped in rendered HTML: decoded once, escaped once.
  assert.equal(
    resolveMergeTokens("{{contact.phone | Tom &amp; Jerry&#39;s}}", {
      mode: "html",
    }),
    "Tom &amp; Jerry&#39;s",
  );
  assert.equal(
    resolveMergeTokens("{{contact.phone | <b>x</b>}}", { mode: "html" }),
    "&lt;b&gt;x&lt;/b&gt;",
  );
});

test("values are never re-scanned for tokens", () => {
  const nested: MergeContext = {
    customValues: [
      { key: "a", value: "{{custom_values.b}}" },
      { key: "b", value: "SECRET" },
    ],
  };
  assert.equal(
    resolveMergeTokens("{{custom_values.a}}", nested),
    "{{custom_values.b}}",
  );
  const html = resolveMergeTokens("{{custom_values.a}}", {
    ...nested,
    mode: "html",
  });
  assert.deepEqual(parseMergeTokens(html), []);
  assert.equal(resolveMergeTokens(html, { ...nested, mode: "html" }), html);
});

test("singleLine removes line breaks and control characters", () => {
  const out = resolveMergeTokens("Hi {{contact.full_name}}", {
    contact: { name: "Bob\r\nBcc: evil@example.com\u0000" },
    singleLine: true,
  });
  assert.equal(out, "Hi Bob Bcc: evil@example.com");
});

test("resolveMergeTokensInHtml encodes URL positions and escapes text positions", () => {
  const ctx: MergeContext = {
    contact: { name: `Zoë "Q" & <Co>`, emails: [{ value: "a+b@example.com" }] },
  };
  const html = `<p title="{{contact.first_name}}">{{contact.full_name}}</p><a href="https://x.com/?n={{contact.full_name}}&amp;e={{contact.email}}">go</a><img src='https://x.com/{{contact.first_name | z}}.png'>`;
  const out = resolveMergeTokensInHtml(html, ctx);
  assert.equal(
    out,
    `<p title="Zoë">Zoë &quot;Q&quot; &amp; &lt;Co&gt;</p><a href="https://x.com/?n=Zo%C3%AB%20%22Q%22%20%26%20%3CCo%3E&amp;e=a%2Bb%40example.com">go</a><img src='https://x.com/Zo%C3%AB.png'>`,
  );
  // A value can never inject a scheme: it is encoded, so it is not a URL scheme anymore.
  const evil = resolveMergeTokensInHtml('<a href="{{custom_values.u}}">x</a>', {
    customValues: [{ key: "u", value: "javascript:alert(1)" }],
  });
  assert.equal(evil, '<a href="javascript%3Aalert%281%29">x</a>');
});

test("catalog lists the standard group and only active custom items", () => {
  const catalog = buildMergeCatalog(context);
  assert.deepEqual(
    catalog.map((group) => group.id),
    ["contact", "custom_fields", "custom_values"],
  );
  assert.equal(catalog[0]!.items[0]!.token, "{{contact.first_name}}");
  assert.deepEqual(
    catalog[1]!.items.map((item) => item.id),
    ["custom_fields.loyalty-tier"],
  );
  assert.equal(catalog[2]!.items[0]!.label, "Company phone");
  assert.deepEqual(
    buildMergeCatalog({}).map((g) => g.id),
    ["contact"],
  );
});

test("sample contact fills each active custom field", () => {
  const sample = buildSampleContact(context.customFields);
  assert.equal(sample.customValues?.length, 1);
  assert.equal(
    resolveMergeTokens(
      "{{custom_fields.loyalty-tier}} {{contact.first_name}}",
      {
        contact: sample,
        customFields: context.customFields,
      },
    ),
    "Loyalty tier Alex",
  );
  assert.equal(GENERIC_MERGE_CONTACT.name, "Alex Morgan");
});

test("validation reports unknown, malformed and skipped namespaces", () => {
  const catalog = buildMergeCatalog(context);
  const text =
    "{{contact.first_name}} {{contact.nick}} {{custom_fields.gone}} {{custom_values.company.phone}} {{foo.bar}} {{first_name}} {{contact.}}";
  const result = validateMergeTokens(text, catalog);
  assert.equal(result.ok, false);
  assert.deepEqual(
    result.unknown.map((issue) => [issue.id, issue.reason]),
    [
      ["contact.nick", "unknownKey"],
      ["custom_fields.gone", "unknownKey"],
      ["foo.bar", "unknownNamespace"],
    ],
  );
  assert.deepEqual(result.malformed, ["{{first_name}}", "{{contact.}}"]);
  const partial = validateMergeTokens(text, catalog, {
    skipNamespaces: ["custom_fields"],
  });
  assert.deepEqual(
    partial.unknown.map((issue) => issue.id),
    ["contact.nick", "foo.bar"],
  );
  assert.equal(
    validateMergeTokens("{{contact.EMAIL}} plain", catalog).ok,
    true,
  );
  assert.deepEqual(findMalformedMergeTokens("no braces"), []);
});

test("tokens in a URL origin are found; path and query are allowed", () => {
  assert.equal(
    findMergeTokensInUrlOrigin("https://x.com/a?n={{contact.first_name}}")
      .length,
    0,
  );
  assert.equal(
    findMergeTokensInUrlOrigin("/thanks/{{contact.first_name}}").length,
    0,
  );
  assert.equal(
    findMergeTokensInUrlOrigin("https://{{custom_values.host}}/a").length,
    1,
  );
  assert.equal(findMergeTokensInUrlOrigin("{{custom_values.link}}").length, 1);
  assert.equal(
    findMergeTokensInUrlOrigin("https://x.com{{custom_values.path}}").length,
    1,
  );
});

test("truncation never splits a token", () => {
  const text = "Hello {{contact.first_name | there}} friend";
  assert.equal(truncateKeepingMergeTokens(text, 20), "Hello ");
  assert.equal(truncateKeepingMergeTokens(text, 100), text);
  assert.equal(
    truncateKeepingMergeTokens(text, 36),
    "Hello {{contact.first_name | there}}",
  );
});

test("strip and neutralize handle hallucinated tokens", () => {
  assert.equal(
    stripMergeTokens(
      "Hi {{contact.first_name | friend}}, welcome {{contact.company}}!",
    ),
    "Hi friend, welcome!",
  );
  const allowed = new Set(["contact.first_name"]);
  assert.equal(
    neutralizeMergeTokens(
      "Hi {{contact.first_name}} {{contact.nick | pal}} {{broken}}.",
      allowed,
    ),
    "Hi {{contact.first_name}} pal.",
  );
  const same = "Hi {{contact.first_name}}";
  assert.equal(neutralizeMergeTokens(same, allowed), same);
});

test("restore keeps tokens through rewrites and translations", () => {
  const original =
    "Hi {{contact.first_name | there}}, your tier is {{custom_fields.loyalty-tier}}";
  // Reordered and translated fallback: accepted.
  assert.equal(
    restoreMergeTokens(
      original,
      "مستواك {{custom_fields.loyalty-tier}} يا {{contact.first_name | صديقي}}",
    ),
    "مستواك {{custom_fields.loyalty-tier}} يا {{contact.first_name | صديقي}}",
  );
  // Mangled names are put back.
  assert.equal(
    restoreMergeTokens(
      original,
      "مرحبا {{ جهة_الاتصال.الاسم | صديقي }}، مستواك {{custom_fields.loyalty-tier}}",
    ),
    "مرحبا {{contact.first_name | صديقي}}، مستواك {{custom_fields.loyalty-tier}}",
  );
  // Dropped or invented tokens cannot be reconciled.
  assert.equal(restoreMergeTokens(original, "Hi there"), null);
  assert.equal(
    restoreMergeTokens(
      original,
      "Hi {{contact.first_name}} {{contact.email}} {{custom_fields.loyalty-tier}}",
    ),
    null,
  );
  assert.equal(restoreMergeTokens("plain", "plain {{contact.email}}"), null);
  assert.equal(restoreMergeTokens("plain", "plain two"), "plain two");
});

test("restore tolerates malformed braces that were already in the original", () => {
  assert.equal(
    restoreMergeTokens(
      "Use {{first_name}} here",
      "Utilisez {{first_name}} ici",
    ),
    "Utilisez {{first_name}} ici",
  );
  assert.equal(
    restoreMergeTokens("Use {{first_name}} here", "Use it here"),
    null,
  );
});
