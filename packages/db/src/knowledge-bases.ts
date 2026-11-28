import { randomUUID } from "node:crypto";
import { and } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import { getDb, type Tx } from "./client";
import type {
  RefreshCadenceValue,
  SourceKindValue,
  SourceRecord,
} from "./sources";

export type { RefreshCadenceValue } from "./sources";
import { toSourceRecordFor } from "./sources";

export type KnowledgeBaseRecord = {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  suggestedQuestions: string[];
  createdAt: string;
  updatedAt: string;
};

export const MAX_KNOWLEDGE_BASES = 15;

const baseFields = [
  "id",
  "workspaceId",
  "name",
  "description",
  "suggestedQuestions",
  "createdAt",
  "updatedAt",
] as const;

const sourceFields = [
  "id",
  "kind",
  "name",
  "status",
  "error",
  "size",
  "chunkCount",
  "storageKey",
  "mimeType",
  "url",
  "knowledgeBaseId",
  "refreshCadence",
  "crawlRoot",
  "question",
  "answer",
  "revision",
  "createdAt",
  "updatedAt",
] as const;

type BaseRow = Omit<
  KnowledgeBaseRecord,
  "createdAt" | "updatedAt" | "suggestedQuestions"
> & {
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
  suggestedQuestions: readonly string[];
};

function toRecord(row: BaseRow): KnowledgeBaseRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    description: row.description ?? null,
    suggestedQuestions: [...row.suggestedQuestions],
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function nextRefreshInstant(
  cadence: RefreshCadenceValue,
): Temporal.Instant | null {
  const delta =
    cadence === "daily"
      ? 86_400_000
      : cadence === "weekly"
        ? 604_800_000
        : cadence === "monthly"
          ? 2_592_000_000
          : 0;
  return delta === 0
    ? null
    : Temporal.Instant.fromEpochMilliseconds(Date.now() + delta);
}

/**
 * Every workspace has at least one named KB. The first read creates the
 * default one, moves legacy sources into it, and maps legacy widget source
 * selections to it. This is the migration path for workspaces created before
 * named KBs: no external data migration is needed and existing sources keep
 * answering.
 */
export function ensureDefaultKnowledgeBase(
  workspaceId: string,
): Promise<KnowledgeBaseRecord> {
  return withKnowledgeBaseLock(workspaceId, (tx) =>
    ensureDefaultInTransaction(tx, workspaceId),
  );
}

function withKnowledgeBaseLock<T>(
  workspaceId: string,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  const db = getDb();
  const lock = db.raw
    .sql`SELECT 'locked'::text AS marker WHERE pg_advisory_xact_lock(hashtext(${workspaceId}::text)) IS NULL`
    .returnsRow({ marker: "pg/text@1" })
    .build();
  return db.transaction(async (tx) => {
    await tx.query(lock);
    return work(tx);
  });
}

async function ensureDefaultInTransaction(
  tx: Tx,
  workspaceId: string,
): Promise<KnowledgeBaseRecord> {
  const existing = await tx.orm.public.KnowledgeBase.select(...baseFields)
    .where({ workspaceId })
    .orderBy([(b) => b.createdAt.asc()])
    .first();
  if (existing) return toRecord(existing);

  const workspace = await tx.orm.public.Workspace.select("suggestedQuestions")
    .where({ id: workspaceId })
    .first();
  const row = await tx.orm.public.KnowledgeBase.select(...baseFields).create({
    id: randomUUID(),
    workspaceId,
    name: "Knowledge base",
    description: null,
    suggestedQuestions: workspace ? [...workspace.suggestedQuestions] : [],
  });

  const legacySources = await tx.orm.public.Source.select("id")
    .where({ workspaceId, knowledgeBaseId: null })
    .all();
  if (legacySources.length > 0) {
    await tx.orm.public.Source.select("id")
      .where((s) =>
        and(
          s.workspaceId.eq(workspaceId),
          s.id.in(legacySources.map((item) => item.id)),
        ),
      )
      .update({ knowledgeBaseId: row.id });
  }
  const legacyWidgets = await tx.orm.public.Widget.select(
    "id",
    "knowledgeSourceIds",
    "knowledgeBaseIds",
  )
    .where({ workspaceId })
    .all();
  for (const widget of legacyWidgets) {
    if (
      widget.knowledgeSourceIds.length > 0 &&
      widget.knowledgeBaseIds.length === 0
    ) {
      await tx.orm.public.Widget.select("id")
        .where({ id: widget.id, workspaceId })
        .update({ knowledgeBaseIds: [row.id] });
    }
  }
  return toRecord(row);
}

