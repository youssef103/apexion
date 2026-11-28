import { and } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import { getDb, type Tx } from "./client";
import { ContactNotFoundError, CustomFieldNotFoundError } from "./errors";
import { asVarchar, asVarcharOrNull } from "./varchar";

export type CrmCustomFieldTypeValue = "text" | "number" | "date" | "select";

export type CrmCustomFieldRecord = {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  type: CrmCustomFieldTypeValue;
  /** Select fields only: the option strings. */
  options: string[] | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/** One contact value: `value === null` means the field is empty for it. */
export type CrmContactCustomValueEntry = {
  fieldId: string;
  value: string | null;
};

const fieldFields = [
  "id",
  "workspaceId",
  "name",
  "slug",
  "type",
  "options",
  "archivedAt",
  "createdAt",
  "updatedAt",
] as const;

type FieldRow = {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  type: CrmCustomFieldTypeValue;
  options: unknown;
  archivedAt: { toString(): string } | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toFieldRecord(row: FieldRow): CrmCustomFieldRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    slug: row.slug,
    type: row.type,
    options: toStringArrayOrNull(row.options),
    archivedAt: row.archivedAt ? row.archivedAt.toString() : null,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

// Select options are written as a json array of strings; anything else in the
// column is treated as absent.
function toStringArrayOrNull(value: unknown): string[] | null {
  return Array.isArray(value) &&
    value.every((entry) => typeof entry === "string")
    ? (value as string[])
    : null;
}

/**
 * Kebab-case of a field name: lowercase, non-alphanumerics become dashes,
 * repeats collapse, leading/trailing dashes go, capped at 120 characters.
 */
export function slugifyCustomFieldName(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
  return slug === "" ? "field" : slug;
}

/**
 * The workspace's custom fields, archived ones included, oldest first, each
 * with the number of contacts carrying a row for it.
 */
export async function listCustomFields(
  workspaceId: string,
): Promise<(CrmCustomFieldRecord & { valuesCount: number })[]> {
  const rows = await getDb()
    .orm.public.CrmCustomField.select(...fieldFields)
    .where({ workspaceId })
    .orderBy((f) => f.createdAt.asc())
    .all();
  const values = await getDb()
    .orm.public.CrmCustomValue.select("fieldId")
    .where({ workspaceId })
    .all();
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value.fieldId, (counts.get(value.fieldId) ?? 0) + 1);
  }
  return rows.map((row) => ({
    ...toFieldRecord(row),
    valuesCount: counts.get(row.id) ?? 0,
  }));
}

