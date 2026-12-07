import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMergeCatalog,
  type EmailTemplateBlock,
} from "@systemcraft/shared";
import { isPlausibleEmailAddress, runEmailChecks } from "./email-checks";
import { newBlock } from "./email-block-tree";
import { buildEmailPreset, EMAIL_PRESET_IDS } from "./email-presets";

const codes = (checks: ReturnType<typeof runEmailChecks>) =>
  checks.map((check) => check.code);

test("an empty document is a blocking error", () => {
  const checks = runEmailChecks({ blocks: [], plainText: "x" });
  assert.deepEqual(codes(checks), ["emptyDocument"]);
  assert.equal(checks[0]!.severity, "error");
});

test("reports each content problem with its block and orders errors first", () => {
  const image = { ...newBlock("image"), url: "http://x.test/a.png", alt: "" };
  const button = { ...newBlock("button"), label: "Go", url: "" };
  const text = newBlock("text");
  const checks = runEmailChecks({
    blocks: [image, button, text] as EmailTemplateBlock[],
    plainText: "",
  });
  assert.equal(checks[0]!.severity, "error");
  assert.deepEqual(
    [...codes(checks)].sort(),
    ["buttonUrl", "emptyText", "imageAlt", "insecureLink", "plainText"].sort(),
  );
  assert.equal(checks.find((c) => c.code === "buttonUrl")?.blockId, button.id);
  assert.equal(checks.find((c) => c.code === "plainText")?.blockId, undefined);
});

test("flags unsafe schemes, http links in text and very wide images", () => {
  const button = {
    ...newBlock("button"),
    label: "Go",
    url: "javascript:alert(1)",
  };
  const text = { ...newBlock("text"), text: "see http://a.test now" };
  const image = {
    ...newBlock("image"),
    url: "https://a.test/i.png",
    alt: "ok",
  };
  const wide = runEmailChecks({
    blocks: [button, text, image] as EmailTemplateBlock[],
    style: { width: 680 },
    plainText: "x",
  });
  assert.deepEqual([...codes(wide)].sort(), [
    "imageWide",
    "insecureLink",
    "invalidLink",
  ]);
  assert.equal(wide.find((c) => c.code === "imageWide")?.params?.width, 632);
  const normal = runEmailChecks({
    blocks: [image] as EmailTemplateBlock[],
    plainText: "x",
  });
  assert.deepEqual(codes(normal), []);
});

test("images inside columns are measured against their column", () => {
  const columns = newBlock("columns");
  if (columns.type !== "columns") throw new Error("unreachable");
  columns.cells = [
    [{ ...newBlock("image"), url: "https://a.test/i.png", alt: "" }],
    [],
  ] as typeof columns.cells;
  const checks = runEmailChecks({ blocks: [columns], plainText: "x" });
  assert.deepEqual(codes(checks), ["imageAlt"]);
});

test("test-send address validation is strict about single addresses", () => {
  assert.equal(isPlausibleEmailAddress("a@b.co"), true);
  assert.equal(isPlausibleEmailAddress(" a@b.co "), true);
  for (const bad of [
    "",
    "a",
    "a@b",
    "a@b.c",
    "a b@c.de",
    "a@b.de, c@d.de",
    "<a@b.de>",
  ]) {
    assert.equal(isPlausibleEmailAddress(bad), false, bad);
  }
});

test("every preset builds a valid block tree with unique ids", () => {
  for (const id of EMAIL_PRESET_IDS) {
    const document = buildEmailPreset(id, (key) => `${id}.${key}`);
    assert.equal(document.version, 1);
    assert.ok(document.blocks.length >= 5, id);
    const ids: string[] = [];
    for (const block of document.blocks) {
      ids.push(block.id);
      if (block.type === "columns") {
        assert.ok(block.cells.length >= 2 && block.cells.length <= 3);
        for (const child of block.cells.flat()) ids.push(child.id);
      }
    }
    assert.equal(new Set(ids).size, ids.length, id);
  }
  const withColumns = EMAIL_PRESET_IDS.filter((id) =>
    buildEmailPreset(id, (key) => key).blocks.some(
      (block) => block.type === "columns",
    ),
  );
  assert.ok(withColumns.length >= 3);
});

