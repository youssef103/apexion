import { and } from "@prisma/orm-postgres/orm-client";
import { getDb } from "./client";

function normalize(question: string): string {
  return question.trim().replace(/\s+/g, " ").toLowerCase();
}

export async function listConflictSourceIds(
  workspaceId: string,
): Promise<Map<string, number>> {
  const db = getDb();
  const conflicts = new Map<string, number>();

  const faqs = await db.orm.public.Source.select("id", "question", "answer")
    .where({ workspaceId, kind: "faq" })
    .all();
  const groups = new Map<string, { id: string; answer: string }[]>();
  for (const faq of faqs) {
    const q = faq.question ? normalize(faq.question) : "";
    if (!q) continue;
    const group = groups.get(q) ?? [];
    group.push({ id: faq.id, answer: faq.answer?.trim() ?? "" });
    groups.set(q, group);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    if (new Set(group.map((f) => f.answer)).size < 2) continue;
    for (const f of group) {
      conflicts.set(f.id, Math.max(conflicts.get(f.id) ?? 0, group.length - 1));
    }
  }

  const gaps = await db.orm.public.KnowledgeGap.select("sourceIds")
    .where((gap) =>
      and(gap.workspaceId.eq(workspaceId), gap.status.eq("needs_answers")),
    )
    .all();
  for (const gap of gaps) {
    if (gap.sourceIds.length < 2) continue;
    for (const id of gap.sourceIds) {
      conflicts.set(
        id,
        Math.max(conflicts.get(id) ?? 0, gap.sourceIds.length - 1),
      );
    }
  }
  return conflicts;
}
