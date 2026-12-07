import { client } from "@/lib/orpc/client";
import {
  type CrmCompany,
  type CrmContact,
  type CrmImportObject,
  type CrmImportRun,
  type CrmOpportunity,
} from "@systemcraft/shared";
import {
  buildCompanyRow,
  buildContactRow,
  buildOpportunityRow,
  CRM_IMPORT_ERRORS_STORED_MAX,
  companyNameIndex,
  existingKeyIndex,
  rowCompanyName,
  type ImportConfig,
} from "@/features/crm/import/lib/fields";

/**
 * The import runner: one CSV's rows become CRM records through the normal
 * oRPC save procedures, and the run row tracks the counts.
 *
 * v1 runs in the browser (single owner, at most 1000 rows), calling the
 * workspace's save procedures per row; a server-side Neon Function runner is
 * future work. If the browser tab closes mid-run, the run row stays
 * `running` — v1 accepts this; it never self-heals.
 */

const ROW_FAILED = "The row failed. Try again.";

/** The pagination page size when loading match candidates (the cap is 100). */
const MATCH_PAGE_SIZE = 100;
/** Update modes match against at most this many existing records. */
const MATCH_RECORDS_MAX = 500;

/** The workspace records one run matches rows against. */
export type ImportExisting = {
  contacts: CrmContact[];
  companies: CrmCompany[];
  opportunities: CrmOpportunity[];
};

/**
 * Loads the records a run matches rows against: the object's own records for
 * the key index, and the companies for the company-name resolution. Contacts
 * and companies load paginated, up to 500 rows.
 */
export async function loadImportExisting(
  object: CrmImportObject,
): Promise<ImportExisting> {
  const existing: ImportExisting = {
    contacts: [],
    companies: [],
    opportunities: [],
  };
  const [ownRecords, otherCompanies] = await Promise.all([
    loadOwnRecords(object),
    object === "company"
      ? Promise.resolve([] as CrmCompany[])
      : loadPagedCompanies(),
  ]);
  switch (object) {
    case "contact":
      existing.contacts = ownRecords as CrmContact[];
      existing.companies = otherCompanies;
      break;
    case "company":
      existing.companies = ownRecords as CrmCompany[];
      break;
    case "opportunity":
      existing.opportunities = ownRecords as CrmOpportunity[];
      existing.companies = otherCompanies;
      break;
    default: {
      const unhandled: never = object;
      throw new Error(`Unhandled object: ${String(unhandled)}`);
    }
  }
  return existing;
}

async function loadOwnRecords(
  object: CrmImportObject,
): Promise<(CrmContact | CrmCompany | CrmOpportunity)[]> {
  switch (object) {
    case "contact":
      return loadPagedContacts();
    case "company":
      return loadPagedCompanies();
    case "opportunity": {
      const { opportunities } = await client.crm.listOpportunities();
      return opportunities;
    }
    default: {
      const unhandled: never = object;
      throw new Error(`Unhandled object: ${String(unhandled)}`);
    }
  }
}

async function loadPagedContacts(): Promise<CrmContact[]> {
  const contacts: CrmContact[] = [];
  for (let page = 1; contacts.length < MATCH_RECORDS_MAX; page++) {
    const result = await client.crm.listContacts({
      filters: { groups: [] },
      page,
      pageSize: MATCH_PAGE_SIZE,
    });
    contacts.push(...result.contacts);
    if (result.contacts.length < MATCH_PAGE_SIZE) break;
  }
  return contacts.slice(0, MATCH_RECORDS_MAX);
}

async function loadPagedCompanies(): Promise<CrmCompany[]> {
  const companies: CrmCompany[] = [];
  for (let page = 1; companies.length < MATCH_RECORDS_MAX; page++) {
    const result = await client.crm.listCompanies({
      filters: { groups: [] },
      page,
      pageSize: MATCH_PAGE_SIZE,
    });
    companies.push(...result.companies);
    if (result.companies.length < MATCH_PAGE_SIZE) break;
  }
  return companies.slice(0, MATCH_RECORDS_MAX);
}

/**
 * Runs one import: starts the run row, processes every row through the save
 * procedures, then reports the counts. Per-row failures never abort the run;
 * only a failed start or completion report does.
 */
export async function runImport(
  config: ImportRunConfig,
  rows: readonly string[][],
  existing: ImportExisting,
  options: { onProgress?: (done: number, total: number) => void } = {},
): Promise<CrmImportRun> {
  if (config.object === "opportunity" && !config.companySource) {
    throw new Error("Pick where each row's company comes from before running.");
  }
  if (config.object === "opportunity" && !config.defaultStageId) {
    throw new Error("Pick the default stage for imported opportunities.");
  }
  const run = await client.crm.startImportRun({
    object: config.object,
    mode: config.mode,
    fileName: config.fileName,
  });

  const counts = {
    totalRows: rows.length,
    createdCount: 0,
    updatedCount: 0,
    skippedCount: 0,
    failedCount: 0,
  };
  const errors: { row: number; message: string }[] = [];
  const keys = existingKeyIndex(
    config.object,
    recordsForMatching(config.object, existing),
  );
  const companyIds = companyNameIndex(existing.companies);

  try {
    for (let index = 0; index < rows.length; index++) {
      const rowNumber = index + 2;
      try {
        const result = await processRow(config, rows[index]!, {
          keys,
          companyIds,
        });
        if (result.outcome === "created") counts.createdCount++;
        if (result.outcome === "updated") counts.updatedCount++;
        if (result.outcome === "skipped") counts.skippedCount++;
        if (result.warning && errors.length < CRM_IMPORT_ERRORS_STORED_MAX) {
          errors.push({ row: rowNumber, message: result.warning });
        }
      } catch (error) {
        counts.failedCount++;
        if (errors.length < CRM_IMPORT_ERRORS_STORED_MAX) {
          const message =
            error instanceof Error && error.message
              ? error.message
              : ROW_FAILED;
          errors.push({ row: rowNumber, message });
        }
      }
      options.onProgress?.(index + 1, rows.length);
    }
  } finally {
    // The run row must never stay unreported: the counts land even when the
    // loop threw unexpectedly.
    return await client.crm.completeImportRun({
      id: run.id,
      ...counts,
      errors,
    });
  }
}

