import { and } from "@prisma/orm-postgres/orm-client";
import { getDb } from "./client";

/** Chunks scoped to one knowledge base, used by per-KB suggested questions. */
export async function listKnowledgeSampleForBase(
  workspaceId: string,
  baseId: string,
  limit: number,
): Promise<
  { sourceId: string; sourceName: string; position: number; content: string }[]
> {
  const sources = await getDb()
    .orm.public.Source.select("id")
    .where({ workspaceId, knowledgeBaseId: baseId })
    .all();
  const sourceIds = sources.map((source) => source.id);
  if (sourceIds.length === 0) return [];
  const rows = await getDb()
    .orm.public.Chunk.select("sourceId", "position", "content")
    .include("source", (source) => source.select("name"))
    .where((chunk) =>
      and(chunk.workspaceId.eq(workspaceId), chunk.sourceId.in(sourceIds)),
    )
    .orderBy([(chunk) => chunk.position.asc(), (chunk) => chunk.sourceId.asc()])
    .limit(limit)
    .all();
  return rows.map((row) => ({
    sourceId: row.sourceId,
    sourceName: row.source?.name ?? "",
    position: row.position,
    content: row.content,
  }));
}

export async function knowledgeFingerprintForBase(
  workspaceId: string,
  baseId: string,
): Promise<string> {
  const plan = getDb().raw.sql`
    SELECT coalesce(string_agg(s.id::text || ':' || s.revision::text, ',' ORDER BY s.id), '') AS fingerprint
    FROM sources s
    WHERE s.workspace_id = ${workspaceId}::uuid
      AND s.knowledge_base_id = ${baseId}::uuid
      AND s.chunk_count > 0`
    .returnsRow({ fingerprint: "pg/text@1" })
    .build();
  const [row] = await getDb().runtime().query(plan);
  return row?.fingerprint ?? "";
}

/** Source ids inside one knowledge base, for scoped retrieval. */
export async function listSourceIdsForBase(
  workspaceId: string,
  baseId: string,
): Promise<string[]> {
  const rows = await getDb()
    .orm.public.Source.select("id")
    .where({ workspaceId, knowledgeBaseId: baseId })
    .all();
  return rows.map((row) => row.id);
}
