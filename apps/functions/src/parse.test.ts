import assert from "node:assert/strict";
import test from "node:test";
import { DOCX_REASONS } from "./docx.ts";
import { HANDBOOK_DOCX, EMPTY_DOCX } from "./docx-fixture.ts";
import {
  documentExtensionForContentType,
  INGEST_REASONS,
  IngestError,
  parseFile,
} from "./parse.ts";

test("extracts raw text from a DOCX without rendering HTML", async () => {
  const text = await parseFile(".docx", new Uint8Array(HANDBOOK_DOCX));
  assert.equal(text, "Hello handbook\n\nSecond paragraph");
});

test("fails readably on damaged DOCX bytes", async () => {
  await assert.rejects(
    parseFile(".docx", new Uint8Array(Buffer.from("not a zip file"))),
    (error: unknown) =>
      error instanceof IngestError && error.reason === DOCX_REASONS.damaged,
  );
});

test("fails with no text on an empty DOCX", async () => {
  await assert.rejects(
    parseFile(".docx", new Uint8Array(EMPTY_DOCX)),
    (error: unknown) =>
      error instanceof IngestError && error.reason === INGEST_REASONS.noText,
  );
});

test("maps document content types to source file extensions", () => {
  assert.equal(documentExtensionForContentType("application/pdf"), ".pdf");
  assert.equal(
    documentExtensionForContentType(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ),
    ".docx",
  );
  assert.equal(
    documentExtensionForContentType("text/markdown; charset=utf-8"),
    ".md",
  );
  assert.equal(documentExtensionForContentType("text/plain"), ".txt");
  for (const type of [
    null,
    "",
    "text/html; charset=utf-8",
    "application/octet-stream",
    "text/html",
  ]) {
    assert.equal(documentExtensionForContentType(type), null, String(type));
  }
});
