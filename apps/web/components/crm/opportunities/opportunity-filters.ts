import {
  CRM_OPPORTUNITY_STATUSES,
  crmOpportunitySchema,
  type CrmOpportunity,
  type CrmPipeline,
  type CrmSmartListFilter,
} from "@systemcraft/shared";
import type {
  TableFilterDescriptor,
  TableFieldOption,
  TableFilters,
} from "../table-kit";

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

export const OPPORTUNITY_DEFAULT_COLUMN_IDS = [
  "title",
  "primaryContactName",
  "companyName",
  "stageName",
  "amount",
  "status",
  "tags",
  "createdAt",
  "updatedAt",
] as const;

export const CUSTOM_COLUMN_PREFIX = "custom:";

export function customColumnId(fieldId: string): string {
  return `${CUSTOM_COLUMN_PREFIX}${fieldId}`;
}

const STATUS_OPTIONS: readonly TableFieldOption[] =
  CRM_OPPORTUNITY_STATUSES.map((status) => ({
    value: status,
    label: status.charAt(0).toUpperCase() + status.slice(1),
  }));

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
}: {
  pipelines: readonly CrmPipeline[];
  tags: readonly { id: string; name: string }[];
  customFields: readonly { id: string; name: string }[];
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
      label: column.label,
      kind: column.kind,
      group: column.group,
      options:
        column.id === "status"
          ? [...STATUS_OPTIONS]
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
      group: "Custom fields",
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
