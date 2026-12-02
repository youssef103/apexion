import assert from "node:assert/strict";
import { test } from "node:test";
import { inlinePreviewKind } from "./preview-kind.ts";

test("images, video, audio, and pdf use their own preview", () => {
  assert.equal(
    inlinePreviewKind({ mime: "image/png", name: "a.png" }),
    "image",
  );
  assert.equal(
    inlinePreviewKind({ mime: "video/mp4", name: "a.mp4" }),
    "video",
  );
  assert.equal(
    inlinePreviewKind({ mime: "audio/mpeg", name: "a.mp3" }),
    "audio",
  );
  assert.equal(
    inlinePreviewKind({ mime: "application/pdf", name: "notes.pdf" }),
    "pdf",
  );
});

test("markdown and plain text are readable, html is not", () => {
  assert.equal(
    inlinePreviewKind({ mime: "text/markdown", name: "readme.md" }),
    "markdown",
  );
  assert.equal(
    inlinePreviewKind({ mime: "text/plain", name: "notes.txt" }),
    "text",
  );
  assert.equal(
    inlinePreviewKind({ mime: "text/csv", name: "rows.csv" }),
    "text",
  );
  assert.equal(
    inlinePreviewKind({ mime: "application/octet-stream", name: "readme.md" }),
    "markdown",
  );
  assert.equal(
    inlinePreviewKind({ mime: "text/html", name: "page.html" }),
    "none",
  );
});

test("archives and word documents have no inline preview", () => {
  assert.equal(
    inlinePreviewKind({ mime: "application/zip", name: "bundle.zip" }),
    "none",
  );
  assert.equal(
    inlinePreviewKind({
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      name: "brief.docx",
    }),
    "none",
  );
});
