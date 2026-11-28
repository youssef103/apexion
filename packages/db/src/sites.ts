import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb, type Tx } from "./client";
import { asVarchar, asVarcharOrNull } from "./varchar";

// ---------------------------------------------------------------------------
// Records

export type SiteKindValue =
  | "funnels"
  | "websites"
  | "stores"
  | "webinars"
  | "analytics"
  | "blogs"
  | "wordpress"
  | "clientPortal"
  | "forms"
  | "surveys"
  | "quizzes"
  | "chatWidget"
  | "qrCodes";

export type SiteObjectRecord = {
  id: string;
  workspaceId: string;
  kind: SiteKindValue;
  name: string;
  slug: string;
  folderId: string | null;
  status: "draft" | "published";
  document: unknown;
  version: number;
  publishedVersion: number | null;
  revision: number;
  submitTokenHash: string;
  createdAt: string;
  updatedAt: string;
  stepCount: number;
};

export type SiteFolderRecord = {
  id: string;
  name: string;
  createdAt: string;
};

export type SiteSnapshotRecord = {
  id: string;
  version: number;
  path: string;
  createdAt: string;
};

export type SiteSubmissionRecord = {
  id: string;
  objectId: string;
  kind: SiteKindValue;
  data: unknown;
  score: number | null;
  resultLabel: string | null;
  createdAt: string;
};

const objectFields = [
  "id",
  "workspaceId",
  "kind",
  "name",
  "slug",
  "folderId",
  "status",
  "document",
  "version",
  "publishedVersion",
  "revision",
  "submitTokenHash",
  "createdAt",
  "updatedAt",
] as const;

type ObjectRow = {
  id: string;
  workspaceId: string;
  kind: SiteKindValue;
  name: string;
  slug: string;
  folderId: string | null;
  status: "draft" | "published";
  document: unknown;
  version: number;
  publishedVersion: number | null;
  revision: number;
  submitTokenHash: string;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function countSteps(document: unknown): number {
  if (!document || typeof document !== "object") return 0;
  const doc = document as Record<string, unknown>;
  for (const key of ["steps", "pages", "slides", "posts", "resultPages"]) {
    const value = doc[key];
    if (Array.isArray(value)) return value.length;
  }
  return 0;
}

function toObjectRecord(row: ObjectRow): SiteObjectRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    kind: row.kind,
    name: row.name,
    slug: row.slug,
    folderId: row.folderId,
    status: row.status,
    document: row.document,
    version: row.version,
    publishedVersion: row.publishedVersion,
    revision: row.revision,
    submitTokenHash: row.submitTokenHash,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
    stepCount: countSteps(row.document),
  };
}

// ---------------------------------------------------------------------------
// Objects

/** All objects of one kind in a workspace, with owner-side search and paging. */
export async function listSiteObjects(
  workspaceId: string,
  input: {
    kind: SiteKindValue;
    folderId: string | null;
    view: "recent" | "list";
    search: string;
    sort: "name" | "dateUpdated" | "steps";
    direction: "asc" | "desc";
    page: number;
    pageSize: number;
  },
): Promise<{ items: SiteObjectRecord[]; total: number }> {
  const rows = await getDb()
    .orm.public.SiteObject.select(...objectFields)
    .where({
      workspaceId,
      kind: input.kind,
      folderId: input.folderId,
    })
    .all();

  const search = input.search.trim().toLowerCase();
  const records = rows
    .map((row) => toObjectRecord(row as ObjectRow))
    .filter((record) =>
      search ? record.name.toLowerCase().includes(search) : true,
    );
  const factor = input.direction === "asc" ? 1 : -1;
  records.sort((a, b) => {
    if (input.sort === "name") {
      return factor * a.name.localeCompare(b.name);
    }
    if (input.sort === "steps") {
      return factor * (a.stepCount - b.stepCount);
    }
    return factor * (Date.parse(a.updatedAt) - Date.parse(b.updatedAt));
  });
  const start = (input.page - 1) * input.pageSize;
  return {
    items: records.slice(start, start + input.pageSize),
    total: records.length,
  };
}

