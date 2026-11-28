import type * as z from "zod";
import {
  CRM_CONTACT_TYPES,
  CRM_OPPORTUNITY_STATUSES,
  type CrmCompany,
  type CrmContact,
  type CrmContactType,
  type CrmCustomField,
  type CrmImportMode,
  type CrmImportObject,
  type CrmOpportunity,
  type CrmOpportunityStatus,
  type SaveCrmCompanyInput,
  type SaveCrmContactInput,
  type SaveFullCrmOpportunityInput,
  saveCrmCompanySchema,
  saveCrmContactSchema,
  saveFullCrmOpportunitySchema,
} from "@systemcraft/shared";
import { CRM_IMPORT_ROWS_MAX } from "./csv";

/**
 * The import's field catalog and per-row input builders. Pure logic shared by
 * the wizard (mapping UI, verify plan) and the runner (execution), so both
 * compute the same save inputs from the same mapping.
 */

/** How many failed rows the run row stores; the rest are counted only. */
export const CRM_IMPORT_ERRORS_STORED_MAX = 100;

/**
 * A valid stand-in company id for the verify plan's unknown company names;
 * the run creates the real company mid-run.
 */
const PLAN_COMPANY_PLACEHOLDER = "00000000-0000-4000-8000-000000000000";

/** One CSV column the wizard can map a field onto. */
export type ImportField = {
  /** Stable mapping id; custom fields use `custom:{fieldId}`. */
  id: string;
  label: string;
  kind: "text" | "number" | "date" | "select" | "email" | "phone" | "company";
  /** The choices of a select field. */
  options?: readonly string[];
  /** The schema requires the field on every saved row. */
  required?: boolean;
};

/** Where an imported contact's or opportunity's company comes from. */
export type ImportCompanySource =
  { kind: "column" } | { kind: "fixed"; companyId: string };

/** The wizard's full configuration for one import run. */
export type ImportConfig = {
  object: CrmImportObject;
  mode: CrmImportMode;
  mappings: Record<string, number>;
  /** Contacts and opportunities only; companies carry their own name. */
  companySource: ImportCompanySource | null;
  /** Opportunities only; every row lands in this stage. */
  defaultStageId: string | null;
};

/** One mapped custom field's incoming value; `null` clears the field. */
export type ImportCustomValue = { fieldId: string; value: string | null };

/** One built row for a save-input type. */
export type BuiltRowFor<TSave> =
  | {
      ok: true;
      save: TSave;
      /**
       * `null` = no custom columns mapped (leave values untouched);
       * otherwise the complete set the row carries (an empty list clears).
       */
      customValues: ImportCustomValue[] | null;
      /** The lowercased key the update modes match on (email/name/title). */
      key: string;
    }
  | { ok: false; message: string };

const CUSTOM_PREFIX = "custom:";

const CONTACT_FIELDS: readonly ImportField[] = [
  { id: "name", label: "Name", kind: "text", required: true },
  { id: "email", label: "Email", kind: "email" },
  { id: "phone", label: "Phone", kind: "phone" },
  { id: "jobTitle", label: "Job title", kind: "text" },
  { id: "type", label: "Type", kind: "select", options: CRM_CONTACT_TYPES },
  { id: "dateOfBirth", label: "Date of birth", kind: "date" },
  { id: "source", label: "Source", kind: "text" },
  { id: "timeZone", label: "Time zone", kind: "text" },
  { id: "company", label: "Company name", kind: "company" },
];

const COMPANY_FIELDS: readonly ImportField[] = [
  { id: "name", label: "Name", kind: "text", required: true },
  { id: "website", label: "Website", kind: "text" },
  { id: "domain", label: "Domain", kind: "text" },
  { id: "phone", label: "Phone", kind: "phone" },
  { id: "email", label: "Email", kind: "email" },
  { id: "street", label: "Street", kind: "text" },
  { id: "city", label: "City", kind: "text" },
  { id: "state", label: "State", kind: "text" },
  { id: "postalCode", label: "Postal code", kind: "text" },
  { id: "country", label: "Country", kind: "text" },
  { id: "notes", label: "Notes", kind: "text" },
];

const OPPORTUNITY_FIELDS: readonly ImportField[] = [
  { id: "title", label: "Title", kind: "text", required: true },
  { id: "amount", label: "Amount", kind: "number" },
  { id: "expectedCloseDate", label: "Expected close date", kind: "date" },
  {
    id: "status",
    label: "Status",
    kind: "select",
    options: CRM_OPPORTUNITY_STATUSES,
  },
  { id: "notes", label: "Notes", kind: "text" },
  { id: "company", label: "Company name", kind: "company" },
];