test("merge fields are validated against the catalog when one is given", () => {
  const catalog = {
    groups: buildMergeCatalog({
      customFields: [{ id: "f1", slug: "tier", name: "Tier" }],
    }),
  };
  const heading = {
    ...newBlock("heading"),
    text: "Hi {{contact.first_name | there}} {{contact.nickname}}",
  };
  const text = {
    ...newBlock("text"),
    text: "{{custom_fields.tier}} {{custom_fields.gone}} {{first_name}}",
  };
  const ok = {
    ...newBlock("button"),
    label: "Open {{contact.company}}",
    url: "https://a.test/p/{{custom_fields.tier}}?n={{contact.first_name}}",
  };
  const checks = runEmailChecks({
    blocks: [heading, text, ok] as EmailTemplateBlock[],
    plainText: "x",
    subject: "Hello {{contact.email}} {{custom_values.nope}}",
    merge: catalog,
  });
  assert.deepEqual(
    checks
      .filter((c) => c.code !== "mergePerRecipient")
      .map((c) => [c.code, c.blockId ?? "doc", c.params?.fields]),
    [
      ["mergeUnknown", heading.id, "{{contact.nickname}}"],
      ["mergeUnknown", text.id, "{{custom_fields.gone}}"],
      ["mergeMalformed", text.id, "{{first_name}}"],
      ["mergeUnknown", "doc", "{{custom_values.nope}}"],
    ],
  );
  assert.ok(
    checks
      .filter((c) => c.code !== "mergePerRecipient")
      .every((c) => c.severity === "error"),
  );
});

test("namespaces that could not load are not judged; no catalog means no merge checks", () => {
  const groups = buildMergeCatalog({});
  const heading = {
    ...newBlock("heading"),
    text: "{{custom_fields.tier}} {{custom_values.brand}}",
  };
  const run = (merge?: Parameters<typeof runEmailChecks>[0]["merge"]) =>
    runEmailChecks({
      blocks: [heading] as EmailTemplateBlock[],
      plainText: "x",
      merge,
    });
  const withoutNote = (list: ReturnType<typeof runEmailChecks>) =>
    codes(list).filter((code) => code !== "mergePerRecipient");
  assert.deepEqual(codes(run()), []);
  assert.deepEqual(
    withoutNote(
      run({ groups, skipNamespaces: ["custom_fields", "custom_values"] }),
    ),
    [],
  );
  assert.deepEqual(withoutNote(run({ groups })), ["mergeUnknown"]);
});

test("a merge field in the scheme or host of a link is an error", () => {
  const catalog = { groups: buildMergeCatalog({}) };
  const button = {
    ...newBlock("button"),
    label: "Go",
    url: "{{custom_values.link}}",
  };
  const image = {
    ...newBlock("image"),
    alt: "ok",
    url: "https://{{custom_values.host}}/a.png",
  };
  const checks = runEmailChecks({
    blocks: [button, image] as EmailTemplateBlock[],
    plainText: "x",
    merge: catalog,
  });
  assert.deepEqual(
    checks.map((c) => c.code).filter((code) => code === "mergeLinkOrigin"),
    ["mergeLinkOrigin", "mergeLinkOrigin"],
  );
});

test("recipient-dependent merge fields get a send-limit warning, custom values do not", () => {
  const catalog = { groups: buildMergeCatalog({}) };
  const text = { ...newBlock("text"), text: "Hi {{contact.first_name}}" };
  const values = { ...newBlock("text"), text: "{{custom_values.brand}}" };
  const run = (blocks: EmailTemplateBlock[]) =>
    runEmailChecks({
      blocks,
      plainText: "x",
      merge: { groups: catalog.groups, skipNamespaces: ["custom_values"] },
    });
  const checks = run([text] as EmailTemplateBlock[]);
  assert.deepEqual(codes(checks), ["mergePerRecipient"]);
  assert.equal(checks[0]!.severity, "warning");
  assert.deepEqual(codes(run([values] as EmailTemplateBlock[])), []);
});
