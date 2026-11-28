import { and } from "@prisma/orm-postgres/orm-client";
import { getDb, type Tx } from "./client";
import {
  ContactNotFoundError,
  TagExistsError,
  TagNotFoundError,
  isUniqueViolation,
} from "./errors";
import { asVarchar, asVarcharOrNull } from "./varchar";

export type CrmTagRecord = {
  id: string;
  workspaceId: string;
  name: string;
  color: string | null;
  createdAt: string;
  updatedAt: string;
};

const tagFields = [
  "id",
  "workspaceId",
  "name",
  "color",
  "createdAt",
  "updatedAt",
] as const;

type TagRow = {
  id: string;
  workspaceId: string;
  name: string;
  color: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toTagRecord(row: TagRow): CrmTagRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    color: row.color,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

/** Every tag of the workspace, oldest first. */
export async function listTags(workspaceId: string): Promise<CrmTagRecord[]> {
  const rows = await getDb()
    .orm.public.CrmTag.select(...tagFields)
    .where({ workspaceId })
    .orderBy((t) => t.createdAt.asc())
    .all();
  return rows.map(toTagRecord);
}

/**
 * Creates a tag. `TagExistsError` when the workspace already has a tag with
 * that name (the (workspace_id, name) unique key is the guard).
 */
export async function createTag(
  workspaceId: string,
  input: { name: string; color?: string | null },
): Promise<CrmTagRecord> {
  try {
    const row = await getDb()
      .orm.public.CrmTag.select(...tagFields)
      .create({
        workspaceId,
        name: asVarchar<60>(input.name),
        ...(input.color !== undefined
          ? { color: asVarcharOrNull<20>(input.color) }
          : {}),
      });
    return toTagRecord(row);
  } catch (error) {
    if (isUniqueViolation(error, "crm_tags_workspace_id_name_key")) {
      throw new TagExistsError();
    }
    throw error;
  }
}

/** Renames a tag and, when `color` is given, replaces or clears it.
 * `TagExistsError` on a name collision. `null` when absent. */
export async function renameTag(
  workspaceId: string,
  id: string,
  name: string,
  color?: string | null,
): Promise<CrmTagRecord | null> {
  try {
    const row = await getDb()
      .orm.public.CrmTag.select(...tagFields)
      .where({ id, workspaceId })
      .update({
        name: asVarchar<60>(name),
        ...(color !== undefined ? { color: asVarcharOrNull<20>(color) } : {}),
      });
    return row ? toTagRecord(row) : null;
  } catch (error) {
    if (isUniqueViolation(error, "crm_tags_workspace_id_name_key")) {
      throw new TagExistsError();
    }
    throw error;
  }
}

/** Deletes the tag; the contact join rows cascade away. `null` when absent. */
export async function deleteTag(
  workspaceId: string,
  id: string,
): Promise<CrmTagRecord | null> {
  const row = await getDb()
    .orm.public.CrmTag.select(...tagFields)
    .where({ id, workspaceId })
    .first();
  if (!row) return null;
  await getDb()
    .orm.public.CrmTag.select("id")
    .where({ id, workspaceId })
    .delete();
  return toTagRecord(row);
}

/**
 * Replaces one contact's complete tag set in a transaction: tags not in the
 * incoming list are removed, missing ones are added. Duplicate tag ids are
 * ignored; every tag must belong to the workspace (`TagNotFoundError`).
 * Returns the contact's new tag set.
 */
export async function setContactTags(
  workspaceId: string,
  contactId: string,
  tagIds: readonly string[],
): Promise<CrmTagRecord[]> {
  return getDb().transaction(async (tx) => {
    await assertContact(tx, workspaceId, contactId);
    const wanted = [...new Set(tagIds)];
    if (wanted.length > 0) {
      const owned = await tx.orm.public.CrmTag.select("id")
        .where((t) => and(t.workspaceId.eq(workspaceId), t.id.in(wanted)))
        .all();
      if (owned.length !== wanted.length) throw new TagNotFoundError();
    }
    const existing = await tx.orm.public.CrmContactTag.select("tagId")
      .where({ contactId })
      .all();
    const existingIds = new Set(existing.map((join) => join.tagId));
    for (const id of existingIds) {
      if (!wanted.includes(id)) {
        await tx.orm.public.CrmContactTag.select("tagId")
          .where({ contactId, tagId: id })
          .delete();
      }
    }
    for (const tagId of wanted) {
      if (!existingIds.has(tagId)) {
        await tx.orm.public.CrmContactTag.select("tagId").create({
          contactId,
          tagId,
        });
      }
    }
    return readTagsOf(tx, workspaceId, contactId);
  });
}

/**
 * The tags carried by the contact, oldest first. The join rows always point
 * at same-workspace tags (both foreign keys are workspace-scoped through
 * their parent rows), so this read is a join, not a tenant check.
 */
export async function readTagsOf(
  tx: Tx,
  workspaceId: string,
  contactId: string,
): Promise<CrmTagRecord[]> {
  const joins = await tx.orm.public.CrmContactTag.select("tagId")
    .where({ contactId })
    .all();
  if (joins.length === 0) return [];
  const rows = await tx.orm.public.CrmTag.select(...tagFields)
    .where((t) =>
      and(
        t.workspaceId.eq(workspaceId),
        t.id.in(joins.map((join) => join.tagId)),
      ),
    )
    .orderBy((t) => t.createdAt.asc())
    .all();
  return rows.map(toTagRecord);
}

/**
 * Many contacts' tag sets in one pass, for the contact list. Same
 * join-not-tenant-check reasoning as `readTagsOf`.
 */
export async function listTagsByContact(
  workspaceId: string,
  contactIds: readonly string[],
): Promise<Map<string, CrmTagRecord[]>> {
  const result = new Map<string, CrmTagRecord[]>();
  if (contactIds.length === 0) return result;
  const joins = await getDb()
    .orm.public.CrmContactTag.select("contactId", "tagId")
    .where((ct) => ct.contactId.in([...contactIds]))
    .all();
  if (joins.length === 0) return result;
  const rows = await getDb()
    .orm.public.CrmTag.select(...tagFields)
    .where((t) =>
      and(
        t.workspaceId.eq(workspaceId),
        t.id.in([...new Set(joins.map((join) => join.tagId))]),
      ),
    )
    .orderBy((t) => t.createdAt.asc())
    .all();
  const tags = new Map(rows.map((row) => [row.id, toTagRecord(row)]));
  for (const join of joins) {
    const tag = tags.get(join.tagId);
    if (!tag) continue;
    const list = result.get(join.contactId) ?? [];
    list.push(tag);
    result.set(join.contactId, list);
  }
  return result;
}

async function assertContact(
  tx: Tx,
  workspaceId: string,
  contactId: string,
): Promise<void> {
  const contact = await tx.orm.public.CrmContact.select("id")
    .where({ id: contactId, workspaceId })
    .first();
  if (!contact) throw new ContactNotFoundError();
}
