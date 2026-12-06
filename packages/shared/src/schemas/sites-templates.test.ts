import assert from "node:assert/strict";
import test from "node:test";
import {
  type SiteTemplateSection,
  SITE_TEMPLATE_LIMITS,
  createSiteTemplateSchema,
  listSiteTemplatesSchema,
  reidSiteTemplate,
  reidSiteTemplatePagePayload,
  reidSiteTemplateSection,
  siteTemplatePagePayloadSchema,
  siteTemplateSchema,
  siteTemplateSectionSchema,
} from "./sites-templates.ts";

const ids = (() => {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
})();

function section(): SiteTemplateSection {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Hero",
    columns: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        blocks: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            type: "heading",
            content: "Hi",
            settings: {},
          },
          {
            id: "44444444-4444-4444-8444-444444444444",
            type: "text",
            content: "Body",
            settings: { color: "#112233" },
          },
        ],
      },
    ],
    settings: { background: "#ffffff" },
  };
}

test("a section payload uses the document's section schema", () => {
  assert.equal(siteTemplateSectionSchema.safeParse(section()).success, true);
  assert.equal(
    siteTemplateSectionSchema.safeParse({ ...section(), extra: 1 }).success,
    false,
    "strict: unknown keys are rejected",
  );
  assert.equal(
    siteTemplateSectionSchema.safeParse({ ...section(), columns: [] }).success,
    false,
  );
});

test("create accepts section and page templates and trims the name", () => {
  const sectionTemplate = createSiteTemplateSchema.parse({
    kind: "section",
    name: "  Hero  ",
    payload: section(),
  });
  assert.equal(sectionTemplate.name, "Hero");
  const pageTemplate = createSiteTemplateSchema.parse({
    kind: "page",
    name: "Landing",
    siteKind: "funnels",
    payload: { sections: [section()] },
  });
  assert.equal(pageTemplate.kind, "page");
  assert.deepEqual(
    (pageTemplate.payload as { blocks: unknown[] }).blocks,
    [],
    "blocks default to empty",
  );
});

test("create rejects bad names, kinds, payloads and thumbnails", () => {
  const base = { kind: "section", name: "x", payload: section() };
  assert.equal(createSiteTemplateSchema.safeParse(base).success, true);
  assert.equal(
    createSiteTemplateSchema.safeParse({ ...base, name: "   " }).success,
    false,
  );
  assert.equal(
    createSiteTemplateSchema.safeParse({
      ...base,
      name: "n".repeat(SITE_TEMPLATE_LIMITS.maxNameLength + 1),
    }).success,
    false,
  );
  assert.equal(
    createSiteTemplateSchema.safeParse({ ...base, kind: "site" }).success,
    false,
  );
  // A page payload is not a valid section payload and vice versa.
  assert.equal(
    createSiteTemplateSchema.safeParse({
      ...base,
      payload: { blocks: [] },
    }).success,
    false,
  );
  assert.equal(
    createSiteTemplateSchema.safeParse({
      kind: "page",
      name: "p",
      payload: section(),
    }).success,
    false,
  );
  for (const thumbnail of [
    "javascript:alert(1)",
    "http://insecure.example/x.png",
    "//evil.example/x.png",
    "data:image/png;base64,AAAA",
  ]) {
    assert.equal(
      createSiteTemplateSchema.safeParse({ ...base, thumbnail }).success,
      false,
      thumbnail,
    );
  }
  for (const thumbnail of ["https://cdn.example/x.png", "/media/x.png"]) {
    assert.equal(
      createSiteTemplateSchema.safeParse({ ...base, thumbnail }).success,
      true,
      thumbnail,
    );
  }
  assert.equal(
    createSiteTemplateSchema.safeParse({ ...base, workspaceId: "other" })
      .success,
    false,
    "the workspace never comes from the client",
  );
});

test("create caps the serialized payload size", () => {
  const big = section();
  big.columns[0]!.blocks = Array.from({ length: 30 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    type: "text",
    content: "x".repeat(19_000),
    settings: {},
  }));
  const result = createSiteTemplateSchema.safeParse({
    kind: "section",
    name: "big",
    payload: big,
  });
  assert.equal(result.success, false);
  assert.ok(
    JSON.stringify(big).length > SITE_TEMPLATE_LIMITS.maxPayloadChars,
    "fixture exceeds the cap",
  );
});

test("page payloads cap blocks and sections", () => {
  const block = section().columns[0]!.blocks[0]!;
  assert.equal(
    siteTemplatePagePayloadSchema.safeParse({
      blocks: Array.from({ length: 501 }, () => block),
    }).success,
    false,
  );
});

test("stored templates parse back; list input is bounded", () => {
  const stored = {
    id: "55555555-5555-4555-8555-555555555555",
    kind: "section",
    name: "Hero",
    description: null,
    siteKind: null,
    thumbnail: null,
    payload: section(),
    createdAt: "2026-12-05T10:00:00Z",
    updatedAt: "2026-12-05T10:00:00Z",
  };
  assert.equal(siteTemplateSchema.safeParse(stored).success, true);
  assert.equal(
    siteTemplateSchema.safeParse({ ...stored, payload: { blocks: [] } })
      .success,
    false,
  );
  assert.deepEqual(listSiteTemplatesSchema.parse({}), {
    page: 1,
    pageSize: 50,
  });
  assert.equal(
    listSiteTemplatesSchema.safeParse({ pageSize: 101 }).success,
    false,
  );
  assert.equal(listSiteTemplatesSchema.safeParse({ kind: "x" }).success, false);
});

test("re-id gives every section, column and block a fresh uuid", () => {
  const original = section();
  const copy = reidSiteTemplateSection(original, ids);
  const collect = (value: typeof original) => [
    value.id,
    ...value.columns.flatMap((column) => [
      column.id,
      ...column.blocks.map((block) => block.id),
    ]),
  ];
  const before = collect(original);
  const after = collect(copy);
  assert.equal(after.length, before.length);
  assert.equal(new Set(after).size, after.length, "all unique");
  for (const id of after) assert.ok(!before.includes(id), "none reused");
  assert.equal(siteTemplateSectionSchema.safeParse(copy).success, true);
  assert.equal(copy.name, original.name);
  assert.deepEqual(copy.settings, original.settings);
  assert.equal(copy.columns[0]!.blocks[1]!.content, "Body");
  assert.equal(
    original.id,
    "11111111-1111-4111-8111-111111111111",
    "input untouched",
  );
});

test("re-id of a page payload covers flat blocks and sections", () => {
  const payload = siteTemplatePagePayloadSchema.parse({
    blocks: section().columns[0]!.blocks,
    sections: [section(), section()],
  });
  const copy = reidSiteTemplatePagePayload(payload, ids);
  const all = [
    ...copy.blocks.map((block) => block.id),
    ...(copy.sections ?? []).flatMap((s) => [
      s.id,
      ...s.columns.flatMap((c) => [c.id, ...c.blocks.map((b) => b.id)]),
    ]),
  ];
  assert.equal(all.length, 2 + 2 * 4);
  assert.equal(new Set(all).size, all.length);
  assert.equal(siteTemplatePagePayloadSchema.safeParse(copy).success, true);
});

test("re-id with the default id source produces valid uuids", () => {
  const copy = reidSiteTemplate({ kind: "section", payload: section() });
  assert.equal(siteTemplateSectionSchema.safeParse(copy).success, true);
  const twice = reidSiteTemplate({ kind: "section", payload: section() });
  assert.notEqual(
    (copy as { id: string }).id,
    (twice as { id: string }).id,
    "each insert gets its own ids",
  );
});
