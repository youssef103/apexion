import { getDb } from "../client";
import { asVarchar } from "../varchar";
import { matchesSearch, pageOf, type PageResult } from "./shared";

export type MarketingTriggerLinkRecord = {
  id: string;
  workspaceId: string;
  name: string;
  url: string;
  clicks: number;
  createdAt: string;
  updatedAt: string;
};

export type MarketingTriggerLinkListInput = {
  page: number;
  pageSize: number;
  search?: string;
};

export type MarketingTriggerLinkCreate = {
  name: string;
  url: string;
};

export type MarketingTriggerLinkUpdate = {
  name?: string;
  url?: string;
};

const linkFields = [
  "id",
  "workspaceId",
  "name",
  "url",
  "clicks",
  "createdAt",
  "updatedAt",
] as const;

type LinkRow = {
  id: string;
  workspaceId: string;
  name: string;
  url: string;
  clicks: number;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toLinkRecord(row: LinkRow): MarketingTriggerLinkRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    url: row.url,
    clicks: row.clicks,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

export async function listTriggerLinks(
  workspaceId: string,
  input: MarketingTriggerLinkListInput,
): Promise<PageResult<MarketingTriggerLinkRecord>> {
  const rows = await getDb()
    .orm.public.MarketingTriggerLink.select(...linkFields)
    .where({ workspaceId })
    .orderBy((l) => l.updatedAt.desc())
    .all();
  const items = rows
    .map((row) => toLinkRecord(row as LinkRow))
    .filter((row) => matchesSearch(input.search, row.name, row.url));
  return pageOf(items, input.page, input.pageSize);
}

export async function createTriggerLink(
  workspaceId: string,
  input: MarketingTriggerLinkCreate,
): Promise<MarketingTriggerLinkRecord> {
  const row = await getDb()
    .orm.public.MarketingTriggerLink.select(...linkFields)
    .create({
      workspaceId,
      name: asVarchar<120>(input.name),
      url: input.url,
    });
  return toLinkRecord(row as LinkRow);
}

export async function updateTriggerLink(
  workspaceId: string,
  id: string,
  patch: MarketingTriggerLinkUpdate,
): Promise<MarketingTriggerLinkRecord | null> {
  const row = await getDb()
    .orm.public.MarketingTriggerLink.select(...linkFields)
    .where({ id, workspaceId })
    .update({
      ...(patch.name !== undefined ? { name: asVarchar<120>(patch.name) } : {}),
      ...(patch.url !== undefined ? { url: patch.url } : {}),
    });
  return row ? toLinkRecord(row as LinkRow) : null;
}

export async function deleteTriggerLink(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingTriggerLink.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingTriggerLink.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

/** Locks the row so concurrent clicks can't overwrite one another. */
export async function incrementTriggerLinkClicks(
  workspaceId: string,
  id: string,
): Promise<MarketingTriggerLinkRecord | null> {
  return getDb().transaction(async (tx) => {
    const lock = getDb().raw
      .sql`SELECT id FROM marketing_trigger_links WHERE id = ${id}::uuid AND workspace_id = ${workspaceId}::uuid FOR UPDATE`
      .returnsRow({ id: "pg/uuid@1" })
      .build();
    const [locked] = await tx.query(lock);
    if (!locked) return null;
    const current = await tx.orm.public.MarketingTriggerLink.select("clicks")
      .where({ id, workspaceId })
      .first();
    if (!current) return null;
    const row = await tx.orm.public.MarketingTriggerLink.select(...linkFields)
      .where({ id, workspaceId })
      .update({ clicks: current.clicks + 1 });
    return row ? toLinkRecord(row as LinkRow) : null;
  });
}
