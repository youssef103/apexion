import { Temporal } from "temporal-polyfill";
import { getDb, type Tx } from "./client";
import { ContactNotFoundError, MergeContactsError } from "./errors";
import {
  readContactFull,
  rewriteContactEmails,
  rewriteContactPhones,
  type CrmContactRecord,
  type CrmContactValueInput,
} from "./crm";
import { recordAuditEvent } from "./audit";
import { asVarchar, asVarcharOrNull } from "./varchar";

type Instant = Temporal.Instant;

/** Whose value wins for a mergeable scalar field. */
export type MergeFieldPick = "survivor" | "loser";

/**
 * The contact scalar fields a merge can arbitrate: every other scalar
 * (do-not-disturb switches, avatar) keeps the survivor's value.
 */
export type MergeableContactField =
  | "name"
  | "jobTitle"
  | "companyId"
  | "dateOfBirth"
  | "source"
  | "type"
  | "timeZone";

export type MergeFieldPicks = Partial<
  Record<MergeableContactField, MergeFieldPick>
>;

export type DuplicatePairReason = "same-email" | "same-name-company";

export type DuplicatePair = {
  aId: string;
  bId: string;
  reasons: DuplicatePairReason[];
};

const MERGEABLE_FIELDS: readonly MergeableContactField[] = [
  "name",
  "jobTitle",
  "companyId",
  "dateOfBirth",
  "source",
  "type",
  "timeZone",
];

/**
 * Candidate duplicate contacts, one entry per unordered pair that shares the
 * primary email or shares both name and company. Purely heuristic: the
 * caller decides what to do with the candidates.
 */
export async function detectDuplicatePairs(
  workspaceId: string,
): Promise<DuplicatePair[]> {
  const rows = await getDb()
    .orm.public.CrmContact.select("id", "name", "companyId")
    .include("emails", (emails) =>
      emails.select("value", "position").orderBy((e) => e.position.asc()),
    )
    .where({ workspaceId, deletedAt: null })
    .all();
  const byEmail = new Map<string, string[]>();
  const byNameCompany = new Map<string, string[]>();
  for (const row of rows) {
    const primary = row.emails[0];
    if (primary) {
      const key = primary.value.trim().toLowerCase();
      const bucket = byEmail.get(key) ?? [];
      bucket.push(row.id);
      byEmail.set(key, bucket);
    }
    const nameKey = `${row.name.trim().toLowerCase()}|${row.companyId ?? "none"}`;
    const nameBucket = byNameCompany.get(nameKey) ?? [];
    nameBucket.push(row.id);
    byNameCompany.set(nameKey, nameBucket);
  }
  const pairs = new Map<string, DuplicatePair>();
  const addReason = (
    aId: string,
    bId: string,
    reason: DuplicatePairReason,
  ): void => {
    const [a, b] = aId < bId ? [aId, bId] : [bId, aId];
    if (a === b) return;
    const key = `${a}|${b}`;
    const pair = pairs.get(key) ?? { aId: a, bId: b, reasons: [] };
    if (!pair.reasons.includes(reason)) pair.reasons.push(reason);
    pairs.set(key, pair);
  };
  for (const ids of byEmail.values()) {
    for (const [index, aId] of ids.entries()) {
      for (const bId of ids.slice(index + 1)) addReason(aId, bId, "same-email");
    }
  }
  for (const ids of byNameCompany.values()) {
    for (const [index, aId] of ids.entries()) {
      for (const bId of ids.slice(index + 1)) {
        addReason(aId, bId, "same-name-company");
      }
    }
  }
  return [...pairs.values()];
}

type MergeContact = {
  name: string;
  companyId: string | null;
  jobTitle: string | null;
  dateOfBirth: Instant | null;
  source: string | null;
  type: CrmContactRecord["type"];
  timeZone: string | null;
};

/**
 * Merges the loser contact into the survivor in one transaction. Scalar
 * fields follow the picks (a field without an entry keeps the survivor's
 * value), the email and phone sets fold with the survivor's values first,
 * tags union, opportunities re-point at the survivor (their SetNull on the
 * loser's delete would otherwise wipe `primaryContactId`), task and note
 * links retarget, empty custom-field slots fill from the loser, and the
 * loser row goes away. Both sides get a `merged` audit event.
 */
