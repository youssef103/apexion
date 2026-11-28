/**
 * Pure helpers for detecting contradictions in a knowledge base. Kept here so
 * the 2+ rule can be tested without a database. A single source can never be a
 * conflict — every conflicting source is returned, not just one of the pair.
 */

export type FaqForConflict = {
  id: string;
  question: string | null;
  answer: string | null;
};

function normalize(question: string): string {
  return question.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Source id -> number of other sources it contradicts. */
export function findConflictingFaqs(
  faqs: readonly FaqForConflict[],
): Map<string, number> {
  const groups = new Map<string, FaqForConflict[]>();
  for (const faq of faqs) {
    const question = faq.question ? normalize(faq.question) : "";
    if (!question) continue;
    const group = groups.get(question) ?? [];
    group.push(faq);
    groups.set(question, group);
  }
  const conflicts = new Map<string, number>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const answers = new Set(group.map((faq) => faq.answer?.trim() ?? ""));
    if (answers.size < 2) continue;
    for (const faq of group) {
      conflicts.set(
        faq.id,
        Math.max(conflicts.get(faq.id) ?? 0, group.length - 1),
      );
    }
  }
  return conflicts;
}

/** A gap whose agent turn consulted 2+ sources may be a disagreement. */
export function findConflictingGapSources(
  gaps: readonly { sourceIds: readonly string[] }[],
): Map<string, number> {
  const conflicts = new Map<string, number>();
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
