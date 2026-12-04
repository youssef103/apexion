import assert from "node:assert/strict";
import test from "node:test";
import type { SiteObjectRecord } from "@systemcraft/db";
import { siteDocumentSchema } from "@systemcraft/shared";

test("publishing uses each page's selected editor and isolates visual markup", async (t) => {
  t.mock.module("@systemcraft/db", {
    namedExports: {
      getBrandBoard: () => null,
      getCountdownTimer: () => null,
      getPublishedSiteDocument: () => null,
      getSiteObject: () => null,
    },
  });
  const { renderSnapshots } = await import("./snapshot.ts");
  const workspaceId = "00000000-0000-4000-8000-000000000001";
  const object: SiteObjectRecord = {
    id: "00000000-0000-4000-8000-000000000002",
    workspaceId,
    kind: "websites",
    name: "Two pages",
    slug: "two-pages",
    folderId: null,
    status: "draft",
    document: null,
    version: 1,
    publishedVersion: null,
    revision: 1,
    submitTokenHash: "test",
    createdAt: "2026-12-04T00:00:00Z",
    updatedAt: "2026-12-04T00:00:00Z",
    stepCount: 2,
  };
  const visual = {
    enabled: true,
    preset: "webpage",
    html: '<h1 id="hero">Visual page</h1>',
    css: "#hero{color:green}",
  };
  const document = siteDocumentSchema.parse({
    kind: "websites",
    version: 1,
    pages: [
      {
        id: "00000000-0000-4000-8000-000000000003",
        name: "Visual",
        slug: "visual",
        visual,
      },
      {
        id: "00000000-0000-4000-8000-000000000004",
        name: "Blocks",
        slug: "blocks",
        visual: { ...visual, enabled: false },
        blocks: [
          {
            id: "00000000-0000-4000-8000-000000000005",
            type: "heading",
            content: "Block page",
          },
        ],
      },
    ],
  });
  const [visualPage, blockPage] = await renderSnapshots(
    workspaceId,
    object,
    document,
  );
  assert.ok(visualPage && blockPage);
  assert.match(visualPage.html, /sandbox="" srcdoc="&lt;!doctype html&gt;/);
  assert.match(visualPage.html, /&lt;h1 id=&quot;hero&quot;&gt;Visual page/);
  assert.match(visualPage.html, /#hero\{color:green\}/);
  assert.doesNotMatch(visualPage.html, /<h1 id="hero">/);
  assert.match(blockPage.html, /<h2>Block page<\/h2>/);
  assert.doesNotMatch(blockPage.html, /<iframe|Visual page/);
});
