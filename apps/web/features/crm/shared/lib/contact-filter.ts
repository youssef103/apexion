import type {
  CrmCompany,
  CrmContact,
  CrmCustomField,
  CrmListQuery,
  CrmSmartListCondition,
  CrmSmartListFilter,
  CrmSmartListSort,
} from "@systemcraft/shared";

// ---------------------------------------------------------------------------
// Field metadata

/** How a field's values compare: text equality, numbers, or date prefixes. */
export type CrmFieldKind = "text" | "number" | "date" | "select" | "tag";

/** One filterable/sortable column a table exposes to the UI. */
export type CrmFieldDescriptor = {
  id: string;
  label: string;
  kind: CrmFieldKind;
  group: string;
};

const CONTACT_CORE_FIELDS: readonly CrmFieldDescriptor[] = [
  { id: "name", label: "Name", kind: "text", group: "Contact" },
  { id: "email", label: "Email", kind: "text", group: "Contact" },
  { id: "phone", label: "Phone", kind: "text", group: "Contact" },
  { id: "companyName", label: "Company", kind: "text", group: "Contact" },
  { id: "type", label: "Type", kind: "select", group: "Details" },
  { id: "timeZone", label: "Time zone", kind: "text", group: "Details" },
  { id: "source", label: "Source", kind: "text", group: "Details" },
  { id: "dateOfBirth", label: "Date of birth", kind: "date", group: "Details" },
  { id: "tags", label: "Tags", kind: "tag", group: "Tags" },
  { id: "createdAt", label: "Created", kind: "date", group: "System" },
];

/** The contacts table's fields: the core columns plus the custom fields. */
export function crmContactFieldDescriptors(
  customFields: readonly CrmCustomField[],
): CrmFieldDescriptor[] {
  return [
    ...CONTACT_CORE_FIELDS,
    ...customFields.map((field) => ({
      id: `custom:${field.id}`,
      label: field.name,
      kind: field.type,
      group: "Custom",
    })),
  ];
}

const COMPANY_CORE_FIELDS: readonly CrmFieldDescriptor[] = [
  { id: "name", label: "Name", kind: "text", group: "Company" },
  { id: "domain", label: "Domain", kind: "text", group: "Details" },
  { id: "phone", label: "Phone", kind: "text", group: "Details" },
  { id: "email", label: "Email", kind: "text", group: "Details" },
  { id: "street", label: "Street", kind: "text", group: "Address" },
  { id: "city", label: "City", kind: "text", group: "Address" },
  { id: "state", label: "State", kind: "text", group: "Address" },
  { id: "country", label: "Country", kind: "text", group: "Address" },
  { id: "postalCode", label: "Postal code", kind: "text", group: "Address" },
  { id: "createdAt", label: "Created", kind: "date", group: "System" },
];

/** The companies table's fields; they have no custom fields. */
export function crmCompanyFieldDescriptors(): CrmFieldDescriptor[] {
  return [...COMPANY_CORE_FIELDS];
}

// ---------------------------------------------------------------------------
// The generic engine

/**
 * One table's field-value surface: the values a record carries for a field
 * (empty when it has none) and the field's comparison kind — `undefined` for
 * an unknown field id, which never matches anything.
 */
export type CrmFieldResolver<T> = {
  values(record: T, fieldId: string): readonly string[];
  kind(fieldId: string): CrmFieldKind | undefined;
};

/** One field value against one filter target, type-aware. */
function valueMatches(
  values: readonly string[],
  target: string,
  kind: CrmFieldKind,
): boolean {
  if (target === "") return false;
  if (kind === "date") {
    // Dates and instants are ISO strings, so a prefix is a calendar match.
    return values.some((value) => value.startsWith(target));
  }
  if (kind === "number") {
    const targetNumber = Number(target);
    if (Number.isFinite(targetNumber)) {
      return values.some((value) => {
        const number = Number(value);
        return Number.isFinite(number) && number === targetNumber;
      });
    }
  }
  const normalized = target.trim().toLowerCase();
  return values.some((value) => value.trim().toLowerCase() === normalized);
}