/** The wizard's run configuration, with the file's name for the run row. */
export type ImportRunConfig = ImportConfig & { fileName: string };

/** The object's own records — the ones a run matches rows against. */
export function recordsForMatching(
  object: CrmImportObject,
  existing: ImportExisting,
): readonly (CrmContact | CrmCompany | CrmOpportunity)[] {
  switch (object) {
    case "contact":
      return existing.contacts;
    case "company":
      return existing.companies;
    case "opportunity":
      return existing.opportunities;
    default: {
      const unhandled: never = object;
      throw new Error(`Unhandled object: ${String(unhandled)}`);
    }
  }
}

type RowOutcome = "created" | "updated" | "skipped";

type RowContext = {
  /** Lowercased key → record id; grows as the run creates records. */
  keys: Map<string, string>;
  /** Lowercased company name → id; grows as the run creates companies. */
  companyIds: Map<string, string>;
};

/** One row: resolve its company, build the save input, create or update. */
async function processRow(
  config: ImportRunConfig,
  row: readonly string[],
  context: RowContext,
): Promise<{ outcome: RowOutcome; warning?: string }> {
  const companyId =
    config.object === "company"
      ? null
      : await resolveCompanyId(config, row, context);
  switch (config.object) {
    case "contact": {
      const built = buildContactRow(row, config, companyId);
      if (!built.ok) throw new Error(built.message);
      const existingId =
        config.mode === "create" ? undefined : context.keys.get(built.key);
      if (config.mode === "update" && existingId === undefined)
        return { outcome: "skipped" };
      const saved =
        existingId === undefined
          ? await client.crm.createContact(built.save)
          : await client.crm.updateContact({ id: existingId, ...built.save });
      return finishRow(saved.id, built, context, existingId === undefined);
    }
    case "company": {
      const built = buildCompanyRow(row, config);
      if (!built.ok) throw new Error(built.message);
      const existingId =
        config.mode === "create" ? undefined : context.keys.get(built.key);
      if (config.mode === "update" && existingId === undefined)
        return { outcome: "skipped" };
      const saved =
        existingId === undefined
          ? await client.crm.createCompany(built.save)
          : await client.crm.updateCompany({ id: existingId, ...built.save });
      return finishRow(saved.id, built, context, existingId === undefined);
    }
    case "opportunity": {
      const built = buildOpportunityRow(
        row,
        config,
        companyId,
        config.defaultStageId,
      );
      if (!built.ok) throw new Error(built.message);
      const existingId =
        config.mode === "create" ? undefined : context.keys.get(built.key);
      if (config.mode === "update" && existingId === undefined)
        return { outcome: "skipped" };
      const saved =
        existingId === undefined
          ? await client.crm.createOpportunity(built.save)
          : await client.crm.updateOpportunity({
              id: existingId,
              ...built.save,
            });
      return finishRow(saved.id, built, context, existingId === undefined);
    }
    default: {
      const unhandled: never = config.object;
      throw new Error(`Unhandled object: ${String(unhandled)}`);
    }
  }
}

/**
 * Sets a saved row's mapped custom values, registers new records in the key
 * index so later rows match them, and returns the row's outcome.
 */
async function finishRow(
  savedId: string,
  built: {
    customValues: { fieldId: string; value: string | null }[] | null;
    key: string;
  },
  context: RowContext,
  created: boolean,
): Promise<{ outcome: RowOutcome; warning?: string }> {
  let warning: string | undefined;
  if (built.customValues !== null) {
    try {
      await client.crm.setContactCustomValues({
        id: savedId,
        values: built.customValues,
      });
    } catch (error) {
      // The record is already saved. Don't count the row as failed twice;
      // report the partial save so the owner can fix the custom values.
      warning = `Saved, but custom values failed: ${
        error instanceof Error ? error.message : String(error)
      }`;
    }
  }
  if (created) context.keys.set(built.key, savedId);
  return { outcome: created ? "created" : "updated", warning };
}

/**
 * The row's company id: the fixed default, or find-or-create by name in
 * company-column mode. A contact with no source or an empty company name gets
 * no company; an opportunity still needs one.
 */
async function resolveCompanyId(
  config: ImportRunConfig,
  row: readonly string[],
  context: RowContext,
): Promise<string | null> {
  if (!config.companySource) {
    if (config.object === "contact") return null;
    throw new Error("No company source was configured.");
  }
  if (config.companySource.kind === "fixed")
    return config.companySource.companyId;
  const name = rowCompanyName(row, config.mappings);
  if (name === "") {
    if (config.object === "contact") return null;
    throw new Error("No company name in this row.");
  }
  const key = name.toLowerCase();
  const known = context.companyIds.get(key);
  if (known) return known;
  const created = await client.crm.createCompany({ name });
  context.companyIds.set(key, created.id);
  return created.id;
}
