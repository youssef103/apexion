import assert from "node:assert/strict";
import test from "node:test";
import {
  publishedSnapshotRequestHeaders,
  isPublishedSnapshotPath,
  siteRouteOwnsCsp,
} from "./published-csp.ts";

test("published site routes own their CSP and receive the snapshot nonce", () => {
  assert.equal(siteRouteOwnsCsp("/s/00000000-0000-4000-8000-000000000001/websites/home"), true);
  assert.equal(siteRouteOwnsCsp("/s/preview/abc"), true);
  assert.equal(siteRouteOwnsCsp("/s/not-a-snapshot"), false);
  assert.equal(siteRouteOwnsCsp("/dashboard/sites"), false);
  assert.equal(isPublishedSnapshotPath("/s/00000000-0000-4000-8000-000000000001/websites/home"), true);
  assert.equal(isPublishedSnapshotPath("/s/00000000-0000-4000-8000-000000000001/%77ebsites/home"), true);
  assert.equal(isPublishedSnapshotPath("/s/preview/abc"), false);

  const headers = publishedSnapshotRequestHeaders(new Headers(), "nonce");
  assert.equal(headers.get("x-snapshot-nonce"), "nonce");
});