/** Read one object; workspace id is always part of the lookup. */
export async function getSiteObject(
  workspaceId: string,
  id: string,
): Promise<SiteObjectRecord | null> {
  const row = await getDb()
    .orm.public.SiteObject.select(...objectFields)
    .where({ id, workspaceId })
    .first();
  return row ? toObjectRecord(row as ObjectRow) : null;
}

/** Look up an object by a capability token id, for unauthenticated procedures. */
export async function getSiteObjectForToken(
  objectId: string,
): Promise<SiteObjectRecord | null> {
  const row = await getDb()
    .orm.public.SiteObject.select(...objectFields)
    .where({ id: objectId })
    .first();
  return row ? toObjectRecord(row as ObjectRow) : null;
}

export type SiteObjectCreate = {
  kind: SiteKindValue;
  name: string;
  slug: string;
  folderId: string | null;
  document: JsonValue;
  submitTokenHash: string;
};

export async function createSiteObject(
  workspaceId: string,
  input: SiteObjectCreate,
): Promise<SiteObjectRecord> {
  const row = await getDb()
    .orm.public.SiteObject.select(...objectFields)
    .create({
      workspaceId,
      kind: input.kind,
      name: asVarchar<200>(input.name),
      slug: asVarchar<120>(input.slug),
      folderId: input.folderId,
      document: input.document,
      submitTokenHash: input.submitTokenHash,
      status: "draft",
    });
  return toObjectRecord(row as ObjectRow);
}

export type SiteObjectUpdate = {
  name?: string;
  folderId?: string | null;
  document?: JsonValue;
  bumpVersion?: boolean;
};

/**
 * Fenced save. `revision` is the compare-and-swap token: a concurrent writer
 * with a stale revision gets `null` back, never a silent overwrite.
 */
export async function updateSiteObject(
  workspaceId: string,
  id: string,
  revision: number,
  input: SiteObjectUpdate,
): Promise<SiteObjectRecord | null> {
  const row = await getDb()
    .orm.public.SiteObject.select(...objectFields)
    .where({ id, workspaceId, revision })
    .update({
      ...(input.name !== undefined ? { name: asVarchar<200>(input.name) } : {}),
      ...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
      ...(input.document !== undefined ? { document: input.document } : {}),
      ...(input.bumpVersion ? { version: revision + 1 } : {}),
      revision: revision + 1,
    });
  return row ? toObjectRecord(row as ObjectRow) : null;
}

export async function setSubmitTokenHash(
  workspaceId: string,
  id: string,
  hash: string,
): Promise<string> {
  const row = await getDb()
    .orm.public.SiteObject.select("submitTokenHash")
    .where({ id, workspaceId })
    .update({ submitTokenHash: hash });
  if (!row) throw new Error("The Sites object is gone.");
  return row.submitTokenHash;
}

export async function deleteSiteObject(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.SiteObject.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.SiteObject.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

// ---------------------------------------------------------------------------
// Folders

export async function listSiteFolders(
  workspaceId: string,
): Promise<SiteFolderRecord[]> {
  const rows = await getDb()
    .orm.public.SiteFolder.select("id", "name", "createdAt")
    .where({ workspaceId })
    .orderBy((f) => f.name.asc())
    .all();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toString(),
  }));
}

export async function createSiteFolder(
  workspaceId: string,
  name: string,
): Promise<SiteFolderRecord> {
  const row = await getDb()
    .orm.public.SiteFolder.select("id", "name", "createdAt")
    .create({ workspaceId, name: asVarchar<120>(name) });
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toString(),
  };
}