function conditionMatches<T>(
  record: T,
  condition: CrmSmartListCondition,
  resolver: CrmFieldResolver<T>,
): boolean {
  const kind = resolver.kind(condition.field);
  // Unknown field ids match nothing instead of throwing.
  if (kind === undefined) return false;
  const values = resolver.values(record, condition.field);
  switch (condition.operator) {
    case "is":
    case "is_any_of":
      return condition.values.some((target) =>
        valueMatches(values, target, kind),
      );
    case "is_not":
      return !condition.values.some((target) =>
        valueMatches(values, target, kind),
      );
    case "is_empty":
      return values.length === 0;
    case "is_not_empty":
      return values.length > 0;
    default: {
      const exhaustive: never = condition.operator;
      throw new Error(`Unknown filter operator: ${String(exhaustive)}`);
    }
  }
}

/**
 * The filter AST: top-level groups are AND-ed, conditions within a group are
 * OR-ed, and an empty group is a vacuous match-all.
 */
export function crmFilter<T>(
  records: readonly T[],
  filters: CrmSmartListFilter,
  resolver: CrmFieldResolver<T>,
): T[] {
  return records.filter((record) =>
    filters.groups.every((group) =>
      group.conditions.length === 0
        ? true
        : group.conditions.some((condition) =>
            conditionMatches(record, condition, resolver),
          ),
    ),
  );
}

/** Case-insensitive substring search over one record's search values. */
export function crmSearch<T>(
  records: readonly T[],
  search: string | undefined | null,
  haystack: (record: T) => readonly string[],
): T[] {
  const needle = search?.trim().toLowerCase() ?? "";
  if (needle === "") return [...records];
  return records.filter((record) =>
    haystack(record).some((value) => value.toLowerCase().includes(needle)),
  );
}

function compareValues(a: string, b: string, kind: CrmFieldKind): number {
  if (kind === "number") {
    const aNumber = Number(a);
    const bNumber = Number(b);
    if (Number.isFinite(aNumber) && Number.isFinite(bNumber)) {
      return aNumber - bNumber;
    }
  }
  if (kind === "date") {
    // ISO strings compare correctly as plain text.
    return a < b ? -1 : a > b ? 1 : 0;
  }
  return a.localeCompare(b);
}

/**
 * Sorts by one field, type-aware, with the direction applied. Records with no
 * value for the field always sort last, whatever the direction; a null sort
 * keeps the records' natural order, as does an unknown field id.
 */
export function crmSort<T>(
  records: readonly T[],
  sort: CrmSmartListSort | null | undefined,
  resolver: CrmFieldResolver<T>,
): T[] {
  if (!sort) return [...records];
  const kind = resolver.kind(sort.field);
  if (kind === undefined) return [...records];
  return [...records].sort((a, b) => {
    const aValue = resolver.values(a, sort.field)[0];
    const bValue = resolver.values(b, sort.field)[0];
    if (aValue === undefined && bValue === undefined) return 0;
    if (aValue === undefined) return 1;
    if (bValue === undefined) return -1;
    const compared = compareValues(aValue, bValue, kind);
    return sort.direction === "desc" ? -compared : compared;
  });
}

/** One page of an already filtered and sorted list. */
export function paginate<T>(
  records: readonly T[],
  page: number,
  pageSize: number,
): { rows: T[]; total: number; pageCount: number } {
  const total = records.length;
  return {
    rows: records.slice((page - 1) * pageSize, page * pageSize),
    total,
    pageCount: Math.ceil(total / pageSize),
  };
}

// ---------------------------------------------------------------------------
// Contacts

const CONTACT_FIELD_KINDS = new Map(
  CONTACT_CORE_FIELDS.map((field) => [field.id, field.kind]),
);

const CUSTOM_FIELD_PREFIX = "custom:";