/** Reads the field's slug candidates: the base slug, then base-2, base-3… */
async function nextFreeSlug(
  tx: Tx,
  workspaceId: string,
  name: string,
): Promise<string> {
  const base = slugifyCustomFieldName(name);
  const taken = await tx.orm.public.CrmCustomField.select("slug")
    .where({ workspaceId })
    .all();
  const takenSlugs = new Set(taken.map((row) => String(row.slug)));
  if (!takenSlugs.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`.slice(0, 120);
    if (!takenSlugs.has(candidate)) return candidate;
  }
}

/**
 * Creates a custom field. The slug is server-owned (kebab-case of the name,
 * made unique per workspace with a `-2`-style suffix).
 */
export async function createCustomField(
  workspaceId: string,
  input: {
    name: string;
    type: CrmCustomFieldTypeValue;
    options?: string[] | null;
  },
): Promise<CrmCustomFieldRecord> {
  return getDb().transaction(async (tx) => {
    const slug = await nextFreeSlug(tx, workspaceId, input.name);
    const row = await tx.orm.public.CrmCustomField.select(
      ...fieldFields,
    ).create({
      workspaceId,
      name: asVarchar<120>(input.name),
      slug: asVarchar<120>(slug),
      type: input.type,
      ...(input.options !== undefined && input.options !== null
        ? { options: input.options }
        : {}),
    });
    return toFieldRecord(row);
  });
}

/**
 * Renames a field (the slug regenerates) and replaces select options. The
 * type is immutable after creation. `null` when absent.
 */
export async function updateCustomField(
  workspaceId: string,
  id: string,
  input: { name?: string; options?: string[] | null },
): Promise<CrmCustomFieldRecord | null> {
  return getDb().transaction(async (tx) => {
    const slug =
      input.name === undefined
        ? undefined
        : await nextFreeSlug(tx, workspaceId, input.name);
    const row = await tx.orm.public.CrmCustomField.select(...fieldFields)
      .where({ id, workspaceId })
      .update({
        ...(input.name !== undefined
          ? { name: asVarchar<120>(input.name) }
          : {}),
        ...(slug !== undefined ? { slug: asVarchar<120>(slug) } : {}),
        ...(input.options !== undefined
          ? {
              options:
                input.options === null || input.options.length === 0
                  ? null
                  : input.options,
            }
          : {}),
      });
    return row ? toFieldRecord(row) : null;
  });
}

/** Archives or unarchives a field. `null` when absent. */
export async function archiveCustomField(
  workspaceId: string,
  id: string,
  archived: boolean,
): Promise<CrmCustomFieldRecord | null> {
  const row = await getDb()
    .orm.public.CrmCustomField.select(...fieldFields)
    .where({ id, workspaceId })
    .update({ archivedAt: archived ? Temporal.Now.instant() : null });
  return row ? toFieldRecord(row) : null;
}

/** Deletes the field; its contact values cascade away. `null` when absent. */
export async function deleteCustomField(
  workspaceId: string,
  id: string,
): Promise<CrmCustomFieldRecord | null> {
  const row = await getDb()
    .orm.public.CrmCustomField.select(...fieldFields)
    .where({ id, workspaceId })
    .first();
  if (!row) return null;
  await getDb()
    .orm.public.CrmCustomField.select("id")
    .where({ id, workspaceId })
    .delete();
  return toFieldRecord(row);
}

/**
 * One contact's custom values, every stored row included. Only the values of
 * this workspace's fields exist (writes validate the field ids), so the read
 * needs no per-field tenant check.
 */
export async function getContactCustomValues(
  workspaceId: string,
  contactId: string,
): Promise<CrmContactCustomValueEntry[]> {
  return getDb().transaction(async (tx) => {
    await assertContact(tx, workspaceId, contactId);
    const rows = await tx.orm.public.CrmCustomValue.select("fieldId", "value")
      .where({ contactId })
      .all();
    return rows.map((row) => ({ fieldId: row.fieldId, value: row.value }));
  });
}

/**
 * Replaces part of one contact's custom values in a transaction: an entry
 * with a string sets the value (upsert), an entry without one (or `null`)
 * clears the row. Every fieldId must belong to this workspace
 * (`CustomFieldNotFoundError`).
 */
export async function setContactCustomValues(
  workspaceId: string,
  contactId: string,
  values: readonly { fieldId: string; value?: string | null }[],
): Promise<void> {
  await getDb().transaction(async (tx) => {
    await assertContact(tx, workspaceId, contactId);
    const fieldIds = [...new Set(values.map((entry) => entry.fieldId))];
    if (fieldIds.length > 0) {
      const owned = await tx.orm.public.CrmCustomField.select("id")
        .where((f) => and(f.workspaceId.eq(workspaceId), f.id.in(fieldIds)))
        .all();
      if (owned.length !== fieldIds.length) {
        throw new CustomFieldNotFoundError();
      }
    }
    for (const entry of values) {
      const existing = await tx.orm.public.CrmCustomValue.select("id")
        .where({ contactId, fieldId: entry.fieldId })
        .first();
      if (entry.value === undefined || entry.value === null) {
        if (existing) {
          await tx.orm.public.CrmCustomValue.select("id")
            .where({ id: existing.id })
            .delete();
        }
        continue;
      }
      const value = asVarcharOrNull<1000>(entry.value);
      if (existing) {
        await tx.orm.public.CrmCustomValue.select("id")
          .where({ id: existing.id })
          .update({ value });
      } else {
        await tx.orm.public.CrmCustomValue.select("id").create({
          workspaceId,
          contactId,
          fieldId: entry.fieldId,
          value,
        });
      }
    }
  });
}

/**
 * Many contacts' custom values in one pass, for the contact list. Value rows
 * only exist for same-workspace fields (writes validate the field ids), so
 * the read needs no per-field tenant check.
 */
export async function listCustomValuesByContact(
  contactIds: readonly string[],
): Promise<Map<string, CrmContactCustomValueEntry[]>> {
  const result = new Map<string, CrmContactCustomValueEntry[]>();
  if (contactIds.length === 0) return result;
  const rows = await getDb()
    .orm.public.CrmCustomValue.select("contactId", "fieldId", "value")
    .where((cv) => cv.contactId.in([...contactIds]))
    .all();
  for (const row of rows) {
    const list = result.get(row.contactId) ?? [];
    list.push({ fieldId: row.fieldId, value: row.value });
    result.set(row.contactId, list);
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