export async function deleteSiteFolder(
  workspaceId: string,
  id: string,
): Promise<"ok" | "not_found" | "in_use"> {
  const row = await getDb()
    .orm.public.SiteFolder.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return "not_found";
  const objects = await getDb()
    .orm.public.SiteObject.select("id")
    .where({ folderId: id })
    .limit(1)
    .all();
  if (objects.length > 0) return "in_use";
  await getDb()
    .orm.public.SiteFolder.select("id")
    .where({ id, workspaceId })
    .delete();
  return "ok";
}

// ---------------------------------------------------------------------------
// Publish snapshots

export type SnapshotDraft = { path: string; html: string };

/**
 * Publishes atomically: the object's version guard is applied first, then all
 * page snapshots are inserted. A concurrent publish with a stale version
 * fails the guard and writes nothing.
 */
export async function publishSiteObject(
  workspaceId: string,
  id: string,
  expectedVersion: number,
  snapshots: SnapshotDraft[],
): Promise<{ record: SiteObjectRecord | null; conflict: boolean }> {
  return getDb().transaction(async (tx) => {
    const current = await readObject(tx, workspaceId, id);
    if (!current) return { record: null, conflict: false };
    if (current.version !== expectedVersion) {
      return { record: null, conflict: true };
    }
    const nextVersion = current.version + 1;
    const updated = await tx.orm.public.SiteObject.select(...objectFields)
      .where({ id, workspaceId, revision: current.revision })
      .update({
        status: "published",
        publishedVersion: nextVersion,
        version: nextVersion,
        revision: current.revision + 1,
      });
    if (!updated) return { record: null, conflict: true };
    for (const snapshot of snapshots) {
      await tx.orm.public.SiteSnapshot.select("id").create({
        workspaceId,
        objectId: id,
        version: nextVersion,
        path: asVarchar<500>(snapshot.path),
        html: snapshot.html,
      });
    }
    return {
      record: toObjectRecord(updated as ObjectRow),
      conflict: false,
    };
  });
}

async function readObject(
  tx: Tx,
  workspaceId: string,
  id: string,
): Promise<ObjectRow | null> {
  const row = await tx.orm.public.SiteObject.select(...objectFields)
    .where({ id, workspaceId })
    .first();
  return (row as ObjectRow | undefined) ?? null;
}

export async function listSiteSnapshots(
  workspaceId: string,
  objectId: string,
): Promise<SiteSnapshotRecord[]> {
  const rows = await getDb()
    .orm.public.SiteSnapshot.select("id", "version", "path", "createdAt")
    .where({ workspaceId, objectId })
    .orderBy((s) => s.version.desc())
    .all();
  return rows.map((row) => ({
    id: row.id,
    version: row.version,
    path: row.path,
    createdAt: row.createdAt.toString(),
  }));
}

export async function getSnapshotByPath(path: string): Promise<string | null> {
  const row = await getDb()
    .orm.public.SiteSnapshot.select("html")
    .where({ path: asVarchar<500>(path) })
    .orderBy((s) => s.version.desc())
    .first();
  return row?.html ?? null;
}

// ---------------------------------------------------------------------------
// Submissions

export type SiteSubmissionInsert = {
  workspaceId: string;
  objectId: string;
  kind: SiteKindValue;
  data: JsonValue;
  score: number | null;
  resultLabel: string | null;
};

export async function createSiteSubmission(
  input: SiteSubmissionInsert,
): Promise<SiteSubmissionRecord> {
  const row = await getDb()
    .orm.public.SiteSubmission.select(
      "id",
      "objectId",
      "kind",
      "data",
      "score",
      "resultLabel",
      "createdAt",
    )
    .create({
      workspaceId: input.workspaceId,
      objectId: input.objectId,
      kind: input.kind,
      data: input.data,
      score: input.score,
      resultLabel:
        input.resultLabel === null
          ? null
          : asVarcharOrNull<120>(input.resultLabel),
    });
  return {
    id: row.id,
    objectId: row.objectId,
    kind: row.kind,
    data: row.data,
    score: row.score,
    resultLabel: row.resultLabel,
    createdAt: row.createdAt.toString(),
  };
}

