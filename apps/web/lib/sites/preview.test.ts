import assert from "node:assert/strict";
import test from "node:test";
import {
  isPreviewableSiteKind,
  previewControls,
  siteLiveRedirectPath,
  sitePreviewPath,
  summaryPublishState,
} from "./preview.ts";

const id = "00000000-0000-4000-8000-000000000002";

test("preview paths are same-origin, encoded and never public addresses", () => {
  assert.equal(sitePreviewPath(id), `/s/preview/${id}`);
  assert.equal(
    sitePreviewPath(id, { page: "step 2/b?" }),
    `/s/preview/${id}?page=step%202%2Fb%3F`,
  );
  assert.equal(siteLiveRedirectPath(id), `/s/preview/${id}?live=1`);
  assert.equal(sitePreviewPath("../x"), "/s/preview/..%2Fx");
});

test("only kinds with page output are previewable", () => {
  for (const kind of [
    "funnels",
    "websites",
    "blogs",
    "forms",
    "surveys",
    "quizzes",
    "stores",
  ] as const) {
    assert.equal(isPreviewableSiteKind(kind), true, kind);
  }
  for (const kind of [
    "webinars",
    "qrCodes",
    "chatWidget",
    "clientPortal",
    "analytics",
    "wordpress",
  ] as const) {
    assert.equal(isPreviewableSiteKind(kind), false, kind);
  }
});

test("drafts always get Preview; published gets View live; changes get both", () => {
  assert.deepEqual(previewControls("funnels", "draft"), {
    preview: true,
    live: false,
  });
  assert.deepEqual(previewControls("forms", "live"), {
    preview: false,
    live: true,
  });
  assert.deepEqual(previewControls("blogs", "changed"), {
    preview: true,
    live: true,
  });
});

test("unpublishable kinds never show View live, and unrenderable ones show nothing", () => {
  for (const state of ["draft", "live", "changed"] as const) {
    assert.deepEqual(previewControls("stores", state), {
      preview: true,
      live: false,
    });
    assert.deepEqual(previewControls("webinars", state), {
      preview: false,
      live: false,
    });
    assert.deepEqual(previewControls("qrCodes", state), {
      preview: false,
      live: false,
    });
  }
});

test("list rows derive their publish state from version numbers", () => {
  assert.equal(
    summaryPublishState({ version: 3, publishedVersion: null }),
    "draft",
  );
  assert.equal(
    summaryPublishState({ version: 3, publishedVersion: 3 }),
    "live",
  );
  assert.equal(
    summaryPublishState({ version: 5, publishedVersion: 3 }),
    "changed",
  );
});
