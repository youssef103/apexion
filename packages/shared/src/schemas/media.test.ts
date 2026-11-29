import assert from "node:assert/strict";
import test from "node:test";
import {
  mediaConfirmUploadSchema,
  mediaCreateFolderSchema,
  mediaMimeSchema,
  mediaSortSchema,
  mediaTypeFilterSchema,
  mediaUpdateFileSchema,
  MEDIA_MAX_FILE_BYTES,
} from "./media.ts";

test("media MIME allowlist excludes executable and HTML types", () => {
  for (const mime of ["image/png", "application/pdf", "video/mp4"]) {
    assert.equal(mediaMimeSchema.safeParse(mime).success, true, mime);
  }
  for (const mime of [
    "text/html",
    "application/javascript",
    "image/svg+xml",
    "application/x-shockwave-flash",
  ]) {
    assert.equal(mediaMimeSchema.safeParse(mime).success, false, mime);
  }
});

test("upload schemas enforce the per-file safety ceiling", () => {
  const base = {
    key: "workspaces/abc/media/uuid-name.png",
    name: "photo.png",
    mime: "image/png" as const,
    size: 10,
  };
  assert.equal(mediaConfirmUploadSchema.safeParse(base).success, true);
  assert.equal(
    mediaConfirmUploadSchema.safeParse({
      ...base,
      size: MEDIA_MAX_FILE_BYTES + 1,
    }).success,
    false,
  );
  assert.equal(
    mediaConfirmUploadSchema.safeParse({ ...base, key: "../../etc/passwd" })
      .success,
    true,
  );
});

test("folder names are trimmed and required", () => {
  assert.equal(
    mediaCreateFolderSchema.safeParse({ name: "  Brand boards  " }).success,
    true,
  );
  assert.equal(
    mediaCreateFolderSchema.safeParse({ name: "   " }).success,
    false,
  );
});

test("metadata limits match the preview counters", () => {
  assert.equal(
    mediaUpdateFileSchema.safeParse({
      id: crypto.randomUUID(),
      tags: new Array(16).fill("x"),
    }).success,
    false,
  );
  assert.equal(
    mediaUpdateFileSchema.safeParse({
      id: crypto.randomUUID(),
      tags: new Array(15).fill("x"),
    }).success,
    true,
  );
  assert.equal(
    mediaUpdateFileSchema.safeParse({
      id: crypto.randomUUID(),
      description: "a".repeat(20_001),
    }).success,
    false,
  );
});

test("sort and type filters only accept the toolbar values", () => {
  for (const value of ["nameAsc", "sizeDesc", "updatedDesc"]) {
    assert.equal(mediaSortSchema.safeParse(value).success, true);
  }
  assert.equal(mediaSortSchema.safeParse("random").success, false);
  assert.equal(mediaTypeFilterSchema.safeParse("photos").success, true);
  assert.equal(mediaTypeFilterSchema.safeParse("documents").success, false);
});