export async function mergeContacts(
  workspaceId: string,
  survivorId: string,
  loserId: string,
  picks: MergeFieldPicks,
  actorId?: string | null,
  actorName?: string | null,
): Promise<CrmContactRecord> {
  if (survivorId === loserId) {
    throw new MergeContactsError("same-contact");
  }
  for (const field of Object.keys(picks)) {
    if (!MERGEABLE_FIELDS.includes(field as MergeableContactField)) {
      throw new MergeContactsError("unknown-field-pick");
    }
  }
  const db = getDb();
  await db.transaction(async (tx) => {
    const survivor = await readMergeContact(tx, workspaceId, survivorId);
    const loser = await readMergeContact(tx, workspaceId, loserId);
    if (!survivor || !loser) throw new ContactNotFoundError();

    // Scalar arbitration: the picked side's value wins per field.
    const name = pickValue(picks.name, survivor.name, loser.name);
    const jobTitle = pickValue(
      picks.jobTitle,
      survivor.jobTitle,
      loser.jobTitle,
    );
    const companyId = pickValue(
      picks.companyId,
      survivor.companyId,
      loser.companyId,
    );
    const dateOfBirth = pickValue(
      picks.dateOfBirth,
      survivor.dateOfBirth,
      loser.dateOfBirth,
    );
    const source = pickValue(picks.source, survivor.source, loser.source);
    const type = pickValue(picks.type, survivor.type, loser.type);
    const timeZone = pickValue(
      picks.timeZone,
      survivor.timeZone,
      loser.timeZone,
    );
    await tx.orm.public.CrmContact.select("id")
      .where({ id: survivorId, workspaceId })
      .update({
        name: asVarchar<120>(name),
        jobTitle: asVarcharOrNull<120>(jobTitle),
        companyId,
        dateOfBirth,
        source: asVarcharOrNull<60>(source),
        type,
        timeZone: asVarcharOrNull<64>(timeZone),
      });

    // Email and phone sets fold: the survivor's entries first, the loser's
    // non-duplicate ones after, compared on a normalized value.
    await foldContactValues(tx, survivorId, loserId);

    // Tags union: the loser's join rows retarget unless the survivor
    // already carries that tag.
    await retargetTagJoins(tx, survivorId, loserId);

    // Opportunities re-point at the survivor before the loser's row goes
    // away (its SetNull would otherwise wipe their primary contact).
    await tx.orm.public.CrmOpportunity.select("id")
      .where({ primaryContactId: loserId })
      .update({ primaryContactId: survivorId });

    await retargetTaskJoins(tx, survivorId, loserId);
    await retargetNoteJoins(tx, survivorId, loserId);

    // Empty custom-field slots fill from the loser; the loser's remaining
    // values cascade away with its row.
    await foldCustomValues(tx, survivorId, loserId);

    await tx.orm.public.CrmContact.select("id")
      .where({ id: loserId, workspaceId })
      .delete();

    await recordAuditEvent(tx, workspaceId, {
      entityType: "contact",
      entityId: survivorId,
      entityLabel: name,
      action: "merged",
      summary: `Merged with ${loser.name}`,
      ...(actorId !== undefined ? { actorId } : {}),
      ...(!actorId && actorName ? { actorName } : {}),
    });
    await recordAuditEvent(tx, workspaceId, {
      entityType: "contact",
      entityId: loserId,
      entityLabel: loser.name,
      action: "merged",
      summary: `Merged into ${name}`,
      ...(actorId !== undefined ? { actorId } : {}),
      ...(!actorId && actorName ? { actorName } : {}),
    });
  });
  const fresh = await readContactFull(workspaceId, survivorId);
  if (!fresh) throw new Error("The contact row is gone.");
  return fresh;
}

function pickValue<T>(
  pick: MergeFieldPick | undefined,
  survivorValue: T,
  loserValue: T,
): T {
  return pick === "loser" ? loserValue : survivorValue;
}

async function readMergeContact(
  tx: Tx,
  workspaceId: string,
  id: string,
): Promise<MergeContact | null> {
  const row = await tx.orm.public.CrmContact.select(
    "name",
    "companyId",
    "jobTitle",
    "dateOfBirth",
    "source",
    "type",
    "timeZone",
  )
    .where({ id, workspaceId, deletedAt: null })
    .first();
  if (!row) return null;
  return {
    name: row.name,
    companyId: row.companyId,
    jobTitle: row.jobTitle,
    dateOfBirth: row.dateOfBirth
      ? Temporal.Instant.from(row.dateOfBirth.toString())
      : null,
    source: row.source,
    type: row.type,
    timeZone: row.timeZone,
  };
}

/**
 * Retargets one join table's loser rows onto the survivor: rows the survivor
 * already has are deleted (the pair unique key forbids duplicates), the rest
 * move. Works for tag, task, and note joins alike.
 */
async function retargetTagJoins(
  tx: Tx,
  survivorId: string,
  loserId: string,
): Promise<void> {
  const joins = await tx.orm.public.CrmContactTag.select("tagId")
    .where({ contactId: loserId })
    .all();
  if (joins.length === 0) return;
  const survivorJoins = await tx.orm.public.CrmContactTag.select("tagId")
    .where({ contactId: survivorId })
    .all();
  const survivorTags = new Set(survivorJoins.map((join) => join.tagId));
  for (const join of joins) {
    if (survivorTags.has(join.tagId)) {
      await tx.orm.public.CrmContactTag.select("tagId")
        .where({ contactId: loserId, tagId: join.tagId })
        .delete();
    } else {
      await tx.orm.public.CrmContactTag.select("tagId")
        .where({ contactId: loserId, tagId: join.tagId })
        .update({ contactId: survivorId });
    }
  }
}