/** The workspace's mappable fields for an object, custom fields appended. */
export function importFields(
  object: CrmImportObject,
  customFields: readonly CrmCustomField[],
): ImportField[] {
  const base =
    object === "contact"
      ? CONTACT_FIELDS
      : object === "company"
        ? COMPANY_FIELDS
        : OPPORTUNITY_FIELDS;
  const custom =
    object === "contact"
      ? customFields
          .filter((field) => field.archivedAt === null)
          .map((field) => ({
            id: `${CUSTOM_PREFIX}${field.id}`,
            label: field.name,
            kind: field.type,
            ...(field.type === "select" && field.options
              ? { options: field.options }
              : {}),
          }))
      : [];
  return [...base, ...custom];
}

/** The field the update modes match rows on, per object. */
function importKeyField(object: CrmImportObject): ImportField {
  switch (object) {
    case "contact":
      return CONTACT_FIELDS[1]!; // email
    case "company":
      return COMPANY_FIELDS[0]!; // name
    case "opportunity":
      return OPPORTUNITY_FIELDS[0]!; // title
    default: {
      const unhandled: never = object;
      throw new Error(`Unhandled object: ${String(unhandled)}`);
    }
  }
}

function cell(
  row: readonly string[],
  mappings: Record<string, number>,
  id: string,
): string {
  const column = mappings[id];
  if (column === undefined) return "";
  return (row[column] ?? "").trim();
}

/** The first zod issue as one human sentence, with the field path. */
function firstIssueMessage(error: {
  issues: readonly { path: PropertyKey[]; message: string }[];
}): string {
  const issue = error.issues[0];
  if (!issue) return "This row is invalid.";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}

function fail<TSave>(message: string): BuiltRowFor<TSave> {
  return { ok: false, message };
}

/**
 * The save schemas' input sides: optional keys may be omitted for the fields
 * a row doesn't carry, and `safeParse` then produces the record-shaped output.
 */
type ContactSaveDraft = z.input<typeof saveCrmContactSchema>;
type CompanySaveDraft = z.input<typeof saveCrmCompanySchema>;
type OpportunitySaveDraft = z.input<typeof saveFullCrmOpportunitySchema>;

export function buildContactRow(
  row: readonly string[],
  config: Pick<ImportConfig, "mappings" | "mode">,
  companyId: string | null,
): BuiltRowFor<SaveCrmContactInput> {
  const name = cell(row, config.mappings, "name");
  const email = cell(row, config.mappings, "email");
  if (config.mode !== "create" && email === "") {
    return fail("No email to match on this row.");
  }
  // A contact may have no company; a null company id saves it without one.
  const save: ContactSaveDraft = { companyId, name };
  const jobTitle = cell(row, config.mappings, "jobTitle");
  if (jobTitle !== "") save.jobTitle = jobTitle;
  const type = cell(row, config.mappings, "type").toLowerCase();
  if (type !== "") {
    if (!CRM_CONTACT_TYPES.includes(type as CrmContactType)) {
      return fail(
        "The type must be lead, customer, prospect, partner or vendor.",
      );
    }
    save.type = type as CrmContactType;
  }
  const dateOfBirth = cell(row, config.mappings, "dateOfBirth");
  if (dateOfBirth !== "") save.dateOfBirth = dateOfBirth;
  const source = cell(row, config.mappings, "source");
  if (source !== "") save.source = source;
  const timeZone = cell(row, config.mappings, "timeZone");
  if (timeZone !== "") save.timeZone = timeZone;
  if (email !== "") save.emails = [{ value: email }];
  const phone = cell(row, config.mappings, "phone");
  if (phone !== "") save.phones = [{ value: phone }];

  const customValues = customValuesFor(row, config.mappings);
  const parsed = saveCrmContactSchema.safeParse(save);
  if (!parsed.success) return fail(firstIssueMessage(parsed.error));
  return {
    ok: true,
    save: parsed.data,
    customValues,
    key: email.toLowerCase(),
  };
}