export async function listKnowledgeBases(
  workspaceId: string,
): Promise<KnowledgeBaseRecord[]> {
  await ensureDefaultKnowledgeBase(workspaceId);
  const rows = await getDb()
    .orm.public.KnowledgeBase.select(...baseFields)
    .where({ workspaceId })
    .orderBy([(b) => b.createdAt.desc(), (b) => b.id.desc()])
    .all();
  return rows.map(toRecord);
}

export async function getKnowledgeBase(
  workspaceId: string,
  id: string,
): Promise<KnowledgeBaseRecord | null> {
  const row = await getDb()
    .orm.public.KnowledgeBase.select(...baseFields)
    .where({ id, workspaceId })
    .first();
  return row ? toRecord(row) : null;
}

/** `null` when the workspace already has the maximum of 15 KBs. */
export async function createKnowledgeBase(
  workspaceId: string,
  input: { name: string; description: string | null },
): Promise<KnowledgeBaseRecord | null> {
  const db = getDb();
  const count = db.raw.sql`
    SELECT count(*) AS total FROM knowledge_bases WHERE workspace_id = ${workspaceId}::uuid`
    .returnsRow({ total: "pg/int8number@1" })
    .build();
  return withKnowledgeBaseLock(workspaceId, async (tx) => {
    await ensureDefaultInTransaction(tx, workspaceId);
    const [{ total } = { total: 0 }] = await tx.query(count);
    if (total >= MAX_KNOWLEDGE_BASES) return null;
    const row = await tx.orm.public.KnowledgeBase.select(...baseFields).create({
      id: randomUUID(),
      workspaceId,
      name: input.name,
      description: input.description,
      suggestedQuestions: [],
    });
    return toRecord(row);
  });
}

export async function updateKnowledgeBase(
  workspaceId: string,
  input: { id: string; name?: string; description?: string | null },
): Promise<KnowledgeBaseRecord | null> {
  const patch: { name?: string; description?: string | null } = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (Object.keys(patch).length === 0) {
    return getKnowledgeBase(workspaceId, input.id);
  }
  const row = await getDb()
    .orm.public.KnowledgeBase.select(...baseFields)
    .where({ id: input.id, workspaceId })
    .update(patch);
  return row ? toRecord(row) : null;
}

/** Deletes the KB and, by cascade, its sources, chunks and suggested questions. */
export async function deleteKnowledgeBase(
  workspaceId: string,
  id: string,
): Promise<KnowledgeBaseRecord | null> {
  return withKnowledgeBaseLock(workspaceId, async (tx) => {
    const bases = await tx.orm.public.KnowledgeBase.select("id")
      .where({ workspaceId })
      .limit(2)
      .all();
    if (bases.length <= 1) return null;
    // Preserve explicit widget IDs: an empty selection means all bases.
    const row = await tx.orm.public.KnowledgeBase.select(...baseFields)
      .where({ id, workspaceId })
      .delete();
    return row ? toRecord(row) : null;
  });
}

export async function getSuggestedQuestionsForBases(
  workspaceId: string,
  baseIds: string[],
): Promise<string[]> {
  if (baseIds.length === 0) return [];
  const rows = await getDb()
    .orm.public.KnowledgeBase.select("suggestedQuestions")
    .where((b) => and(b.workspaceId.eq(workspaceId), b.id.in([...baseIds])))
    .all();
  return [...new Set(rows.flatMap((row) => [...row.suggestedQuestions]))];
}

export async function setBaseSuggestedQuestions(
  workspaceId: string,
  baseId: string,
  questions: string[],
): Promise<void> {
  await getDb()
    .orm.public.KnowledgeBase.select("id")
    .where({ id: baseId, workspaceId })
    .update({ suggestedQuestions: questions.slice(0, 4) });
}

export type SimpleSourceSave = { source: SourceRecord; revision: number };

/** Creates a source whose content is stored directly in the source row. */
export async function createSimpleSource(
  workspaceId: string,
  input: {
    knowledgeBaseId: string;
    kind: SourceKindValue;
    name: string;
    text?: string;
    url?: string;
    question?: string;
    answer?: string;
    crawlRoot?: string;
    size: number;
  },
): Promise<SimpleSourceSave> {
  const row = await getDb()
    .orm.public.Source.select(...sourceFields)
    .create({
      id: randomUUID(),
      workspaceId,
      knowledgeBaseId: input.knowledgeBaseId,
      kind: input.kind,
      name: input.name,
      text: input.text ?? null,
      url: input.url ?? null,
      question: input.question ?? null,
      answer: input.answer ?? null,
      crawlRoot: input.crawlRoot ?? null,
      size: input.size,
      status: "uploaded",
      revision: 1,
    });
  return { source: toSourceRecordFor(row), revision: 1 };
}