export async function listSiteSubmissions(
  workspaceId: string,
  input: {
    kind?: SiteKindValue;
    objectId?: string;
    from?: string;
    to?: string;
    search: string;
    page: number;
    pageSize: number;
  },
): Promise<{ items: SiteSubmissionRecord[]; total: number }> {
  const rows = await getDb()
    .orm.public.SiteSubmission.select(
      "id",
      "objectId",
      "kind",
      "data",
      "score",
      "resultLabel",
      "createdAt",
    )
    .where({
      workspaceId,
      ...(input.kind ? { kind: input.kind } : {}),
      ...(input.objectId ? { objectId: input.objectId } : {}),
    })
    .orderBy((s) => s.createdAt.desc())
    .all();

  const search = input.search.trim().toLowerCase();
  const from = input.from ? Date.parse(input.from) : null;
  const to = input.to ? Date.parse(input.to) : null;
  const items = rows
    .map((row) => ({
      id: row.id,
      objectId: row.objectId,
      kind: row.kind,
      data: row.data,
      score: row.score,
      resultLabel: row.resultLabel,
      createdAt: row.createdAt.toString(),
    }))
    .filter((row) => {
      const at = Date.parse(row.createdAt);
      if (from !== null && Number.isFinite(from) && at < from) return false;
      if (to !== null && Number.isFinite(to) && at > to) return false;
      return search
        ? JSON.stringify(row.data).toLowerCase().includes(search)
        : true;
    });
  const start = (input.page - 1) * input.pageSize;
  return {
    items: items.slice(start, start + input.pageSize),
    total: items.length,
  };
}

export async function getSiteSubmission(
  workspaceId: string,
  id: string,
): Promise<SiteSubmissionRecord | null> {
  const row = await getDb()
    .orm.public.SiteSubmission.select(
      "id",
      "objectId",
      "kind",
      "data",
      "score",
      "resultLabel",
      "createdAt",
    )
    .where({ id, workspaceId })
    .first();
  if (!row) return null;
  return {
    id: row.id,
    objectId: row.objectId,
    kind: row.kind,
    data: row.data,
    score: row.score,
    resultLabel: row.resultLabel,
    createdAt: row.createdAt.toString(),
  };
}

// ---------------------------------------------------------------------------
// Events and analytics

export type SiteEventInsert = {
  workspaceId: string;
  objectId: string | null;
  kind: SiteKindValue;
  type: "page_view" | "opt_in" | "sale";
  path?: string | null;
  ipHash?: string | null;
  browser?: string | null;
  device?: string | null;
  country?: string | null;
};

export async function createSiteEvent(input: SiteEventInsert): Promise<void> {
  await getDb()
    .orm.public.SiteEvent.select("id")
    .create({
      workspaceId: input.workspaceId,
      objectId: input.objectId,
      kind: input.kind,
      type: input.type,
      path: asVarcharOrNull<500>(input.path ?? null),
      ipHash: asVarcharOrNull<64>(input.ipHash ?? null),
      browser: asVarcharOrNull<80>(input.browser ?? null),
      device: asVarcharOrNull<40>(input.device ?? null),
      country: asVarcharOrNull<80>(input.country ?? null),
    });
}

export type SiteAnalyticsRecord = {
  pageViews: number;
  optIns: number;
  sales: number;
  series: { day: string; views: number; optIns: number }[];
  topPaths: { path: string; views: number }[];
  browsers: { label: string; count: number }[];
  devices: { label: string; count: number }[];
  countries: { label: string; count: number }[];
};