export function buildCompanyRow(
  row: readonly string[],
  config: Pick<ImportConfig, "mappings">,
): BuiltRowFor<SaveCrmCompanyInput> {
  const name = cell(row, config.mappings, "name");
  const save: CompanySaveDraft = { name };
  for (const id of [
    "website",
    "domain",
    "phone",
    "email",
    "street",
    "city",
    "state",
    "postalCode",
    "country",
    "notes",
  ] as const) {
    const value = cell(row, config.mappings, id);
    if (value !== "") save[id] = value;
  }

  const parsed = saveCrmCompanySchema.safeParse(save);
  if (!parsed.success) return fail(firstIssueMessage(parsed.error));
  return {
    ok: true,
    save: parsed.data,
    customValues: null,
    key: name.toLowerCase(),
  };
}

export function buildOpportunityRow(
  row: readonly string[],
  config: Pick<ImportConfig, "mappings" | "mode">,
  companyId: string | null,
  stageId: string | null,
): BuiltRowFor<SaveFullCrmOpportunityInput> {
  const title = cell(row, config.mappings, "title");
  if (stageId === null) return fail("No default stage was picked.");
  if (companyId === null) return fail("No company name in this row.");
  const save: OpportunitySaveDraft = { title, companyId, stageId };
  const amountText = cell(row, config.mappings, "amount");
  if (amountText !== "") {
    const amount = Number(amountText);
    if (!Number.isFinite(amount)) return fail("The amount must be a number.");
    save.amount = amount;
  }
  const expectedCloseDate = cell(row, config.mappings, "expectedCloseDate");
  if (expectedCloseDate !== "") save.expectedCloseDate = expectedCloseDate;
  const status = cell(row, config.mappings, "status").toLowerCase();
  if (status !== "") {
    if (!CRM_OPPORTUNITY_STATUSES.includes(status as CrmOpportunityStatus)) {
      return fail("The status must be open, won, lost or abandon.");
    }
    save.status = status as CrmOpportunityStatus;
  }
  const notes = cell(row, config.mappings, "notes");
  if (notes !== "") save.notes = notes;

  const parsed = saveFullCrmOpportunitySchema.safeParse(save);
  if (!parsed.success) return fail(firstIssueMessage(parsed.error));
  return {
    ok: true,
    save: parsed.data,
    customValues: null,
    key: title.toLowerCase(),
  };
}

/** The mapped custom columns' values; `null` when no custom column is mapped. */
function customValuesFor(
  row: readonly string[],
  mappings: Record<string, number>,
): ImportCustomValue[] | null {
  const ids = Object.keys(mappings).filter((id) =>
    id.startsWith(CUSTOM_PREFIX),
  );
  if (ids.length === 0) return null;
  return ids.map((id) => {
    const value = cell(row, mappings, id);
    return {
      fieldId: id.slice(CUSTOM_PREFIX.length),
      value: value === "" ? null : value,
    };
  });
}

/** Lowercased key → record id, built once from the workspace's records. */
export function existingKeyIndex(
  object: CrmImportObject,
  records: readonly (CrmContact | CrmCompany | CrmOpportunity)[],
): Map<string, string> {
  const index = new Map<string, string>();
  for (const record of records) {
    const key =
      object === "contact"
        ? (record as CrmContact).emails[0]?.value.toLowerCase()
        : object === "company"
          ? (record as CrmCompany).name.toLowerCase()
          : (record as CrmOpportunity).title.toLowerCase();
    if (key && !index.has(key)) index.set(key, record.id);
  }
  return index;
}

/** Lowercased company name → id, for the find-or-create company resolution. */
export function companyNameIndex(
  companies: readonly CrmCompany[],
): Map<string, string> {
  const index = new Map<string, string>();
  for (const company of companies) {
    const key = company.name.toLowerCase();
    if (key && !index.has(key)) index.set(key, company.id);
  }
  return index;
}

/** The company cell for an object that carries a company policy. */
export function rowCompanyName(
  row: readonly string[],
  mappings: Record<string, number>,
): string {
  return cell(row, mappings, "company");
}

/**
 * Counts the run's outcome without touching the API, so the verify step can
 * preview it. Uses the same builders as the runner, so the numbers match.
 */
export type ImportPlan = {
  totalRows: number;
  toCreate: number;
  toUpdate: number;
  toSkip: number;
  toFail: number;
  /** Capped like the run's stored errors. */
  errors: { row: number; message: string }[];
};

