import type { CrmOpportunity, CrmOpportunityQuery } from "@systemcraft/shared";
import { client } from "@/lib/orpc/client";
import { formatDate } from "../format";
import {
  CUSTOM_COLUMN_PREFIX,
  OPPORTUNITY_CORE_COLUMNS,
  toOpportunity,
} from "./opportunity-filters";

const OPPORTUNITIES_EXPORT_PAGE_SIZE = 100;
export const OPPORTUNITIES_EXPORT_MAX_ROWS = 1000;

function opportunityColumnLabel(
  columnId: string,
  customFields: readonly { id: string; name: string }[],
): string {
  if (!columnId.startsWith(CUSTOM_COLUMN_PREFIX)) {
    return (
      OPPORTUNITY_CORE_COLUMNS.find((column) => column.id === columnId)
        ?.label ?? columnId
    );
  }
  const fieldId = columnId.slice(CUSTOM_COLUMN_PREFIX.length);
  return customFields.find((field) => field.id === fieldId)?.name ?? columnId;
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A plain-text value for one CSV cell; "" when the cell is empty. */
function opportunityCellText(
  opportunity: CrmOpportunity,
  columnId: string,
  tagNames: ReadonlyMap<string, string>,
): string {
  switch (columnId) {
    case "title":
      return opportunity.title;
    case "companyName":
      return opportunity.companyName;
    case "primaryContactName":
      return opportunity.primaryContactName ?? "";
    case "stageName":
      return opportunity.stageName;
    case "status":
      return opportunity.status;
    case "amount":
      return opportunity.amount === undefined || opportunity.amount === null
        ? ""
        : String(opportunity.amount);
    case "probability":
      return opportunity.probability === undefined ||
        opportunity.probability === null
        ? ""
        : String(opportunity.probability);
    case "expectedCloseDate":
      return opportunity.expectedCloseDate ?? "";
    case "primaryEmail":
      return opportunity.primaryEmail ?? "";
    case "primaryPhone":
      return opportunity.primaryPhone ?? "";
    case "businessName":
      return opportunity.businessName ?? "";
    case "source":
      return opportunity.source ?? "";
    case "lostReason":
      return opportunity.lostReason ?? "";
    case "notes":
      return opportunity.notes ? stripHtml(opportunity.notes) : "";
    case "tags":
      return opportunity.tagIds
        .map((id) => tagNames.get(id))
        .filter((name): name is string => name !== undefined)
        .join(";");
    case "createdAt":
      return formatDate(opportunity.createdAt);
    case "updatedAt":
      return formatDate(opportunity.updatedAt);
    default:
      if (columnId.startsWith(CUSTOM_COLUMN_PREFIX)) {
        const fieldId = columnId.slice(CUSTOM_COLUMN_PREFIX.length);
        return (
          opportunity.customValues.find((entry) => entry.fieldId === fieldId)
            ?.value ?? ""
        );
      }
      return "";
  }
}

function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** Exports the current opportunities view to a CSV download. */
export async function exportOpportunitiesCsv({
  query,
  columns,
  customFields,
  tags,
  filename = "opportunities.csv",
}: {
  query: CrmOpportunityQuery;
  columns: readonly string[];
  customFields: readonly { id: string; name: string }[];
  tags: readonly { id: string; name: string }[];
  filename?: string;
}): Promise<{ rows: number; capped: boolean }> {
  const pages = Math.ceil(
    OPPORTUNITIES_EXPORT_MAX_ROWS / OPPORTUNITIES_EXPORT_PAGE_SIZE,
  );
  const opportunities: CrmOpportunity[] = [];
  let total = Infinity;
  for (let page = 1; page <= pages; page += 1) {
    const list = await client.crm.listOpportunities({
      ...query,
      page,
      pageSize: OPPORTUNITIES_EXPORT_PAGE_SIZE,
    });
    total = list.total;
    opportunities.push(...list.opportunities.map(toOpportunity));
    if (opportunities.length >= total) break;
  }
  const rows = opportunities.slice(0, OPPORTUNITIES_EXPORT_MAX_ROWS);
  const capped = rows.length < total;
  const tagNames = new Map(tags.map((tag) => [tag.id, tag.name]));

  const lines = [
    columns.map((column) => opportunityColumnLabel(column, customFields)),
    ...rows.map((opportunity) =>
      columns.map((column) =>
        csvField(opportunityCellText(opportunity, column, tagNames)),
      ),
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
