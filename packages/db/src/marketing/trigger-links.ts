import { getDb } from "../client";
import { asVarchar } from "../varchar";
import { matchesSearch, pageOf, type PageResult } from "./shared";

export type MarketingTriggerLinkRecord = {
  id: string;
  workspaceId: string;
  name: string;
  url: string;
  linkKey: string | null;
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
  "linkKey",
  "clicks",
  "createdAt",
  "updatedAt",
] as const;

type LinkRow = {
  id: string;
  workspaceId: string;
  name: string;
  url: string;
  linkKey: string | null;
  clicks: number;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

const KEY_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

/** Short, unambiguous public slug for /t/{linkKey}. */
export function newLinkKey(length = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => KEY_ALPHABET[b % KEY_ALPHABET.length]).join("");
}

function toLinkRecord(row: LinkRow): MarketingTriggerLinkRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    url: row.url,
    linkKey: row.linkKey,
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
      linkKey: newLinkKey(),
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

export type TriggerLinkAnalytics = {
  totalClicks: number;
  byDay: { day: string; clicks: number }[];
  links: { id: string; name: string; clicks: number; last30Days: number }[];
};

export async function getTriggerLinkAnalytics(
  workspaceId: string,
): Promise<TriggerLinkAnalytics> {
  const db = getDb();
  const links = await db.orm.public.MarketingTriggerLink.select(
    "id",
    "name",
    "clicks",
  )
    .where({ workspaceId })
    .all();
  const dayPlan = db.raw.sql`
    SELECT to_char(date_trunc('day', clicked_at), 'YYYY-MM-DD') AS day,
           count(*)::int AS clicks
    FROM marketing_trigger_link_clicks
    WHERE workspace_id = ${workspaceId}::uuid
      AND clicked_at > now() - interval '30 days'
    GROUP BY 1 ORDER BY 1`
    .returnsRow({ day: "pg/text@1", clicks: "pg/int4@1" })
    .build();
  const byDay = await db.runtime().query(dayPlan);
  const perLinkPlan = db.raw.sql`
    SELECT link_id AS link_id, count(*)::int AS clicks
    FROM marketing_trigger_link_clicks
    WHERE workspace_id = ${workspaceId}::uuid
      AND clicked_at > now() - interval '30 days'
    GROUP BY link_id`
    .returnsRow({ link_id: "pg/uuid@1", clicks: "pg/int4@1" })
    .build();
  const recent = new Map(
    (await db.runtime().query(perLinkPlan)).map((r) => [r.link_id, r.clicks]),
  );
  return {
    totalClicks: links.reduce((sum, l) => sum + l.clicks, 0),
    byDay: byDay.map((r) => ({ day: r.day, clicks: r.clicks })),
    links: links
      .map((l) => ({
        id: l.id,
        name: l.name,
        clicks: l.clicks,
        last30Days: recent.get(l.id) ?? 0,
      }))
      .sort((a, b) => b.clicks - a.clicks),
  };
}

/** Public redirect lookup: resolves a slug across workspaces. */
export async function findTriggerLinkByKey(
  linkKey: string,
): Promise<MarketingTriggerLinkRecord | null> {
  const row = await getDb()
    .orm.public.MarketingTriggerLink.select(...linkFields)
    .where({ linkKey })
    .first();
  return row ? toLinkRecord(row as LinkRow) : null;
}

/** Records one click event and bumps the counter in a single transaction. */
export async function recordTriggerLinkClick(
  link: { id: string; workspaceId: string },
  referrer: string | null,
): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.orm.public.MarketingTriggerLinkClick.select("id").create({
      workspaceId: link.workspaceId,
      linkId: link.id,
      referrer: referrer ? referrer.slice(0, 500) : null,
    });
    const plan = getDb().raw
      .sql`UPDATE marketing_trigger_links SET clicks = clicks + 1 WHERE id = ${link.id}::uuid AND workspace_id = ${link.workspaceId}::uuid RETURNING id`
      .returnsRow({ id: "pg/uuid@1" })
      .build();
    await tx.query(plan);
  });
}
