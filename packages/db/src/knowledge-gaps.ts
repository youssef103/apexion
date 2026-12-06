import { randomUUID } from "node:crypto";
import { getDb } from "./client";

export type KnowledgeGapStatusValue = "needs_answers" | "answered" | "archived";

export type KnowledgeGapRecord = {
  id: string;
  workspaceId: string;
  question: string;
  status: KnowledgeGapStatusValue;
  occurrences: number;
  agentTurnId: string | null;
  knowledgeBaseId: string | null;
  sourceIds: string[];
  createdAt: string;
  updatedAt: string;
};

const fields = [
  "id",
  "workspaceId",
  "question",
  "status",
  "occurrences",
  "agentTurnId",
  "knowledgeBaseId",
  "sourceIds",
  "createdAt",
  "updatedAt",
] as const;

type Row = Omit<KnowledgeGapRecord, "createdAt" | "updatedAt" | "sourceIds"> & {
  sourceIds: readonly string[];
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toRecord(row: Row): KnowledgeGapRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    question: row.question,
    status: row.status,
    occurrences: row.occurrences,
    agentTurnId: row.agentTurnId ?? null,
    knowledgeBaseId: row.knowledgeBaseId ?? null,
    sourceIds: [...row.sourceIds],
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function normalize(question: string): string {
  return question.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 500);
}

/**
 * Records a question the agent could not answer. Identical normalized
 * questions fold into one gap with a higher occurrence count, so a noisy
 * visitor cannot flood the list.
 */
export async function recordKnowledgeGap(input: {
  workspaceId: string;
  question: string;
  agentTurnId?: string | null;
  knowledgeBaseId?: string | null;
  sourceIds?: readonly string[];
}): Promise<void> {
  const question = input.question.trim().slice(0, 2000);
  if (!question) return;
  const db = getDb();
  const all = await db.orm.public.KnowledgeGap.select(...fields)
    .where({ workspaceId: input.workspaceId })
    .all();
  const match = all.find(
    (row) => normalize(row.question) === normalize(question),
  );
  if (match) {
    await db.orm.public.KnowledgeGap.select("id")
      .where({ id: match.id, workspaceId: input.workspaceId })
      .update({ occurrences: match.occurrences + 1 });
    return;
  }
  await db.orm.public.KnowledgeGap.select(...fields).create({
    id: randomUUID(),
    workspaceId: input.workspaceId,
    question,
    status: "needs_answers",
    occurrences: 1,
    agentTurnId: input.agentTurnId ?? null,
    knowledgeBaseId: input.knowledgeBaseId ?? null,
    sourceIds: [...new Set(input.sourceIds ?? [])],
  });
}

export async function listKnowledgeGaps(
  workspaceId: string,
): Promise<KnowledgeGapRecord[]> {
  const rows = await getDb()
    .orm.public.KnowledgeGap.select(...fields)
    .where({ workspaceId })
    .orderBy([(g) => g.createdAt.desc()])
    .all();
  return rows.map((row) => toRecord(row as Row));
}

export async function updateKnowledgeGap(
  workspaceId: string,
  id: string,
  status: KnowledgeGapStatusValue,
): Promise<KnowledgeGapRecord | null> {
  const row = await getDb()
    .orm.public.KnowledgeGap.select(...fields)
    .where({ id, workspaceId })
    .update({ status });
  return row ? toRecord(row as Row) : null;
}

/** Edits a gap's question text. Workspace-scoped, like every gap write. */
export async function editKnowledgeGap(
  workspaceId: string,
  id: string,
  question: string,
): Promise<KnowledgeGapRecord | null> {
  const row = await getDb()
    .orm.public.KnowledgeGap.select(...fields)
    .where({ id, workspaceId })
    .update({ question });
  return row ? toRecord(row as Row) : null;
}

/** Counts unanswered gaps per knowledge base, for the KB list warning icon. */
export async function countOpenGapsByBase(
  workspaceId: string,
): Promise<Map<string, number>> {
  const rows = await getDb()
    .orm.public.KnowledgeGap.select("knowledgeBaseId", "id")
    .where({ workspaceId, status: "needs_answers" })
    .all();
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!row.knowledgeBaseId) continue;
    counts.set(row.knowledgeBaseId, (counts.get(row.knowledgeBaseId) ?? 0) + 1);
  }
  return counts;
}

/** Source ids with at least one unanswered gap, for warning icons in the KB. */
export async function listOpenGapSourceIds(
  workspaceId: string,
): Promise<string[]> {
  const rows = await getDb()
    .orm.public.KnowledgeGap.select("sourceIds")
    .where({ workspaceId, status: "needs_answers" })
    .all();
  return [...new Set(rows.flatMap((row) => [...row.sourceIds]))];
}
