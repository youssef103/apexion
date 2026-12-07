import {
  CRM_OPPORTUNITY_STATUSES,
  crmOpportunitySchema,
  type CrmOpportunity,
  type CrmOpportunityStatus,
  type CrmPipeline,
  type CrmSmartListFilter,
} from "@systemcraft/shared";
import type {
  TableFilterDescriptor,
  TableFilters,
} from "@/components/ui/table-kit";

export type OpportunityColumnMeta = {
  id: string;
  label: string;
  kind: "text" | "number" | "date" | "select" | "tags";
  group: string;
};

/** Columns shared by the table, the CSV export, and saved views. */
export const OPPORTUNITY_CORE_COLUMNS: readonly OpportunityColumnMeta[] = [
  { id: "title", label: "Opportunity", kind: "text", group: "Opportunity" },
  { id: "companyName", label: "Company", kind: "text", group: "Opportunity" },
  {
    id: "primaryContactName",
    label: "Primary contact",
    kind: "text",
    group: "Opportunity",
  },
  { id: "stageName", label: "Stage", kind: "select", group: "Pipeline" },
  { id: "status", label: "Status", kind: "select", group: "Pipeline" },
  { id: "amount", label: "Amount", kind: "number", group: "Details" },
  { id: "probability", label: "Probability", kind: "number", group: "Details" },
  {
    id: "expectedCloseDate",
    label: "Expected close date",
    kind: "date",
    group: "Details",
  },
  { id: "primaryEmail", label: "Email", kind: "text", group: "Details" },
  { id: "primaryPhone", label: "Phone", kind: "text", group: "Details" },
  {
    id: "businessName",
    label: "Business name",
    kind: "text",
    group: "Details",
  },
  { id: "source", label: "Source", kind: "text", group: "Details" },
  { id: "lostReason", label: "Lost reason", kind: "text", group: "Details" },
  { id: "notes", label: "Notes", kind: "text", group: "Details" },
  { id: "tags", label: "Tags", kind: "tags", group: "Tags" },
  { id: "createdAt", label: "Created", kind: "date", group: "Activity" },
  { id: "updatedAt", label: "Updated", kind: "date", group: "Activity" },
];

/**
 * The first-run list view. "Updated" is one click away in Manage fields: with
 * both activity dates shown, the standard laptop width clips the last column.
 */
export const OPPORTUNITY_DEFAULT_COLUMN_IDS = [
  "title",
  "primaryContactName",
  "companyName",
  "stageName",
  "amount",
  "status",
  "tags",
  "createdAt",
] as const;

export const CUSTOM_COLUMN_PREFIX = "custom:";

export type Translate = (key: string) => string;

/** Catalog keys for the core column labels, resolved at render time. */
const OPPORTUNITY_COLUMN_LABEL_KEYS: Record<string, string> = {
  title: "opportunity",
  companyName: "company",
  primaryContactName: "primaryContact",
  stageName: "stage",
  status: "status",
  amount: "amount",
  probability: "probability",
  expectedCloseDate: "expectedCloseDate",
  primaryEmail: "email",
  primaryPhone: "phone",
  businessName: "businessName",
  source: "source",
  lostReason: "lostReason",
  notes: "notes",
  tags: "tags",
  createdAt: "created",
  updatedAt: "updated",
};

/** Catalog keys for the shared group labels. */
const OPPORTUNITY_GROUP_KEYS: Record<string, string> = {
  Opportunity: "opportunity",
  Pipeline: "pipeline",
  Details: "details",
  Tags: "tags",
  Activity: "activity",
  "Custom fields": "customFields",
};

const OPPORTUNITY_STATUS_KEYS: Record<CrmOpportunityStatus, string> = {
  open: "open",
  won: "won",
  lost: "lost",
  abandon: "abandon",
};

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** A status's catalog label; without a translator it falls back to capitalized. */
export function opportunityStatusLabel(
  status: CrmOpportunityStatus,
  translate?: Translate,
): string {
  return translate
    ? translate(OPPORTUNITY_STATUS_KEYS[status])
    : capitalize(status);
}

