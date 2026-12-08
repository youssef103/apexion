import assert from "node:assert/strict";
import test from "node:test";
import {
  PAGE_BUILDER_BLOCK_TYPES,
  duplicateBlockInPage,
  duplicateSectionInPage,
  mapPageBlocks,
  normalizeSections,
  removeBlockFromPage,
  removeSectionFromPage,
  updateBlockInPage,
  type BuilderPage,
} from "./page-builder-blocks";

let counter = 0;
const id = () => `id-${++counter}`;

const page: BuilderPage = {
  id: "page",
  name: "Page",
  slug: "page",
  blocks: [],
  seo: { title: "", description: "" },
  sections: [
    {
      id: "s1",
      name: "Hero",
      settings: { background: "#111111" },
      columns: [
        {
          id: "c1",
          blocks: [
            {
              id: "b1",
              type: "heading",
              content: "Hi",
              settings: { color: "#fff" },
            },
          ],
        },
      ],
    },
  ],
};

test("page builder exposes every schema block, including forms, in Quick add", () => {
  assert.deepEqual(PAGE_BUILDER_BLOCK_TYPES, [
    "heading",
    "text",
    "button",
    "image",
    "form",
    "video",
    "divider",
    "spacer",
    "countdown",
    "popup",
    "testimonial",
    "faq",
    "logos",
    "booking",
  ]);
});

test("duplicating a block inserts an independent copy right after it", () => {
  const result = duplicateBlockInPage(page, "b1", id);
  const blocks = result.page.sections![0]!.columns[0]!.blocks;
  assert.equal(blocks.length, 2);
  assert.equal(blocks[1]!.id, result.blockId);
  assert.notEqual(blocks[1]!.id, blocks[0]!.id);
  assert.notEqual(blocks[1]!.settings, blocks[0]!.settings);
  assert.equal(duplicateBlockInPage(page, "missing", id).blockId, null);
});

test("duplicating a section deep-copies ids, blocks and settings", () => {
  const result = duplicateSectionInPage(
    page,
    "s1",
    (name) => `${name} copy`,
    id,
  );
  const sections = result.page.sections!;
  assert.equal(sections.length, 2);
  assert.equal(sections[1]!.name, "Hero copy");
  assert.equal(sections[1]!.settings?.background, "#111111");
  assert.notEqual(sections[1]!.columns[0]!.id, "c1");
  assert.notEqual(sections[1]!.columns[0]!.blocks[0]!.id, "b1");
});

test("removing a section removes its blocks instead of moving them to another section", () => {
  const second = {
    id: "s2",
    name: "Footer",
    settings: {},
    columns: [
      {
        id: "c2",
        blocks: [
          { id: "b2", type: "text" as const, content: "Keep", settings: {} },
        ],
      },
    ],
  };
  const source = { ...page, sections: [...page.sections!, second] };
  const result = removeSectionFromPage(source, "s1", id);
  assert.deepEqual(
    result.sections?.map((section) => section.id),
    ["s2"],
  );
  assert.deepEqual(
    result.sections?.[0]?.columns[0]?.blocks.map((block) => block.id),
    ["b2"],
  );
});

test("removing a section also removes its ids from the legacy flat block copy", () => {
  const source = {
    ...page,
    blocks: [page.sections![0]!.columns[0]!.blocks[0]!],
  };
  const result = removeSectionFromPage(source, "s1", id);
  assert.deepEqual(result.blocks, []);
});

test("removing the last section leaves one empty section for the builder", () => {
  const result = removeSectionFromPage(page, "s1", id);
  assert.equal(result.sections?.length, 1);
  assert.deepEqual(result.sections?.[0]?.columns[0]?.blocks, []);
});

test("normalizing sections keeps their styling", () => {
  assert.equal(
    normalizeSections(page.sections)[0]!.settings?.background,
    "#111111",
  );
});

test("updating a block keeps the identity of every untouched section, column and block", () => {
  const two: BuilderPage = {
    ...page,
    sections: [
      ...page.sections!,
      {
        id: "s2",
        name: "Other",
        settings: {},
        columns: [
          {
            id: "c2",
            blocks: [{ id: "b2", type: "text", content: "x", settings: {} }],
          },
        ],
      },
    ],
  };
  const next = updateBlockInPage(two, "b1", { content: "Changed" });
  assert.equal(next.sections![0]!.columns[0]!.blocks[0]!.content, "Changed");
  assert.equal(next.sections![1], two.sections![1]);
  assert.equal(updateBlockInPage(two, "missing", { content: "x" }), two);
  const removed = removeBlockFromPage(two, "b1");
  assert.equal(removed.sections![1], two.sections![1]);
  assert.equal(removed.sections![0]!.columns[0]!.blocks.length, 0);
  assert.equal(removeBlockFromPage(two, "missing"), two);
  assert.equal(
    mapPageBlocks(two, (blocks) => blocks),
    two,
  );
});
