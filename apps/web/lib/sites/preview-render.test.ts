import assert from "node:assert/strict";
import test from "node:test";
import { siteDocumentSchema } from "@systemcraft/shared";
import {
  documentForPreview,
  injectPreviewChrome,
  pickPreviewSnapshot,
  previewPageKey,
  rewritePreviewLinks,
  stripSubmitTokens,
} from "./preview-render.ts";

const base = "/s/ws/funnels/launch";
const id = "00000000-0000-4000-8000-000000000002";
const chrome = {
  ribbon: "Preview <draft>",
  note: "Not live",
  stubMessage: 'Nothing sent </script><b>"',
  dir: "ltr",
} as const;

test("page keys and selection follow the snapshot paths", () => {
  const snapshots = [
    { path: base, html: "index" },
    { path: `${base}/step-2`, html: "two" },
  ];
  assert.equal(previewPageKey(base, base), "");
  assert.equal(previewPageKey(base, `${base}/step-2`), "step-2");
  assert.equal(pickPreviewSnapshot(snapshots, base, null)?.html, "index");
  assert.equal(pickPreviewSnapshot(snapshots, base, "step-2")?.html, "two");
  assert.equal(pickPreviewSnapshot(snapshots, base, "nope"), null);
  assert.equal(pickPreviewSnapshot([], base, null), null);
});

test("links between pages stay inside the preview", () => {
  const snapshots = [
    { path: base, html: "" },
    { path: `${base}/step-2`, html: "" },
  ];
  const html = `<a href="${base}/step-2">next</a><a href="${base}">top</a><a href="https://example.com/">out</a>`;
  assert.equal(
    rewritePreviewLinks(html, snapshots, base, id),
    `<a href="/s/preview/${id}?page=step-2">next</a><a href="/s/preview/${id}">top</a><a href="https://example.com/">out</a>`,
  );
});

test("submit capabilities never reach a preview", () => {
  const token = `${id}.${"A".repeat(43)}`;
  const html = `<script>var t=${JSON.stringify(token)};</script><i data-token="${token}"></i>`;
  const stripped = stripSubmitTokens(html);
  assert.ok(!stripped.includes(token));
  assert.ok(!stripped.includes("AAAA"));
  assert.match(stripped, /var t="";/);
});

test("the chrome adds a noindex meta, a visible ribbon and a network stub", () => {
  const html =
    '<!doctype html><html><head><meta charset="utf-8"></head><body class="site-body"><main>Hi</main></body></html>';
  const out = injectPreviewChrome(html, chrome);
  assert.match(
    out,
    /<head><meta name="robots" content="noindex, nofollow, noarchive">/,
  );
  assert.match(
    out,
    /<body class="site-body"><div role="status"[^>]*data-preview-ribbon/,
  );
  assert.match(out, /Preview &lt;draft&gt;/);
  assert.match(out, /<script nonce="__SC_NONCE__">/);
  // The stub message is JSON in a script: a closing tag must not escape it.
  assert.equal((out.match(/<\/script>/g) ?? []).length, 1);
  assert.match(out, /\/api\/v1\/public\/sites\//);
});

test("blog drafts are shown in a preview, other kinds are untouched", () => {
  const blog = siteDocumentSchema.parse({
    kind: "blogs",
    version: 1,
    posts: [
      {
        id: "00000000-0000-4000-8000-000000000009",
        title: "Draft post",
        slug: "draft-post",
        status: "draft",
        updatedAt: "2026-12-04T00:00:00Z",
      },
    ],
  });
  const previewed = documentForPreview(blog);
  assert.equal(
    previewed.kind === "blogs" && previewed.posts[0]?.status,
    "published",
  );
  assert.equal(blog.kind === "blogs" && blog.posts[0]?.status, "draft");
  const site = siteDocumentSchema.parse({
    kind: "websites",
    version: 1,
    pages: [],
  });
  assert.equal(documentForPreview(site), site);
});
