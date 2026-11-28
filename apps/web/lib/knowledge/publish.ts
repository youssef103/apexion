import "server-only";
import { hasKnowledge, type SourceRecord } from "@systemcraft/db";
import type { Source } from "@systemcraft/shared";
import { publishWorkspaceEvent } from "@/lib/realtime/publish";

export function toSource(record: SourceRecord): Source {
  return {
    id: record.id,
    kind: record.kind,
    name: record.name,
    status: record.status,
    error: record.error,
    size: record.size,
    chunkCount: record.chunkCount,
    url: record.url,
    knowledgeBaseId: record.knowledgeBaseId,
    refreshCadence: record.refreshCadence,
    crawlRoot: record.crawlRoot,
    question: record.question,
    answer: record.answer,
    gapCount: 0,
    conflictCount: 0,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function publishSourceUpdated(
  workspaceId: string,
  source: Source,
): Promise<void> {
  await publishWorkspaceEvent(workspaceId, { type: "source.updated", source });
}

export async function publishSourceDeleted(
  workspaceId: string,
  sourceId: string,
): Promise<void> {
  await publishWorkspaceEvent(workspaceId, {
    type: "source.deleted",
    sourceId,
  });
}

export async function publishKnowledgeUpdated(
  workspaceId: string,
  suggestedQuestions: string[] = [],
): Promise<void> {
  await publishWorkspaceEvent(workspaceId, {
    type: "knowledge.updated",
    suggestedQuestions,
    hasKnowledge: await hasKnowledge(workspaceId),
  });
}
