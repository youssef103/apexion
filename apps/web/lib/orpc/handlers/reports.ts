import "server-only";
import * as db from "@systemcraft/db";
import {
  ReportNotFoundError,
  dateRangeSchema,
  pagePropertiesSchema,
  permissionsConfigSchema,
  reportPageSchema,
  scheduleConfigSchema,
  type ReportRecord,
} from "@systemcraft/shared";
import { z } from "zod";
import { assertLocationFeature } from "../feature-guard";
import { managerProcedure, ownerProcedure } from "../procedures";
import { sanitizeRichHtml } from "@/lib/rich-text/rich-text";

// Stable metrics for reports.data. Values come only from workspace-scoped local
// tables; domains with no local data are empty, never invented.
//   contacts_count, opportunities_open, opportunities_won, opportunities_value,
//   conversion_rate, funnel, stages_distribution, tasks, appointments_count,
//   calls_by_status, calls_by_source, agent_summary, attribution_revenue,
//   leads_by_source, site_events
// calls_by_source groups VoiceCall.mode (the local call channel);
// agent_summary also counts WorkflowEnrollment and WorkflowRun rows;
// attribution_revenue has no payments/ad-spend source in v1 and returns no rows.

const DEFAULT_DATE_RANGE: ReportRecord["dateRange"] = {
  version: 1,
  preset: "last30",
  comparison: "none",
};
const DEFAULT_PAGE_PROPERTIES: ReportRecord["pageProperties"] = {
  version: 1,
  showTitle: true,
  showDate: true,
  showDivider: true,
  showCoverPage: true,
  color: "#FFFFFFFF",
};
const DEFAULT_SCHEDULE: ReportRecord["schedule"] = {
  version: 1,
  frequency: "not_scheduled",
  recipients: [],
  enabled: false,
};
const DEFAULT_PERMISSIONS: ReportRecord["permissions"] = {
  version: 1,
  visibility: "private",
  memberIds: [],
};

type Parser<T> = {
  safeParse(
    data: unknown,
  ): { success: true; data: T } | { success: false; error: unknown };
};

function parseOr<T>(schema: Parser<T>, value: unknown, fallback: T): T {
  const result = schema.safeParse(value);
  return result.success ? result.data : fallback;
}

/** Malformed stored JSON falls back to safe defaults instead of failing a read. */
function toReport(row: db.ReportDataRecord): ReportRecord {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    updatedAt: row.updatedAt,
    dateRange: parseOr(dateRangeSchema, row.dateRange, DEFAULT_DATE_RANGE),
    pageProperties: parseOr(
      pagePropertiesSchema,
      row.pageProperties,
      DEFAULT_PAGE_PROPERTIES,
    ),
    pages: parseOr(z.array(reportPageSchema), row.pages, []),
    schedule: parseOr(scheduleConfigSchema, row.schedule, DEFAULT_SCHEDULE),
    permissions: parseOr(
      permissionsConfigSchema,
      row.permissions,
      DEFAULT_PERMISSIONS,
    ),
    ...(row.summary === null ? {} : { summary: row.summary }),
  };
}

function found(row: db.ReportDataRecord | null): db.ReportDataRecord {
  if (!row) throw new ReportNotFoundError();
  return row;
}

function patchOf(input: {
  patch: {
    name?: string;
    dateRange?: ReportRecord["dateRange"];
    pageProperties?: ReportRecord["pageProperties"];
    pages?: ReportRecord["pages"];
    schedule?: ReportRecord["schedule"];
    permissions?: ReportRecord["permissions"];
    summary?: string;
  };
}): db.ReportPatch {
  const { patch } = input;
  return {
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.dateRange !== undefined
      ? {
          dateRange: patch.dateRange as unknown as db.ReportPatch["dateRange"],
        }
      : {}),
    ...(patch.pageProperties !== undefined
      ? {
          pageProperties:
            patch.pageProperties as unknown as db.ReportPatch["pageProperties"],
        }
      : {}),
    ...(patch.pages !== undefined
      ? { pages: patch.pages as unknown as db.ReportPatch["pages"] }
      : {}),
    ...(patch.schedule !== undefined
      ? { schedule: patch.schedule as unknown as db.ReportPatch["schedule"] }
      : {}),
    ...(patch.permissions !== undefined
      ? {
          permissions:
            patch.permissions as unknown as db.ReportPatch["permissions"],
        }
      : {}),
    ...(patch.summary !== undefined ? { summary: sanitizeRichHtml(patch.summary) } : {}),
  };
}

export const list = ownerProcedure.reports.list.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "reportCustom");
    const { reports, total } = await db.listReports(context.workspaceId, input);
    return {
      reports: reports.map((row) => ({
        id: row.id,
        name: row.name,
        frequency: parseOr(scheduleConfigSchema, row.schedule, DEFAULT_SCHEDULE)
          .frequency,
        createdAt: row.createdAt,
        createdBy: row.createdBy,
        createdByName: row.createdByName,
      })),
      total,
      page: input.page ?? 1,
      pageSize: input.pageSize ?? 20,
    };
  },
);

export const get = ownerProcedure.reports.get.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "reportCustom");
    return toReport(
      found(await db.getReport(context.workspaceId, input.reportId)),
    );
  },
);

export const create = managerProcedure.reports.create.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "reportCustom");
    return toReport(
      await db.createReport(context.workspaceId, context.member.id, input),
    );
  },
);

export const update = managerProcedure.reports.update.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "reportCustom");
    return toReport(
      found(
        await db.updateReport(
          context.workspaceId,
          input.reportId,
          patchOf(input),
        ),
      ),
    );
  },
);

export const remove = managerProcedure.reports.delete.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "reportCustom");
    const deleted = await db.deleteReport(context.workspaceId, input.reportId);
    if (!deleted) throw new ReportNotFoundError();
    return { success: true as const };
  },
);

export const duplicate = managerProcedure.reports.duplicate.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "reportCustom");
    return toReport(
      found(
        await db.duplicateReport(
          context.workspaceId,
          input.reportId,
          context.member.id,
        ),
      ),
    );
  },
);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Real calendar dates only; a malformed or rolled-over date is ignored. */
function isoDate(value: string | undefined): string | null {
  if (!value || !ISO_DATE.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(time)) return null;
  return new Date(time).toISOString().slice(0, 10) === value ? value : null;
}

function last30Days(): { from: string; to: string } {
  const now = new Date();
  return {
    from: new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10),
    to: now.toISOString().slice(0, 10),
  };
}

export const data = ownerProcedure.reports.data.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "reportCustom");
    const fallback = last30Days();
    return db.getReportData(context.workspaceId, {
      ...input,
      from: isoDate(input.from) ?? fallback.from,
      to: isoDate(input.to) ?? fallback.to,
    });
  },
);