/** Aggregates events this area recorded; no external tracking vendor. */
export async function getSiteAnalytics(
  workspaceId: string,
  kind: SiteKindValue,
  itemId: string | null,
  days: number,
): Promise<SiteAnalyticsRecord> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const totalsPlan = getDb().raw
    .sql`SELECT count(*) FILTER (WHERE type = 'page_view')::int AS views, count(*) FILTER (WHERE type = 'sale')::int AS sales FROM site_events WHERE workspace_id = ${workspaceId}::uuid AND kind = ${kind} AND created_at >= ${since}::timestamptz AND (NULLIF(${itemId ?? ""}, '')::uuid IS NULL OR object_id = NULLIF(${itemId ?? ""}, '')::uuid)`
    .returnsRow({ views: "pg/int4@1", sales: "pg/int4@1" })
    .build();
  const [totals] = await getDb().runtime().query(totalsPlan);

  const submissionsPlan = getDb().raw
    .sql`SELECT count(*)::int AS n FROM site_submissions WHERE workspace_id = ${workspaceId}::uuid AND kind = ${kind} AND created_at >= ${since}::timestamptz AND (NULLIF(${itemId ?? ""}, '')::uuid IS NULL OR object_id = NULLIF(${itemId ?? ""}, '')::uuid)`
    .returnsRow({ n: "pg/int4@1" })
    .build();
  const [submissions] = await getDb().runtime().query(submissionsPlan);

  const seriesPlan = getDb().raw
    .sql`SELECT to_char(created_at, 'YYYY-MM-DD') AS day, count(*) FILTER (WHERE type = 'page_view')::int AS views, count(*) FILTER (WHERE type = 'opt_in')::int AS optins FROM site_events WHERE workspace_id = ${workspaceId}::uuid AND kind = ${kind} AND created_at >= ${since}::timestamptz AND (NULLIF(${itemId ?? ""}, '')::uuid IS NULL OR object_id = NULLIF(${itemId ?? ""}, '')::uuid) GROUP BY 1 ORDER BY 1`
    .returnsRow({ day: "pg/text@1", views: "pg/int4@1", optins: "pg/int4@1" })
    .build();
  const seriesRows = await getDb().runtime().query(seriesPlan);

  const pathsPlan = getDb().raw
    .sql`SELECT path, count(*)::int AS views FROM site_events WHERE workspace_id = ${workspaceId}::uuid AND kind = ${kind} AND created_at >= ${since}::timestamptz AND (NULLIF(${itemId ?? ""}, '')::uuid IS NULL OR object_id = NULLIF(${itemId ?? ""}, '')::uuid) AND path IS NOT NULL GROUP BY path ORDER BY views DESC LIMIT 10`
    .returnsRow({ path: "pg/text@1", views: "pg/int4@1" })
    .build();
  const pathRows = await getDb().runtime().query(pathsPlan);

  const breakdown = async (column: "browser" | "device" | "country") => {
    const plan = getDb().raw
      .sql`SELECT ${column} AS label, count(*)::int AS count FROM site_events WHERE workspace_id = ${workspaceId}::uuid AND kind = ${kind} AND created_at >= ${since}::timestamptz AND (NULLIF(${itemId ?? ""}, '')::uuid IS NULL OR object_id = NULLIF(${itemId ?? ""}, '')::uuid) AND ${column} IS NOT NULL GROUP BY ${column} ORDER BY count DESC LIMIT 6`
      .returnsRow({ label: "pg/text@1", count: "pg/int4@1" })
      .build();
    const rows = await getDb().runtime().query(plan);
    return rows.map((row) => ({ label: row.label, count: row.count }));
  };
  const [browsers, devices, countries] = await Promise.all([
    breakdown("browser"),
    breakdown("device"),
    breakdown("country"),
  ]);

  return {
    pageViews: totals?.views ?? 0,
    sales: totals?.sales ?? 0,
    optIns: submissions?.n ?? 0,
    series: seriesRows.map((row) => ({
      day: row.day,
      views: row.views,
      optIns: row.optins,
    })),
    topPaths: pathRows.map((row) => ({ path: row.path, views: row.views })),
    browsers,
    devices,
    countries,
  };
}
