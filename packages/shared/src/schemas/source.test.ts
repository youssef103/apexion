import assert from "node:assert/strict";
import test from "node:test";
import {
  createSourceUploadSchema,
  parseSourceStorageKey,
  SOURCE_FILE_TYPES,
  SOURCE_KINDS,
  SOURCE_MAX_BYTES,
  SOURCE_TITLE_MAX_LENGTH,
  sourceFileExtension,
  sourceFileNameSchema,
  sourceNameFromUrl,
  sourceSchema,
  sourceUrlSchema,
} from "./source.ts";
import {
  KNOWLEDGE_MAX_FILE_BYTES_DEFAULT,
  KNOWLEDGE_MAX_FILE_BYTES_MAX,
  knowledgeFileTypeSchema,
} from "./knowledge-settings.ts";

const FILE_SOURCE = {
  id: "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f",
  kind: "file",
  name: "handbook.pdf",
  status: "ready",
  error: null,
  size: 1024,
  chunkCount: 3,
  knowledgeBaseId: null,
  refreshCadence: "off",
  crawlRoot: null,
  question: null,
  answer: null,
  gapCount: 0,
  conflictCount: 0,
  createdAt: "2026-11-14T00:00:00.000Z",
  updatedAt: "2026-11-14T00:00:00.000Z",
};

test("maps file and text sources to a null URL and links to their URL", () => {
  assert.deepEqual(sourceSchema.parse(FILE_SOURCE), {
    ...FILE_SOURCE,
    url: null,
  });
  assert.deepEqual(
    sourceSchema.parse({ ...FILE_SOURCE, kind: "text", name: "Policy" }),
    { ...FILE_SOURCE, kind: "text", name: "Policy", url: null },
  );
  const link = {
    ...FILE_SOURCE,
    kind: "link",
    name: "example.com/handbook",
    size: 0,
    url: "https://example.com/handbook",
  };
  assert.deepEqual(sourceSchema.parse(link), link);
});

test("still resolves the file extensions uploads support", () => {
  assert.equal(sourceFileExtension("handbook.pdf"), ".pdf");
  assert.equal(sourceFileExtension("NOTES.TXT"), ".txt");
  assert.equal(sourceFileExtension("readme.md"), ".md");
  assert.equal(sourceFileExtension("Handbook.DOCX"), ".docx");
  assert.equal(sourceFileExtension("handbook"), null);
  assert.equal(sourceFileExtension("handbook.doc"), null);
  assert.deepEqual(Object.keys(SOURCE_FILE_TYPES).sort(), [
    ".docx",
    ".md",
    ".pdf",
    ".txt",
  ]);
});

test("parses source storage keys for every supported extension", () => {
  for (const extension of Object.keys(SOURCE_FILE_TYPES)) {
    assert.equal(knowledgeFileTypeSchema.safeParse(extension).success, true);
    const key = `workspaces/5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f/sources/1a2b3c4d-5e6f-4a9b-8c7d-2b3c4d5e6f7a${extension}`;
    assert.deepEqual(parseSourceStorageKey(key), {
      workspaceId: "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f",
      sourceId: "1a2b3c4d-5e6f-4a9b-8c7d-2b3c4d5e6f7a",
      extension,
    });
  }
  assert.equal(parseSourceStorageKey("workspaces/x/sources/y.pdf"), null);
  assert.equal(
    parseSourceStorageKey(
      "workspaces/5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f/sources/1a2b3c4d-5e6f-4a9b-8c7d-2b3c4d5e6f7a.exe",
    ),
    null,
  );
});

test("accepts uploads up to the 20 MB hard ceiling, not the workspace default", () => {
  assert.equal(SOURCE_MAX_BYTES, KNOWLEDGE_MAX_FILE_BYTES_DEFAULT);
  assert.equal(
    createSourceUploadSchema.safeParse({
      name: "handbook.docx",
      size: KNOWLEDGE_MAX_FILE_BYTES_MAX,
    }).success,
    true,
  );
  assert.equal(
    createSourceUploadSchema.safeParse({
      name: "handbook.docx",
      size: KNOWLEDGE_MAX_FILE_BYTES_MAX + 1,
    }).success,
    false,
  );
  assert.equal(
    createSourceUploadSchema.safeParse({ name: "handbook.docx", size: 0 })
      .success,
    false,
  );
});

test("accepts DOCX file names and keeps rejecting unsupported ones", () => {
  assert.equal(sourceFileNameSchema.safeParse("handbook.docx").success, true);
  for (const name of ["handbook.doc", "handbook", "handbook.exe"]) {
    assert.equal(
      createSourceUploadSchema.safeParse({ name, size: 1024 }).success,
      false,
      name,
    );
  }
});

test("accepts the link kind and rejects unknown kinds", () => {
  assert.ok(SOURCE_KINDS.includes("link"));
  const link = {
    ...FILE_SOURCE,
    kind: "link",
    name: "Handbook",
    size: 0,
    url: "https://example.com/handbook",
  };
  assert.deepEqual(sourceSchema.parse(link), link);
  assert.equal(
    sourceSchema.safeParse({ ...FILE_SOURCE, kind: "widget" }).success,
    false,
  );
});

test("accepts http and https URLs", () => {
  for (const url of [
    "https://example.com/handbook.pdf",
    "http://example.com/docs",
  ]) {
    assert.equal(sourceUrlSchema.safeParse(url).success, true, url);
  }
});

test("rejects non-http(s), malformed, and empty URLs", () => {
  for (const url of [
    "javascript:alert(1)",
    "ftp://example.com/doc.pdf",
    "file:///etc/passwd",
    "not a url",
    "//example.com/doc.pdf",
    "",
    "   ",
  ]) {
    assert.equal(sourceUrlSchema.safeParse(url).success, false, url);
  }
});

test("rejects URLs that include a username or password", () => {
  for (const url of [
    "https://user:pass@example.com/handbook.pdf",
    "https://user@example.com/docs",
    "http://:secret@example.com/docs",
    "https://user:@example.com/docs",
  ]) {
    assert.equal(sourceUrlSchema.safeParse(url).success, false, url);
  }
});

test("keeps accepting URLs with userinfo-like text outside the authority", () => {
  assert.equal(
    sourceUrlSchema.safeParse("https://example.com/docs?user=me").success,
    true,
  );
});

test("derives a readable name from a link's URL", () => {
  for (const [url, name] of [
    ["https://example.com/handbook.pdf", "handbook.pdf"],
    ["https://example.com/docs/Runbook.docx", "Runbook.docx"],
    ["https://www.example.com/", "example.com"],
    ["https://example.com", "example.com"],
    ["https://example.com/docs", "example.com/docs"],
    ["https://example.com/docs/", "example.com/docs"],
    ["https://example.com/FAQ%20page", "example.com/FAQ page"],
  ] as const) {
    assert.equal(sourceNameFromUrl(url), name, url);
  }
});

test("keeps the derived name inside the title limit", () => {
  const name = sourceNameFromUrl(
    `https://example.com/${"long".repeat(60)}.pdf`,
  );
  assert.ok(name.length <= SOURCE_TITLE_MAX_LENGTH, name);
  assert.equal(name.endsWith("…"), true);
});