export function planImport(
  config: ImportConfig,
  rows: readonly string[][],
  existing: {
    keys: Map<string, string>;
    /** Lowercased company name → id, for company-column mode. */
    companyIds: Map<string, string>;
  },
): ImportPlan {
  const plan: ImportPlan = {
    totalRows: rows.length,
    toCreate: 0,
    toUpdate: 0,
    toSkip: 0,
    toFail: 0,
    errors: [],
  };

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const companyId = planCompanyId(config, row, existing.companyIds);
    const built =
      config.object === "contact"
        ? buildContactRow(row, config, companyId)
        : config.object === "company"
          ? buildCompanyRow(row, config)
          : buildOpportunityRow(row, config, companyId, config.defaultStageId);
    if (!built.ok) {
      plan.toFail++;
      if (plan.errors.length < CRM_IMPORT_ERRORS_STORED_MAX) {
        plan.errors.push({ row: rowNumber, message: built.message });
      }
      return;
    }
    const existingId =
      config.mode === "create" ? undefined : existing.keys.get(built.key);
    if (config.mode === "update" && existingId === undefined) {
      plan.toSkip++;
    } else if (existingId !== undefined) {
      plan.toUpdate++;
    } else {
      plan.toCreate++;
    }
  });

  return plan;
}

/**
 * The company id a row runs under: the fixed default, a known company's id,
 * or a placeholder for names the run will create; `null` fails the row.
 */
function planCompanyId(
  config: ImportConfig,
  row: readonly string[],
  companyIds: Map<string, string>,
): string | null {
  if (config.object === "company") return PLAN_COMPANY_PLACEHOLDER;
  if (!config.companySource) return null;
  if (config.companySource.kind === "fixed")
    return config.companySource.companyId;
  const name = rowCompanyName(row, config.mappings);
  if (name === "") return null;
  return companyIds.get(name.toLowerCase()) ?? PLAN_COMPANY_PLACEHOLDER;
}

/** Whether the mapping is complete enough to run, with any warnings. */
export function mappingValidation(
  config: ImportConfig,
  rows: readonly string[][],
  companies: readonly CrmCompany[],
): { blocking: string[]; warnings: string[] } {
  const blocking: string[] = [];
  const warnings: string[] = [];

  if (rows.length === 0) blocking.push("The file has no data rows.");
  if (rows.length > CRM_IMPORT_ROWS_MAX) {
    blocking.push(
      `The file has ${rows.length} rows; import up to ${CRM_IMPORT_ROWS_MAX} rows per run.`,
    );
  }

  const fields = importFields(config.object, []);
  for (const field of fields.filter((entry) => entry.required)) {
    if (config.mappings[field.id] === undefined) {
      blocking.push(`Map a column to ${field.label.toLowerCase()}.`);
    }
  }

  const source = config.companySource;
  if (config.object === "opportunity") {
    if (!source) {
      blocking.push("Pick where each row's company comes from.");
    } else if (source.kind === "fixed") {
      if (source.companyId === "") {
        blocking.push("Pick a default company.");
      } else if (
        !companies.some((company) => company.id === source.companyId)
      ) {
        blocking.push("The default company no longer exists.");
      }
    }
  } else if (config.object === "contact" && source?.kind === "fixed") {
    if (source.companyId === "") {
      blocking.push("Pick a default company.");
    } else if (!companies.some((company) => company.id === source.companyId)) {
      blocking.push("The default company no longer exists.");
    }
  }

  if (config.object === "opportunity" && !config.defaultStageId) {
    blocking.push("Pick the default stage for imported opportunities.");
  }

  if (config.mode !== "create") {
    const keyField = importKeyField(config.object);
    if (config.mappings[keyField.id] === undefined) {
      blocking.push(
        `Update modes match rows by ${keyField.label.toLowerCase()}, so map a ${keyField.label.toLowerCase()} column.`,
      );
    }
  }

  // A column mapped to several fields; the save uses both mappings as given.
  const byColumn = new Map<number, string[]>();
  for (const [fieldId, column] of Object.entries(config.mappings)) {
    const fields = byColumn.get(column) ?? [];
    fields.push(fieldId);
    byColumn.set(column, fields);
  }
  for (const [column, fieldIds] of byColumn) {
    if (fieldIds.length > 1) {
      const labels = fieldIds.map(
        (id) =>
          fields.find((field) => field.id === id)?.label.toLowerCase() ?? id,
      );
      warnings.push(
        `Column ${column + 1} is mapped to ${labels.join(" and ")}.`,
      );
    }
  }

  return { blocking, warnings };
}
