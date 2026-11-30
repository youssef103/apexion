import assert from "node:assert/strict";
import { test } from "node:test";
import { mediaUploadMime } from "./upload-mime.ts";

test("prefers a real browser type over a mismatched extension", () => {
  assert.equal(
    mediaUploadMime({ name: "notes.bin", type: "application/pdf" }),
    "application/pdf",
  );
});

test("uses the extension when the browser sends a generic type", () => {
  assert.equal(
    mediaUploadMime({ name: "readme.md", type: "" }),
    "text/markdown",
  );
  assert.equal(
    mediaUploadMime({ name: "clip.mov", type: "application/octet-stream" }),
    "video/quicktime",
  );
});

test("rejects types that cannot be stored", () => {
  assert.equal(mediaUploadMime({ name: "page.html", type: "text/html" }), null);
  assert.equal(mediaUploadMime({ name: "app.exe", type: "" }), null);
});
