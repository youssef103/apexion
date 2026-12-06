import assert from "node:assert/strict";
import test from "node:test";
import {
  handlePreviewRequest,
  type PreviewDeps,
  type PreviewObject,
} from "./preview-route.ts";

const WS_A = "00000000-0000-4000-8000-0000000000a1";
const WS_B = "00000000-0000-4000-8000-0000000000b2";
const OBJ_A = "00000000-0000-4000-8000-000000000001";
const OBJ_B = "00000000-0000-4000-8000-000000000002";
const NONCE = "bm9uY2Utbm9uY2Utbm9uY2U=";

const site = {
  kind: "websites",
  version: 1,
  settings: {},
  pages: [
    {
      id: "00000000-0000-4000-8000-0000000000c1",
      name: "Home",
      slug: "home",
      blocks: [],
    },
  ],
};

const objects: PreviewObject[] = [
  {
    id: OBJ_A,
    workspaceId: WS_A,
    kind: "websites",
    slug: "alpha",
    publishedVersion: null,
    document: site,
  },
  {
    id: OBJ_B,
    workspaceId: WS_B,
    kind: "websites",
    slug: "beta",
    publishedVersion: 2,
    document: site,
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    workspaceId: WS_A,
    kind: "webinars",
    slug: "talk",
    publishedVersion: null,
    document: site,
  },
];

function deps(overrides: Partial<PreviewDeps> = {}): PreviewDeps & {
  renders: number;
} {
  const state = { renders: 0 };
  const value: PreviewDeps = {
    getSessionUser: async () => ({ id: "user-a" }),
    resolveWorkspaceId: async () => WS_A,
    getFeatures: async () => ({ websites: true, webinars: true }),
    // Like the database: the id only matches inside the caller's workspace.
    getObject: async (workspaceId, id) =>
      objects.find((o) => o.id === id && o.workspaceId === workspaceId) ?? null,
    render: async (_ws, object) => {
      state.renders += 1;
      return [
        {
          path: `/s/${object.workspaceId}/websites/${object.slug}/home`,
          html: '<!doctype html><html><head></head><body class="site-body"><main>Draft body</main><script nonce="__SC_NONCE__">1</script></body></html>',
        },
      ];
    },
    chrome: async () => ({
      ribbon: "Preview",
      note: "Draft",
      stubMessage: "nothing sent",
      dir: "ltr",
    }),
    nonce: () => NONCE,
    ...overrides,
  };
  return Object.assign(value, {
    get renders() {
      return state.renders;
    },
  });
}

const get = (id: string, query = "") =>
  new Request(`https://app.test/s/preview/${id}${query}`);

test("signed-out callers get 401 and nothing is rendered", async () => {
  const d = deps({ getSessionUser: async () => null });
  const res = await handlePreviewRequest(get(OBJ_A), OBJ_A, d);
  assert.equal(res.status, 401);
  assert.equal(d.renders, 0);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
});

test("a malformed id and a caller without a workspace are 404", async () => {
  assert.equal((await handlePreviewRequest(get("x"), "x", deps())).status, 404);
  const d = deps({ resolveWorkspaceId: async () => null });
  assert.equal((await handlePreviewRequest(get(OBJ_A), OBJ_A, d)).status, 404);
});

test("another workspace's object is indistinguishable from a missing one", async () => {
  const d = deps();
  const other = await handlePreviewRequest(get(OBJ_B), OBJ_B, d);
  const missing = await handlePreviewRequest(
    get("00000000-0000-4000-8000-0000000000ff"),
    "00000000-0000-4000-8000-0000000000ff",
    d,
  );
  assert.equal(other.status, 404);
  assert.equal(missing.status, 404);
  assert.equal(await other.text(), await missing.text());
  assert.equal(d.renders, 0);
  // The live redirect is tenant checked the same way.
  const live = await handlePreviewRequest(get(OBJ_B, "?live=1"), OBJ_B, d);
  assert.equal(live.status, 404);
  assert.equal(live.headers.get("location"), null);
});

test("the workspace comes from the session, never from the request", async () => {
  const seen: string[] = [];
  const d = deps({
    resolveWorkspaceId: async () => WS_A,
    getObject: async (workspaceId, id) => {
      seen.push(workspaceId);
      return (
        objects.find((o) => o.id === id && o.workspaceId === workspaceId) ??
        null
      );
    },
  });
  const request = new Request(
    `https://app.test/s/preview/${OBJ_B}?workspaceId=${WS_B}`,
    {
      headers: { "x-workspace-id": WS_B },
    },
  );
  assert.equal((await handlePreviewRequest(request, OBJ_B, d)).status, 404);
  assert.deepEqual(seen, [WS_A]);
});

test("a disabled feature and a kind without page output are 404", async () => {
  const off = deps({ getFeatures: async () => ({ websites: false }) });
  assert.equal(
    (await handlePreviewRequest(get(OBJ_A), OBJ_A, off)).status,
    404,
  );
  const webinar = "00000000-0000-4000-8000-000000000003";
  assert.equal(
    (await handlePreviewRequest(get(webinar), webinar, deps())).status,
    404,
  );
});

test("an owner gets the rendered draft with private, no-index, strict headers", async () => {
  const d = deps();
  const res = await handlePreviewRequest(get(OBJ_A), OBJ_A, d);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.match(res.headers.get("x-robots-tag") ?? "", /noindex/);
  assert.match(res.headers.get("content-type") ?? "", /text\/html/);
  const csp = res.headers.get("content-security-policy") ?? "";
  assert.match(csp, /default-src 'none'/);
  assert.ok(csp.includes(`script-src 'nonce-${NONCE}'`));
  const html = await res.text();
  assert.match(html, /data-preview-ribbon/);
  assert.match(html, /name="robots" content="noindex/);
  assert.ok(!html.includes("__SC_NONCE__"));
  assert.ok(html.includes(`nonce="${NONCE}"`));
  assert.match(html, /Draft body/);
});

test("pages are chosen with ?page= and unknown pages are 404", async () => {
  const d = deps();
  assert.equal(
    (await handlePreviewRequest(get(OBJ_A, "?page=home"), OBJ_A, d)).status,
    200,
  );
  assert.equal(
    (await handlePreviewRequest(get(OBJ_A, "?page=nope"), OBJ_A, d)).status,
    404,
  );
  assert.equal(
    (
      await handlePreviewRequest(
        get(OBJ_A, `?page=${"a".repeat(300)}`),
        OBJ_A,
        d,
      )
    ).status,
    404,
  );
});

test("an invalid stored draft is a 422, not a crash", async () => {
  const broken = deps({
    getObject: async () => ({ ...objects[0]!, document: { kind: "nope" } }),
  });
  assert.equal(
    (await handlePreviewRequest(get(OBJ_A), OBJ_A, broken)).status,
    422,
  );
});

test("?live=1 redirects only published, publishable objects of the caller's workspace", async () => {
  const draft = await handlePreviewRequest(
    get(OBJ_A, "?live=1"),
    OBJ_A,
    deps(),
  );
  assert.equal(draft.status, 404);
  const published = deps({ resolveWorkspaceId: async () => WS_B });
  const res = await handlePreviewRequest(
    get(OBJ_B, "?live=1"),
    OBJ_B,
    published,
  );
  assert.equal(res.status, 307);
  assert.equal(res.headers.get("location"), `/s/${WS_B}/websites/beta`);
});
