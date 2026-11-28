import { and } from "@prisma/orm-postgres/orm-client";
import { getDb, type Tx } from "./client";
import { NoteContactNotFoundError } from "./errors";
import { asVarcharOrNull } from "./varchar";
import {
  auditEditedSummary,
  changedInputKeys,
  recordAuditEvent,
  type CrmAuditEventInput,
} from "./audit";

export type CrmNoteRecord = {
  id: string;
  workspaceId: string;
  title: string | null;
  body: string | null;
  /** A preset color key interpreted by the UI. */
  color: string | null;
  /** The contacts the note is about. */
  contacts: { id: string; name: string }[];
  createdAt: string;
  updatedAt: string;
};

export type CrmNoteSave = {
  title?: string | null;
  body?: string | null;
  color?: string | null;
  contactIds?: readonly string[];
};

export type CrmNoteUpdate = {
  title?: string | null;
  body?: string | null;
  color?: string | null;
  contactIds?: readonly string[];
};

/** The note's display label: its title, else the body's opening text. */
function noteLabel(
  title: string | null | undefined,
  body: string | null | undefined,
): string {
  return (
    title ?? (body?.trim() ? body.trim().slice(0, 80) : null) ?? "Untitled note"
  );
}

/** The audit event for one of this module's note writes. */
function auditInput(
  entityId: string,
  entityLabel: string,
  action: "created" | "edited" | "deleted",
  audit: { actorId: string } | undefined,
  summary?: string | null,
): CrmAuditEventInput {
  return {
    entityType: "note",
    entityId,
    entityLabel,
    action,
    summary: summary ?? null,
    ...(audit !== undefined ? { actorId: audit.actorId } : {}),
  };
}

const noteFields = [
  "id",
  "workspaceId",
  "title",
  "body",
  "color",
  "createdAt",
  "updatedAt",
] as const;

type NoteRow = {
  id: string;
  workspaceId: string;
  title: string | null;
  body: string | null;
  color: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toNoteRecord(
  row: NoteRow,
  contacts: { id: string; name: string }[],
): CrmNoteRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    body: row.body,
    color: row.color,
    contacts,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

/** One contact's notes, newest first. */
export async function listNotesByContact(
  workspaceId: string,
  contactId: string,
): Promise<CrmNoteRecord[]> {
  const joins = await getDb()
    .orm.public.CrmNoteContact.select("noteId")
    .where({ contactId })
    .all();
  if (joins.length === 0) return [];
  const rows = await getDb()
    .orm.public.CrmNote.select(...noteFields)
    .where((n) =>
      and(
        n.workspaceId.eq(workspaceId),
        n.id.in(joins.map((join) => join.noteId)),
      ),
    )
    .orderBy((n) => n.createdAt.desc())
    .all();
  return attachContacts(workspaceId, rows);
}

/** The workspace's most recent notes, newest first. */
export async function listRecentNotes(
  workspaceId: string,
  limit: number,
): Promise<CrmNoteRecord[]> {
  const rows = await getDb()
    .orm.public.CrmNote.select(...noteFields)
    .where({ workspaceId })
    .orderBy((n) => n.createdAt.desc())
    .limit(limit)
    .all();
  return attachContacts(workspaceId, rows);
}

/**
 * Creates a note. Every contact must belong to the workspace
 * (`NoteContactNotFoundError`).
 */
export async function createNote(
  workspaceId: string,
  input: CrmNoteSave,
  audit?: { actorId: string },
): Promise<CrmNoteRecord> {
  const db = getDb();
  const createdId = await db.transaction(async (tx) => {
    await assertRelated(tx, workspaceId, input.contactIds);
    const created = await tx.orm.public.CrmNote.select("id").create({
      workspaceId,
      ...(input.title !== undefined
        ? { title: asVarcharOrNull<200>(input.title) }
        : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.color !== undefined
        ? { color: asVarcharOrNull<20>(input.color) }
        : {}),
    });
    if (input.contactIds !== undefined) {
      await writeNoteContacts(tx, created.id, input.contactIds);
    }
    if (audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(
          created.id,
          noteLabel(input.title, input.body),
          "created",
          audit,
        ),
      );
    }
    return created.id;
  });
  const row = await readNote(workspaceId, createdId);
  if (!row) throw new Error("The note row is gone.");
  const [record] = await attachContacts(workspaceId, [row]);
  if (!record) throw new Error("The note row is gone.");
  return record;
}

/**
 * Saves the scalar fields and, when `contactIds` is given, replaces the
 * note's complete contact set. Same workspace validations as creation.
 */