function contactResolver(
  customFields: readonly CrmCustomField[],
): CrmFieldResolver<CrmContact> {
  const customKinds = new Map(
    customFields.map((field) => [
      `${CUSTOM_FIELD_PREFIX}${field.id}`,
      field.type,
    ]),
  );
  return {
    kind(fieldId) {
      if (fieldId.startsWith(CUSTOM_FIELD_PREFIX)) {
        return customKinds.get(fieldId);
      }
      return CONTACT_FIELD_KINDS.get(fieldId);
    },
    values(record, fieldId) {
      switch (fieldId) {
        case "name":
          return [record.name];
        case "email":
          return record.emails.map((entry) => entry.value);
        case "phone":
          return record.phones.map((entry) => entry.value);
        case "companyName":
          return record.companyName ? [record.companyName] : [];
        case "type":
          return record.type ? [record.type] : [];
        case "timeZone":
          return record.timeZone ? [record.timeZone] : [];
        case "source":
          return record.source ? [record.source] : [];
        case "dateOfBirth":
          return record.dateOfBirth ? [record.dateOfBirth] : [];
        case "createdAt":
          return [record.createdAt];
        case "tags":
          return record.tags.map((tag) => tag.name);
        default:
          if (fieldId.startsWith(CUSTOM_FIELD_PREFIX)) {
            const customFieldId = fieldId.slice(CUSTOM_FIELD_PREFIX.length);
            return record.customValues.flatMap((entry) =>
              entry.fieldId === customFieldId && entry.value !== null
                ? [entry.value]
                : [],
            );
          }
          return [];
      }
    },
  };
}

const contactSearchHaystack = (record: CrmContact): readonly string[] => [
  record.name,
  record.companyName ?? "",
  ...record.emails.map((entry) => entry.value),
  ...record.phones.map((entry) => entry.value),
];

/** Search, then the filter AST, over the workspace's contacts. */
export function filterContacts(
  records: readonly CrmContact[],
  query: CrmListQuery,
  customFields: readonly CrmCustomField[] = [],
): CrmContact[] {
  const resolver = contactResolver(customFields);
  const searched = crmSearch(records, query.search, contactSearchHaystack);
  return crmFilter(searched, query.filters, resolver);
}

/** Type-aware sort of the workspace's contacts. */
export function sortContacts(
  records: readonly CrmContact[],
  sort: CrmSmartListSort | null | undefined,
  customFields: readonly CrmCustomField[] = [],
): CrmContact[] {
  return crmSort(records, sort, contactResolver(customFields));
}

// ---------------------------------------------------------------------------
// Companies

const COMPANY_FIELD_KINDS = new Map(
  COMPANY_CORE_FIELDS.map((field) => [field.id, field.kind]),
);

function companyResolver(): CrmFieldResolver<CrmCompany> {
  return {
    kind(fieldId) {
      return COMPANY_FIELD_KINDS.get(fieldId);
    },
    values(record, fieldId) {
      switch (fieldId) {
        case "name":
          return [record.name];
        case "domain":
          return record.domain ? [record.domain] : [];
        case "phone":
          return record.phone ? [record.phone] : [];
        case "email":
          return record.email ? [record.email] : [];
        case "street":
          return record.street ? [record.street] : [];
        case "city":
          return record.city ? [record.city] : [];
        case "state":
          return record.state ? [record.state] : [];
        case "country":
          return record.country ? [record.country] : [];
        case "postalCode":
          return record.postalCode ? [record.postalCode] : [];
        case "createdAt":
          return [record.createdAt];
        default:
          return [];
      }
    },
  };
}

const companySearchHaystack = (record: CrmCompany): readonly string[] => [
  record.name,
  ...COMPANY_CORE_FIELDS.filter((field) => field.id !== "name").flatMap(
    (field) => {
      const value = record[field.id as keyof CrmCompany];
      return typeof value === "string" && value !== "" ? [value] : [];
    },
  ),
];

/** Search, then the filter AST, over the workspace's companies. */
export function filterCompanies(
  records: readonly CrmCompany[],
  query: CrmListQuery,
): CrmCompany[] {
  const resolver = companyResolver();
  const searched = crmSearch(records, query.search, companySearchHaystack);
  return crmFilter(searched, query.filters, resolver);
}

/** Type-aware sort of the workspace's companies. */
export function sortCompanies(
  records: readonly CrmCompany[],
  sort: CrmSmartListSort | null | undefined,
): CrmCompany[] {
  return crmSort(records, sort, companyResolver());
}
