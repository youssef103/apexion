import assert from "node:assert/strict";
import test, { mock } from "node:test";

class SiteTemplateLimitReachedError extends Error {
  readonly limit: number;
  constructor(limit: number) {
    super("limit");
    this.name = "SiteTemplateLimitReachedError";
    this.limit = limit;
  }
}

const state: { listed: unknown[]; createError: unknown; created: unknown } = {
  listed: [],
  createError: null,
  created: null,
};

mock.module("@systemcraft/db", {
  namedExports: {
    SiteTemplateLimitReachedError,
    listSiteTemplates: async () => ({
      items: state.listed,
      total: state.listed.length,
    }),
    createSiteTemplate: async () => {
      if (state.createError) throw state.createError;
      return state.created;
    },
    deleteSiteTemplate: async () => false,
  },
});
// Any `ownerProcedure.a.b.handler(fn)` chain resolves to `fn` itself.
const chain: object = new Proxy(
  {},
  { get: (_t, key) => (key === "handler" ? (fn: unknown) => fn : chain) },
);
mock.module("../procedures", { namedExports: { ownerProcedure: chain } });
mock.module("../feature-guard", {
  namedExports: { assertAnyFeature: () => {} },
});

const handlers = await import("./sites-templates.ts");
const { SiteTemplateLimitError, SITE_TEMPLATE_LIMITS } =
  await import("@systemcraft/shared");

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const record = (n: number, payload: unknown, kind = "section") => ({
  id: uuid(n),
  workspaceId: uuid(900),
  kind,
  name: `Template ${n}`,
  description: null,
  siteKind: null,
  thumbnail: null,
  payload,
  createdAt: "2026-12-05T10:00:00Z",
  updatedAt: "2026-12-05T10:00:00Z",
});
const validSection = {
  id: uuid(500),
  name: "Hero",
  columns: [
    {
      id: uuid(501),
      blocks: [{ id: uuid(502), type: "heading", content: "Hi" }],
    },
  ],
};
const call = (fn: unknown, input: unknown) =>
  (fn as (args: { context: object; input: unknown }) => Promise<never>)({
    context: { workspaceId: uuid(900), workspaceFeatures: {} },
    input,
  });

test("toSiteTemplate returns valid rows and skips rows that fail the schema", () => {
  const good = handlers.toSiteTemplate(record(1, validSection) as never);
  assert.equal(good?.id, uuid(1));
  assert.equal(good?.kind, "section");
  // Unknown block type, wrong payload for the kind, and an unexpected extra key.
  const badBlock = {
    ...validSection,
    columns: [{ id: uuid(503), blocks: [{ id: uuid(504), type: "nope" }] }],
  };
  assert.equal(handlers.toSiteTemplate(record(2, badBlock) as never), null);
  assert.equal(
    handlers.toSiteTemplate(record(3, validSection, "page") as never),
    null,
  );
  assert.equal(
    handlers.toSiteTemplate(record(4, { ...validSection, extra: 1 }) as never),
    null,
  );
});

test("listTemplates drops invalid stored rows but keeps the rest", async () => {
  state.listed = [
    record(1, validSection),
    record(2, { garbage: true }),
    record(3, validSection),
  ];
  const result = (await call(handlers.listTemplates, {
    page: 1,
    pageSize: 20,
  })) as { items: { id: string }[]; limit: number };
  assert.deepEqual(
    result.items.map((item) => item.id),
    [uuid(1), uuid(3)],
  );
  assert.equal(result.limit, SITE_TEMPLATE_LIMITS.maxPerWorkspace);
});

test("createTemplate maps the store's cap error to the typed oRPC error", async () => {
  state.createError = new SiteTemplateLimitReachedError(7);
  await assert.rejects(
    call(handlers.createTemplate, {
      kind: "section",
      name: "x",
      payload: validSection,
    }),
    (error: unknown) =>
      error instanceof SiteTemplateLimitError &&
      (error as { data: { limit: number } }).data.limit === 7,
  );
  // Unrelated failures are not disguised as the cap error.
  state.createError = new Error("db down");
  await assert.rejects(
    call(handlers.createTemplate, {
      kind: "section",
      name: "x",
      payload: validSection,
    }),
    (error: unknown) =>
      !(error instanceof SiteTemplateLimitError) &&
      (error as Error).message === "db down",
  );
});