async function retargetTaskJoins(
  tx: Tx,
  survivorId: string,
  loserId: string,
): Promise<void> {
  const joins = await tx.orm.public.CrmTaskContact.select("taskId")
    .where({ contactId: loserId })
    .all();
  if (joins.length === 0) return;
  const survivorJoins = await tx.orm.public.CrmTaskContact.select("taskId")
    .where({ contactId: survivorId })
    .all();
  const survivorTasks = new Set(survivorJoins.map((join) => join.taskId));
  for (const join of joins) {
    if (survivorTasks.has(join.taskId)) {
      await tx.orm.public.CrmTaskContact.select("taskId")
        .where({ contactId: loserId, taskId: join.taskId })
        .delete();
    } else {
      await tx.orm.public.CrmTaskContact.select("taskId")
        .where({ contactId: loserId, taskId: join.taskId })
        .update({ contactId: survivorId });
    }
  }
}

async function retargetNoteJoins(
  tx: Tx,
  survivorId: string,
  loserId: string,
): Promise<void> {
  const joins = await tx.orm.public.CrmNoteContact.select("noteId")
    .where({ contactId: loserId })
    .all();
  if (joins.length === 0) return;
  const survivorJoins = await tx.orm.public.CrmNoteContact.select("noteId")
    .where({ contactId: survivorId })
    .all();
  const survivorNotes = new Set(survivorJoins.map((join) => join.noteId));
  for (const join of joins) {
    if (survivorNotes.has(join.noteId)) {
      await tx.orm.public.CrmNoteContact.select("noteId")
        .where({ contactId: loserId, noteId: join.noteId })
        .delete();
    } else {
      await tx.orm.public.CrmNoteContact.select("noteId")
        .where({ contactId: loserId, noteId: join.noteId })
        .update({ contactId: survivorId });
    }
  }
}

async function foldContactValues(
  tx: Tx,
  survivorId: string,
  loserId: string,
): Promise<void> {
  const survivorEmails = await tx.orm.public.CrmContactEmail.select("value")
    .where({ contactId: survivorId })
    .orderBy((e) => e.position.asc())
    .all();
  const loserEmails = await tx.orm.public.CrmContactEmail.select("value")
    .where({ contactId: loserId })
    .orderBy((e) => e.position.asc())
    .all();
  await rewriteContactEmails(
    tx,
    survivorId,
    foldValues(
      survivorEmails.map((entry) => ({ value: entry.value })),
      loserEmails.map((entry) => ({ value: entry.value })),
    ),
  );
  const survivorPhones = await tx.orm.public.CrmContactPhone.select("value")
    .where({ contactId: survivorId })
    .orderBy((p) => p.position.asc())
    .all();
  const loserPhones = await tx.orm.public.CrmContactPhone.select("value")
    .where({ contactId: loserId })
    .orderBy((p) => p.position.asc())
    .all();
  await rewriteContactPhones(
    tx,
    survivorId,
    foldValues(
      survivorPhones.map((entry) => ({ value: entry.value })),
      loserPhones.map((entry) => ({ value: entry.value })),
    ),
  );
}

function foldValues(
  survivorValues: readonly CrmContactValueInput[],
  loserValues: readonly CrmContactValueInput[],
): CrmContactValueInput[] {
  const seen = new Set(
    survivorValues.map((entry) => entry.value.trim().toLowerCase()),
  );
  return [
    ...survivorValues,
    ...loserValues.filter((entry) => {
      const normalized = entry.value.trim().toLowerCase();
      if (seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    }),
  ];
}

async function foldCustomValues(
  tx: Tx,
  survivorId: string,
  loserId: string,
): Promise<void> {
  const survivorValues = await tx.orm.public.CrmCustomValue.select("fieldId")
    .where({ contactId: survivorId })
    .all();
  const survivorFields = new Set(survivorValues.map((row) => row.fieldId));
  const loserValues = await tx.orm.public.CrmCustomValue.select(
    "workspaceId",
    "fieldId",
    "value",
  )
    .where({ contactId: loserId })
    .all();
  for (const row of loserValues) {
    if (survivorFields.has(row.fieldId)) continue;
    await tx.orm.public.CrmCustomValue.select("id").create({
      workspaceId: row.workspaceId,
      contactId: survivorId,
      fieldId: row.fieldId,
      value: row.value,
    });
  }
}