export async function updateNote(
  workspaceId: string,
  id: string,
  input: CrmNoteUpdate,
  audit?: { actorId: string },
): Promise<CrmNoteRecord | null> {
  const db = getDb();
  const changed = changedInputKeys(input);
  const updated = await db.transaction(async (tx) => {
    await assertRelated(tx, workspaceId, input.contactIds);
    const row = await tx.orm.public.CrmNote.select("id", "title", "body")
      .where({ id, workspaceId })
      .update({
        ...(input.title !== undefined
          ? { title: asVarcharOrNull<200>(input.title) }
          : {}),
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.color !== undefined
          ? { color: asVarcharOrNull<20>(input.color) }
          : {}),
      });
    if (!row) return false;
    if (input.contactIds !== undefined) {
      await tx.orm.public.CrmNoteContact.select("noteId")
        .where({ noteId: id })
        .delete();
      await writeNoteContacts(tx, id, input.contactIds);
    }
    if (audit && changed.length > 0) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(
          id,
          noteLabel(row.title, row.body),
          "edited",
          audit,
          auditEditedSummary(changed),
        ),
      );
    }
    return true;
  });
  if (!updated) return null;
  const row = await readNote(workspaceId, id);
  if (!row) throw new Error("The note row is gone.");
  const [record] = await attachContacts(workspaceId, [row]);
  if (!record) throw new Error("The note row is gone.");
  return record;
}

/** Deletes the note; its contact join rows cascade away. `null` when absent. */
export async function deleteNote(
  workspaceId: string,
  id: string,
  audit?: { actorId: string },
): Promise<CrmNoteRecord | null> {
  const row = await readNote(workspaceId, id);
  if (!row) return null;
  const deleted = await getDb().transaction(async (tx) => {
    const label = await tx.orm.public.CrmNote.select("title", "body")
      .where({ id, workspaceId })
      .first();
    const deleted = await tx.orm.public.CrmNote.select("id")
      .where({ id, workspaceId })
      .delete();
    if (!deleted) return null;
    if (label && audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(id, noteLabel(label.title, label.body), "deleted", audit),
      );
    }
    return deleted;
  });
  if (!deleted) return null;
  const [record] = await attachContacts(workspaceId, [row]);
  if (!record) throw new Error("The note row is gone.");
  return record;
}

async function readNote(
  workspaceId: string,
  id: string,
): Promise<NoteRow | null> {
  return getDb()
    .orm.public.CrmNote.select(...noteFields)
    .where({ id, workspaceId })
    .first();
}

/**
 * Contact labels for many notes in one pass. The join rows only point at
 * same-workspace contacts (both foreign keys are workspace-scoped through
 * their parent rows), so this read is a join, not a tenant check.
 */
async function attachContacts(
  workspaceId: string,
  rows: NoteRow[],
): Promise<CrmNoteRecord[]> {
  if (rows.length === 0) return [];
  const joins = await getDb()
    .orm.public.CrmNoteContact.select("noteId", "contactId")
    .where((nc) => nc.noteId.in(rows.map((row) => row.id)))
    .all();
  const contactIds = [...new Set(joins.map((join) => join.contactId))];
  const contacts = contactIds.length
    ? await getDb()
        .orm.public.CrmContact.select("id", "name")
        .where((c) => and(c.workspaceId.eq(workspaceId), c.id.in(contactIds)))
        .all()
    : [];
  const names = new Map(contacts.map((contact) => [contact.id, contact.name]));
  return rows.map((row) => {
    const contactsOfNote = joins
      .filter((join) => join.noteId === row.id)
      .flatMap((join) => {
        const name = names.get(join.contactId);
        return name ? [{ id: join.contactId, name }] : [];
      });
    return toNoteRecord(row, contactsOfNote);
  });
}

/** Writes the note's contact join rows from an already-validated id set. */
async function writeNoteContacts(
  tx: Tx,
  noteId: string,
  contactIds: readonly string[],
): Promise<void> {
  for (const contactId of new Set(contactIds)) {
    await tx.orm.public.CrmNoteContact.select("noteId").create({
      noteId,
      contactId,
    });
  }
}

async function assertRelated(
  tx: Tx,
  workspaceId: string,
  contactIds: readonly string[] | undefined,
): Promise<void> {
  if (contactIds === undefined) return;
  const ids = [...new Set(contactIds)];
  if (ids.length === 0) return;
  const owned = await tx.orm.public.CrmContact.select("id")
    .where((c) => and(c.workspaceId.eq(workspaceId), c.id.in(ids)))
    .all();
  if (owned.length !== ids.length) throw new NoteContactNotFoundError();
}