export async function updateSimpleSource(
  workspaceId: string,
  sourceId: string,
  kind: SourceKindValue,
  patch: {
    name?: string;
    text?: string;
    question?: string;
    answer?: string;
    size?: number;
  },
): Promise<SimpleSourceSave | null> {
  const update: Record<string, unknown> = { status: "uploaded", error: null };
  if (patch.name !== undefined) update.name = patch.name;
  if (patch.text !== undefined) update.text = patch.text;
  if (patch.question !== undefined) update.question = patch.question;
  if (patch.answer !== undefined) update.answer = patch.answer;
  if (patch.size !== undefined) update.size = patch.size;
  const existing = await getDb()
    .orm.public.Source.select("id", "revision")
    .where({ id: sourceId, workspaceId, kind })
    .first();
  if (!existing) return null;
  update.revision = existing.revision + 1;
  const row = await getDb()
    .orm.public.Source.select(...sourceFields)
    .where({ id: sourceId, workspaceId, kind })
    .update(update);
  return row
    ? { source: toSourceRecordFor(row), revision: row.revision }
    : null;
}

export async function listSourcesForBases(
  workspaceId: string,
  baseIds: string[],
): Promise<SourceRecord[]> {
  if (baseIds.length === 0) return [];
  const rows = await getDb()
    .orm.public.Source.select(...sourceFields)
    .where((s) =>
      and(s.workspaceId.eq(workspaceId), s.knowledgeBaseId.in([...baseIds])),
    )
    .orderBy([(s) => s.createdAt.desc()])
    .all();
  return rows.map(toSourceRecordFor);
}

export async function setSourceRefreshCadence(
  workspaceId: string,
  sourceId: string,
  cadence: RefreshCadenceValue,
): Promise<SourceRecord | null> {
  // Only sources with a remote address can be refreshed. Uploaded files,
  // FAQs, pasted text and tables have nothing to re-fetch. Drive imports keep
  // their Drive URL, so they are eligible.
  const existing = await getDb()
    .orm.public.Source.select("id", "kind", "url")
    .where({ id: sourceId, workspaceId })
    .first();
  if (!existing) return null;
  const remote =
    existing.kind === "link" ||
    existing.kind === "crawl" ||
    (existing.url !== null && existing.url !== "");
  if (!remote) return null;
  const row = await getDb()
    .orm.public.Source.select(...sourceFields)
    .where({ id: sourceId, workspaceId })
    .update({
      refreshCadence: cadence,
      nextRefreshAt: nextRefreshInstant(cadence),
    });
  return row ? toSourceRecordFor(row) : null;
}

export async function listSourcesDueForRefresh(): Promise<
  { workspaceId: string; sourceId: string; cadence: RefreshCadenceValue }[]
> {
  const rows = await getDb()
    .orm.public.Source.select(
      "workspaceId",
      "id",
      "kind",
      "url",
      "nextRefreshAt",
      "refreshCadence",
    )
    .all();
  const now = Date.now();
  return rows
    .filter((row) => {
      if (!row.nextRefreshAt || row.refreshCadence === "off") return false;
      const remote =
        row.kind === "link" ||
        row.kind === "crawl" ||
        (row.url !== null && row.url !== "");
      if (!remote) return false;
      return Date.parse(row.nextRefreshAt.toString()) <= now;
    })
    .map((row) => ({
      workspaceId: row.workspaceId,
      sourceId: row.id,
      cadence: row.refreshCadence,
    }));
}

export async function markRefreshScheduled(
  workspaceId: string,
  sourceId: string,
  cadence: RefreshCadenceValue,
): Promise<void> {
  await getDb()
    .orm.public.Source.select("id")
    .where({ id: sourceId, workspaceId })
    .update({ nextRefreshAt: nextRefreshInstant(cadence) });
}

export async function bulkDeleteSources(
  workspaceId: string,
  ids: string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await getDb()
    .orm.public.Source.select("id")
    .where((s) => and(s.workspaceId.eq(workspaceId), s.id.in([...ids])))
    .all();
  if (rows.length === 0) return [];
  await getDb()
    .orm.public.Source.select("id")
    .where((s) =>
      and(s.workspaceId.eq(workspaceId), s.id.in(rows.map((row) => row.id))),
    )
    .delete();
  return rows.map((row) => row.id);
}

export async function assertSourcesInBase(
  workspaceId: string,
  baseId: string,
  ids: string[],
): Promise<boolean> {
  if (ids.length === 0) return false;
  const rows = await getDb()
    .orm.public.Source.select("id")
    .where((s) =>
      and(
        s.workspaceId.eq(workspaceId),
        s.knowledgeBaseId.eq(baseId),
        s.id.in([...ids]),
      ),
    )
    .all();
  return rows.length === ids.length;
}