/**
 * A column's catalog label. Custom fields keep their owner-authored name, the
 * same rule the contacts table and exports use.
 */
export function opportunityColumnLabel(
  columnId: string,
  customFields: readonly { id: string; name: string }[],
  translate?: Translate,
): string {
  if (!columnId.startsWith(CUSTOM_COLUMN_PREFIX)) {
    const meta = OPPORTUNITY_CORE_COLUMNS.find(
      (column) => column.id === columnId,
    );
    if (!meta) return columnId;
    const key = OPPORTUNITY_COLUMN_LABEL_KEYS[meta.id];
    return key && translate ? translate(key) : meta.label;
  }
  const fieldId = columnId.slice(CUSTOM_COLUMN_PREFIX.length);
  return customFields.find((field) => field.id === fieldId)?.name ?? columnId;
}

/** A shared group's catalog label, e.g. "Pipeline" or "Custom fields". */
export function opportunityGroupLabel(
  group: string,
  translate?: Translate,
): string {
  const key = OPPORTUNITY_GROUP_KEYS[group];
  return key && translate ? translate(key) : group;
}

export function customColumnId(fieldId: string): string {
  return `${CUSTOM_COLUMN_PREFIX}${fieldId}`;
}

/** Fields the list handler can actually filter and sort on. */
const FILTERABLE_FIELD_IDS = new Set([
  "title",
  "companyName",
  "primaryContactName",
  "primaryEmail",
  "primaryPhone",
  "businessName",
  "stageName",
  "status",
  "source",
  "lostReason",
  "probability",
  "amount",
  "expectedCloseDate",
  "tags",
  "createdAt",
]);

/** The sort/filter editors' field list, with stages and tags resolved. */
export function opportunityFieldDescriptors({
  pipelines,
  tags,
  customFields,
  translate,
}: {
  pipelines: readonly CrmPipeline[];
  tags: readonly { id: string; name: string }[];
  customFields: readonly { id: string; name: string }[];
  translate?: Translate;
}): TableFilterDescriptor[] {
  const stages = new Map<string, string>();
  for (const pipeline of pipelines) {
    for (const stage of pipeline.stages) {
      stages.set(stage.id, stage.name);
    }
  }
  return [
    ...OPPORTUNITY_CORE_COLUMNS.filter((column) =>
      FILTERABLE_FIELD_IDS.has(column.id),
    ).map((column) => ({
      field: column.id,
      label: opportunityColumnLabel(column.id, customFields, translate),
      kind: column.kind,
      group: opportunityGroupLabel(column.group, translate),
      options:
        column.id === "status"
          ? CRM_OPPORTUNITY_STATUSES.map((status) => ({
              value: status,
              label: opportunityStatusLabel(status, translate),
            }))
          : column.id === "stageName"
            ? [...stages.values()].map((name) => ({ value: name, label: name }))
            : column.id === "tags"
              ? tags.map((tag) => ({ value: tag.name, label: tag.name }))
              : undefined,
    })),
    ...customFields.map((field) => ({
      field: customColumnId(field.id),
      label: field.name,
      kind: "text" as const,
      group: opportunityGroupLabel("Custom fields", translate),
    })),
  ];
}

/** The kit's drawer drops the group `op`; the contract requires `"and"`. */
export function toKitFilters(filters: CrmSmartListFilter): TableFilters {
  return {
    groups: filters.groups.map((group) => ({
      conditions: group.conditions.map((condition) => ({
        ...condition,
        values: [...condition.values],
      })),
    })),
  };
}

export function toContractFilters(filters: TableFilters): CrmSmartListFilter {
  return {
    groups: filters.groups.map((group) => ({
      op: "and",
      conditions: group.conditions.map((condition) => ({
        ...condition,
        values: [...condition.values],
      })),
    })),
  };
}

/**
 * The list procedure's output is a record of unknown values; parse it into the
 * full opportunity shape before the table or board reads it.
 */
export function toOpportunity(row: Record<string, unknown>): CrmOpportunity {
  return crmOpportunitySchema.parse(row);
}
