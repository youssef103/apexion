import assert from "node:assert/strict";
import test, { mock } from "node:test";

type Row = {
  id: string;
  workspaceId: string;
  kind: "section" | "page";
  name: string;
  description: string | null;
  siteKind: string | null;
  thumbnail: string | null;
  payload: unknown;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};
type Plan = { text: string; values: unknown[] };

const rows: Row[] = [];
let nextId = 1;
const wheres: Record<string, unknown>[] = [];
const locks: unknown[][] = [];
/** Every raw statement, in order, tagged with the executor that ran it. */
const statements: { via: "runtime" | "tx"; kind: "lock" | "count" }[] = [];

const matches = (row: Row, where: Record<string, unknown>) =>
  Object.entries(where).every(([key, value]) => (row as never)[key] === value);

function builder(where: Record<string, unknown> = {}) {
  let skip = 0;
  let take = Infinity;
  const result = () =>
    rows
      .filter((row) => matches(row, where))
      .sort((a, b) => b.id.localeCompare(a.id))
      .slice(skip, skip + take);
  const self = {
    where: (next: Record<string, unknown>) => {
      wheres.push(next);
      return builder(next);
    },
    orderBy: () => self,
    limit: (n: number) => ((take = n), self),
    offset: (n: number) => ((skip = n), self),
    all: async () => result(),
    first: async () => result()[0] ?? null,
    delete: async () => {
      for (const row of result()) rows.splice(rows.indexOf(row), 1);
    },
    create: async (input: Record<string, unknown>) => {
      const row = {
        id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`,
        description: null,
        siteKind: null,
        thumbnail: null,
        createdAt: { toString: () => "2026-12-05T10:00:00Z" },
        updatedAt: { toString: () => "2026-12-05T10:00:00Z" },
        ...input,
      } as Row;
      rows.push(row);
      return row;
    },
  };
  return self;
}

const executor =
  (via: "runtime" | "tx") =>
  async ({ text, values }: Plan): Promise<Record<string, unknown>[]> => {
    const isLock = text.includes("pg_advisory_xact_lock");
    statements.push({ via, kind: isLock ? "lock" : "count" });
    if (isLock) {
      locks.push(values);
      return [];
    }
    return count(text, values);
  };

function count(text: string, values: unknown[]): Record<string, unknown>[] {
  const ws = values[0];
  const kind = values[1];
  const total = rows.filter(
    (row) =>
      row.workspaceId === ws &&
      (text.includes("kind = ") ? kind === "" || row.kind === kind : true),
  ).length;
  return [{ total }];
}

const db = {
  raw: {
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({
      returnsRow: () => ({
        build: (): Plan => ({ text: strings.join("?"), values }),
      }),
    }),
  },
  runtime: () => ({ query: executor("runtime") }),
  // The transaction has its own executor: statements issued on the runtime
  // instead of `tx` would run outside the transaction and its lock.
  transaction: async <T>(work: (tx: unknown) => Promise<T>) =>
    work({ query: executor("tx"), orm: db.orm }),
  orm: { public: { SiteTemplate: { select: () => builder() } } },
};
mock.module("./client.ts", { namedExports: { getDb: () => db } });
mock.module("./varchar.ts", {
  namedExports: {
    asVarchar: (v: unknown) => v,
    asVarcharOrNull: (v: unknown) => v,
  },
});
const store = await import("./site-templates.ts");

const ws = "00000000-0000-4000-8000-0000000000a1";
const other = "00000000-0000-4000-8000-0000000000a2";
const input = (name: string, kind: "section" | "page" = "section") => ({
  kind,
  name,
  payload: { name } as never,
});

test("create stores a workspace-owned template and lists it newest first", async () => {
  const a = await store.createSiteTemplate(ws, input("A"), 5);
  const b = await store.createSiteTemplate(ws, input("B", "page"), 5);
  assert.equal(a.workspaceId, ws);
  assert.equal(locks.length, 2, "each create takes the per-workspace lock");
  const all = await store.listSiteTemplates(ws, { page: 1, pageSize: 10 });
  assert.deepEqual(
    all.items.map((t) => t.name),
    ["B", "A"],
  );
  assert.equal(all.total, 2);
  const onlyPages = await store.listSiteTemplates(ws, {
    kind: "page",
    page: 1,
    pageSize: 10,
  });
  assert.deepEqual(
    onlyPages.items.map((t) => t.id),
    [b.id],
  );
  assert.equal(onlyPages.total, 1);
});

test("create locks, then counts, both inside the transaction on the workspace key", async () => {
  locks.length = 0;
  statements.length = 0;
  await store.createSiteTemplate(ws, input("locked"), 5);
  assert.deepEqual(statements, [
    { via: "tx", kind: "lock" },
    { via: "tx", kind: "count" },
  ]);
  assert.deepEqual(locks, [[`site_templates:${ws}`]]);
});

test("another workspace sees nothing and cannot delete", async () => {
  const mine = rows.find((row) => row.workspaceId === ws)!;
  const theirs = await store.listSiteTemplates(other, {
    page: 1,
    pageSize: 10,
  });
  assert.deepEqual(theirs, { items: [], total: 0 });
  assert.equal(await store.deleteSiteTemplate(other, mine.id), false);
  assert.ok(
    rows.some((row) => row.id === mine.id),
    "still there",
  );
  for (const where of wheres) {
    assert.ok("workspaceId" in where, "every lookup is workspace-scoped");
  }
});

test("delete removes only the caller's own template", async () => {
  const mine = rows.find((row) => row.workspaceId === ws)!;
  assert.equal(await store.deleteSiteTemplate(ws, mine.id), true);
  assert.equal(await store.deleteSiteTemplate(ws, mine.id), false);
});

test("the per-workspace cap is enforced inside the locked transaction", async () => {
  rows.length = 0;
  await store.createSiteTemplate(ws, input("1"), 2);
  await store.createSiteTemplate(ws, input("2"), 2);
  await assert.rejects(
    store.createSiteTemplate(ws, input("3"), 2),
    (error: Error & { limit?: number }) =>
      error.name === "SiteTemplateLimitReachedError" && error.limit === 2,
  );
  assert.equal(rows.length, 2);
  await store.createSiteTemplate(other, input("x"), 2);
  assert.equal(rows.length, 3, "another workspace has its own allowance");
});
