import assert from "node:assert/strict";
import test from "node:test";
import {
  KNOWLEDGE_FILE_TYPES,
  KNOWLEDGE_MAX_FILE_BYTES_DEFAULT,
  KNOWLEDGE_MAX_FILE_BYTES_MAX,
  knowledgeFileTypeSchema,
  knowledgeSettingsSchema,
} from "./knowledge-settings.ts";

const MIB = 1024 * 1024;

test("exposes the 10 MiB default and 20 MiB ceiling and the four types", () => {
  assert.equal(KNOWLEDGE_MAX_FILE_BYTES_DEFAULT, 10_485_760);
  assert.equal(KNOWLEDGE_MAX_FILE_BYTES_MAX, 20_971_520);
  assert.deepEqual(KNOWLEDGE_FILE_TYPES, [".pdf", ".docx", ".md", ".txt"]);
});

test("accepts the default settings and a smaller limit", () => {
  const settings = {
    maxFileBytes: KNOWLEDGE_MAX_FILE_BYTES_DEFAULT,
    enabledTypes: [...KNOWLEDGE_FILE_TYPES],
  };
  assert.deepEqual(knowledgeSettingsSchema.parse(settings), settings);
  assert.deepEqual(
    knowledgeSettingsSchema.parse({ maxFileBytes: MIB, enabledTypes: [] }),
    { maxFileBytes: MIB, enabledTypes: [] },
  );
});

test("accepts the hard ceiling and rejects one byte above it", () => {
  assert.equal(
    knowledgeSettingsSchema.safeParse({
      maxFileBytes: KNOWLEDGE_MAX_FILE_BYTES_MAX,
      enabledTypes: [],
    }).success,
    true,
  );
  const over = knowledgeSettingsSchema.safeParse({
    maxFileBytes: KNOWLEDGE_MAX_FILE_BYTES_MAX + 1,
    enabledTypes: [],
  });
  assert.equal(over.success, false);
});

test("rejects non-positive, non-integer, and non-number limits", () => {
  for (const maxFileBytes of [0, -1, 10.5, Number.NaN, "100"]) {
    const parsed = knowledgeSettingsSchema.safeParse({
      maxFileBytes,
      enabledTypes: [],
    });
    assert.equal(parsed.success, false, String(maxFileBytes));
  }
});

test("an empty enabled-type list is valid", () => {
  const parsed = knowledgeSettingsSchema.safeParse({
    maxFileBytes: MIB,
    enabledTypes: [],
  });
  assert.equal(parsed.success, true);
});

test("accepts subsets of the supported types and rejects unknown ones", () => {
  assert.equal(knowledgeFileTypeSchema.safeParse(".docx").success, true);
  const subset = knowledgeSettingsSchema.safeParse({
    maxFileBytes: MIB,
    enabledTypes: [".pdf", ".md"],
  });
  assert.equal(subset.success, true);

  for (const type of [".exe", "pdf", "PDF", ".doc", ""]) {
    const parsed = knowledgeSettingsSchema.safeParse({
      maxFileBytes: MIB,
      enabledTypes: [type],
    });
    assert.equal(parsed.success, false, String(type));
  }
});
