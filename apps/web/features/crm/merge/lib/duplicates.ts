import type { CrmContact } from "@systemcraft/shared";

export type DuplicateReason = "same-email" | "same-name-company";

/** One candidate pair: the older record is the default survivor. */
export type DuplicateCandidate = {
  survivor: CrmContact;
  loser: CrmContact;
  reasons: DuplicateReason[];
};

export const REASON_LABELS: Record<DuplicateReason, string> = {
  "same-email": "Same email",
  "same-name-company": "Same name and company",
};

const olderFirst = (a: CrmContact, b: CrmContact): CrmContact[] => {
  if (a.createdAt < b.createdAt) return [a, b];
  if (b.createdAt < a.createdAt) return [b, a];
  return a.id < b.id ? [a, b] : [b, a];
};

/**
 * Client-side duplicate detection, mirroring the database's
 * `detectDuplicatePairs` heuristic: two contacts are candidates when they
 * share a primary email (trimmed, case-insensitive), or share both a name and
 * a company. Purely heuristic — the owner decides what to merge.
 */
export function detectDuplicateCandidates(
  contacts: readonly CrmContact[],
): DuplicateCandidate[] {
  const byEmail = new Map<string, CrmContact[]>();
  const byNameCompany = new Map<string, CrmContact[]>();
  for (const contact of contacts) {
    const primaryEmail = contact.emails[0]?.value;
    if (primaryEmail) {
      const key = primaryEmail.trim().toLowerCase();
      const bucket = byEmail.get(key) ?? [];
      bucket.push(contact);
      byEmail.set(key, bucket);
    }
    const nameKey = `${contact.name.trim().toLowerCase()}|${contact.companyId}`;
    const nameBucket = byNameCompany.get(nameKey) ?? [];
    nameBucket.push(contact);
    byNameCompany.set(nameKey, nameBucket);
  }

  const pairs = new Map<
    string,
    { a: CrmContact; b: CrmContact; reasons: DuplicateReason[] }
  >();
  const addReason = (
    a: CrmContact,
    b: CrmContact,
    reason: DuplicateReason,
  ): void => {
    if (a.id === b.id) return;
    const [first, second] = a.id < b.id ? [a, b] : [b, a];
    const key = `${first.id}|${second.id}`;
    const pair = pairs.get(key);
    if (pair) {
      if (!pair.reasons.includes(reason)) pair.reasons.push(reason);
    } else {
      pairs.set(key, { a: first, b: second, reasons: [reason] });
    }
  };
  for (const bucket of byEmail.values()) {
    for (const [index, a] of bucket.entries()) {
      for (const b of bucket.slice(index + 1)) addReason(a, b, "same-email");
    }
  }
  for (const bucket of byNameCompany.values()) {
    for (const [index, a] of bucket.entries()) {
      for (const b of bucket.slice(index + 1)) {
        addReason(a, b, "same-name-company");
      }
    }
  }

  return (
    [...pairs.values()]
      .map((pair) => {
        const [survivor, loser] = olderFirst(pair.a, pair.b);
        return { survivor, loser, reasons: pair.reasons };
      })
      // Oldest pairs first, matching the contacts list's creation order.
      .sort((a, b) => a.survivor.createdAt.localeCompare(b.survivor.createdAt))
  );
}
