import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb } from "./client.ts";
import { asVarchar, asVarcharOrNull } from "./varchar.ts";

export type SiteTemplateKindValue = "section" | "page";

export type SiteTemplateRecord = {
  id: string;
  workspaceId: string;
  kind: SiteTemplateKindValue;
  name: string;
  description: string | null;
  siteKind: string | null;
  thumbnail: string | null;
  /** Validated by the caller with the shared schema for `kind`. */
  payload: unknown;
  createdAt: string;
  updatedAt: string;
};

export type CreateSiteTemplateInput = {
  kind: SiteTemplateKindValue;
  name: string;
  description?: string | null;
  siteKind?: string | null;
  thumbnail?: string | null;
  payload: JsonValue;
};

/** The workspace already holds the maximum number of templates. */
export class SiteTemplateLimitReachedError extends Error {
  readonly limit: number;
  constructor(limit: number) {
    super("The workspace reached the saved template limit.");
    this.name = "SiteTemplateLimitReachedError";
    this.limit = limit;
  }
}

const fields = [
  "id",
  "workspaceId",
  "kind",
  "name",
  "description",
  "siteKind",
  "thumbnail",
  "payload",
  "createdAt",
  "updatedAt",
] as const;

type Row = {
  id: string;
  workspaceId: string;
  kind: SiteTemplateKindValue;
  name: string;
  description: string | null;
  siteKind: string | null;
  thumbnail: string | null;
  payload: unknown;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toRecord(row: Row): SiteTemplateRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    kind: row.kind,
    name: row.name,
    description: row.description,
    siteKind: row.siteKind,
    thumbnail: row.thumbnail,
    payload: row.payload,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

export async function countSiteTemplates(workspaceId: string): Promise<number> {
  const db = getDb();
  const plan = db.raw.sql`
    SELECT count(*)::int AS total FROM site_templates
    WHERE workspace_id = ${workspaceId}::uuid`
    .returnsRow({ total: "pg/int4@1" })
    .build();
  const [row] = await db.runtime().query(plan);
  return row?.total ?? 0;
}

/** Newest first. Every read is scoped by `workspaceId`; there is no unscoped lookup. */
export async function listSiteTemplates(
  workspaceId: string,
  options: { kind?: SiteTemplateKindValue; page: number; pageSize: number },
): Promise<{ items: SiteTemplateRecord[]; total: number }> {
  const db = getDb();
  const scope = {
    workspaceId,
    ...(options.kind ? { kind: options.kind } : {}),
  };
  const rows = await db.orm.public.SiteTemplate.select(...fields)
    .where(scope)
    .orderBy([(t) => t.createdAt.desc(), (t) => t.id.desc()])
    .limit(options.pageSize)
    .offset((options.page - 1) * options.pageSize)
    .all();
  const plan = db.raw.sql`
    SELECT count(*)::int AS total FROM site_templates
    WHERE workspace_id = ${workspaceId}::uuid
      AND (${options.kind ?? ""} = '' OR kind = ${options.kind ?? ""})`
    .returnsRow({ total: "pg/int4@1" })
    .build();
  const [count] = await db.runtime().query(plan);
  return {
    items: rows.map((row) => toRecord(row as Row)),
    total: count?.total ?? 0,
  };
}

/**
 * Inserts under a per-workspace advisory lock so concurrent saves cannot
 * pass the cap together. Throws `SiteTemplateLimitReachedError` at the cap.
 */
export async function createSiteTemplate(
  workspaceId: string,
  input: CreateSiteTemplateInput,
  maxPerWorkspace: number,
): Promise<SiteTemplateRecord> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const lock = db.raw.sql`
      SELECT 'locked'::text AS marker
      WHERE pg_advisory_xact_lock(hashtext(${`site_templates:${workspaceId}`})) IS NULL`
      .returnsRow({ marker: "pg/text@1" })
      .build();
    await tx.query(lock);
    const count = db.raw.sql`
      SELECT count(*)::int AS total FROM site_templates
      WHERE workspace_id = ${workspaceId}::uuid`
      .returnsRow({ total: "pg/int4@1" })
      .build();
    const [row] = await tx.query(count);
    if ((row?.total ?? 0) >= maxPerWorkspace) {
      throw new SiteTemplateLimitReachedError(maxPerWorkspace);
    }
    const created = await tx.orm.public.SiteTemplate.select(...fields).create({
      workspaceId,
      kind: input.kind,
      name: asVarchar<120>(input.name),
      description: asVarcharOrNull<500>(input.description ?? null),
      siteKind: asVarcharOrNull<40>(input.siteKind ?? null),
      thumbnail: asVarcharOrNull<2000>(input.thumbnail ?? null),
      payload: input.payload,
    });
    return toRecord(created as Row);
  });
}

/** False when the id does not exist in this workspace (never leaks other workspaces). */
export async function deleteSiteTemplate(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const db = getDb();
  const existing = await db.orm.public.SiteTemplate.select("id")
    .where({ id, workspaceId })
    .first();
  if (!existing) return false;
  await db.orm.public.SiteTemplate.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}
