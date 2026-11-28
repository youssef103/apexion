"use client";

import {
  type CrmContact,
  type CrmCustomField,
  type CrmSmartListFilter,
  type CrmSmartListSort,
} from "@systemcraft/shared";
import { client } from "@/lib/orpc/client";
import { formatDate } from "../format";

/** Column metadata the contacts table, the export, and the smart lists share. */
export type ContactColumnMeta = {
  id: string;
  label: string;
  kind: "text" | "number" | "date" | "select" | "tags";
  group: string;
};

export const CONTACT_CORE_COLUMNS: readonly ContactColumnMeta[] = [
  { id: "name", label: "Name", kind: "text", group: "Contact" },
  { id: "phone", label: "Phone", kind: "text", group: "Contact" },
  { id: "email", label: "Email", kind: "text", group: "Contact" },
  { id: "companyName", label: "Company", kind: "text", group: "Contact" },
  { id: "type", label: "Type", kind: "select", group: "Details" },
  { id: "timeZone", label: "Time zone", kind: "text", group: "Details" },
  { id: "source", label: "Source", kind: "text", group: "Details" },
  {
    id: "dateOfBirth",
    label: "Date of birth",
    kind: "date",
    group: "Details",
  },
  { id: "tags", label: "Tags", kind: "tags", group: "Tags" },
  { id: "createdAt", label: "Added", kind: "date", group: "Activity" },
];

const CUSTOM_COLUMN_PREFIX = "custom:";

export function customColumnId(fieldId: string): string {
  return `${CUSTOM_COLUMN_PREFIX}${fieldId}`;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** The plain-text value of one column for a contact; "" when the cell is empty. */
export function contactCellText(contact: CrmContact, columnId: string): string {
  switch (columnId) {
    case "name":
      return contact.name;
    case "phone":
      return contact.phones[0]?.value ?? "";
    case "email":
      return contact.emails[0]?.value ?? "";
    case "companyName":
      return contact.companyName ?? "";
    case "type":
      return contact.type ? capitalize(contact.type) : "";
    case "timeZone":
      return contact.timeZone ?? "";
    case "source":
      return contact.source ?? "";
    case "dateOfBirth":
      return contact.dateOfBirth ?? "";
    case "tags":
      return contact.tags.map((tag) => tag.name).join(";");
    case "createdAt":
      return formatDate(contact.createdAt);
    default:
      if (columnId.startsWith(CUSTOM_COLUMN_PREFIX)) {
        const fieldId = columnId.slice(CUSTOM_COLUMN_PREFIX.length);
        return (
          contact.customValues.find((entry) => entry.fieldId === fieldId)
            ?.value ?? ""
        );
      }
      return "";
  }
}

/** A column's label; an id that names a deleted custom field falls back to the id. */
export function contactColumnLabel(
  columnId: string,
  customFields: readonly CrmCustomField[],
): string {
  if (!columnId.startsWith(CUSTOM_COLUMN_PREFIX)) {
    return (
      CONTACT_CORE_COLUMNS.find((column) => column.id === columnId)?.label ??
      columnId
    );
  }
  const fieldId = columnId.slice(CUSTOM_COLUMN_PREFIX.length);
  const field = customFields.find((entry) => entry.id === fieldId);
  return field ? field.name : columnId;
}

const CONTACTS_EXPORT_PAGE_SIZE = 100;
export const CONTACTS_EXPORT_MAX_ROWS = 1000;

function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/**
 * Exports the current contacts view to a CSV download: fetches the whole
 * view (up to {@link CONTACTS_EXPORT_MAX_ROWS} rows), one row per contact,
 * with the given columns as headers. Returns how many rows were exported
 * and whether the row cap was hit.
 */
export async function exportContactsCsv({
  search,
  filters,
  sort,
  columns,
  customFields,
  filename = "contacts.csv",
}: {
  search?: string;
  filters: CrmSmartListFilter;
  sort?: CrmSmartListSort;
  columns: readonly string[];
  customFields: readonly CrmCustomField[];
  filename?: string;
}): Promise<{ rows: number; capped: boolean }> {
  const pages = Math.ceil(CONTACTS_EXPORT_MAX_ROWS / CONTACTS_EXPORT_PAGE_SIZE);
  const contacts: CrmContact[] = [];
  let total = Infinity;
  for (let page = 1; page <= pages; page += 1) {
    const list = await client.crm.listContacts({
      filters,
      ...(search !== undefined && search !== "" ? { search } : {}),
      ...(sort ? { sort } : {}),
      page,
      pageSize: CONTACTS_EXPORT_PAGE_SIZE,
    });
    total = list.total;
    contacts.push(...list.contacts);
    if (contacts.length >= total) break;
  }
  const rows = contacts.slice(0, CONTACTS_EXPORT_MAX_ROWS);
  const capped = rows.length < total;

  const lines = [
    columns.map((column) => contactColumnLabel(column, customFields)),
    ...rows.map((contact) =>
      columns.map((column) => csvField(contactCellText(contact, column))),
    ),
  ];
  const csv = `${lines.map((line) => line.join(",")).join("\r\n")}\r\n`;

  const url = URL.createObjectURL(
    new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
  return { rows: rows.length, capped };
}
