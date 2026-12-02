import { and } from "@prisma/orm-postgres/orm-client";
import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb } from "./client";
import { asVarchar } from "./varchar";

// ---------------------------------------------------------------------------
// Saved reports

/** JSON columns stay JsonValue here; the oRPC handler validates them with Zod. */
export type ReportDataRecord = {
  id: string;
  workspaceId: string;
  name: string;
  dateRange: JsonValue;
  pageProperties: JsonValue;
  pages: JsonValue;
  schedule: JsonValue;
  permissions: JsonValue;
  summary: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type ReportPatch = {
  name?: string;
  dateRange?: JsonValue;
  pageProperties?: JsonValue;
  pages?: JsonValue;
  schedule?: JsonValue;
  permissions?: JsonValue;
  summary?: string;
};

export type ReportListQuery = {
  search?: string;
  page?: number;
  pageSize?: number;
  sort?: "reportName" | "frequency" | "createdAt" | "createdBy";
  direction?: "asc" | "desc";
};

/** List rows also carry the creator's name, resolved in this workspace. */
export type ReportListRecord = ReportDataRecord & { createdByName: string };

export type ReportData =
  | { kind: "numeric"; value: number }
  | {
      kind: "series";
      points: { label: string; value: number }[];
    }
  | {
      kind: "breakdown";
      segments: { label: string; value: number; color?: string }[];
    }
  | {
      kind: "rows";
      columns: string[];
      rows: Record<string, string | number | null>[];
    };

const reportFields = [
  "id",
  "workspaceId",
  "name",
  "dateRange",
  "pageProperties",
  "pages",
  "schedule",
  "permissions",
  "summary",
  "createdBy",
  "createdAt",
  "updatedAt",
] as const;

const defaultDateRange: JsonValue = {
  version: 1,
  preset: "last30",
  comparison: "none",
};
const defaultPageProperties: JsonValue = {
  version: 1,
  showTitle: true,
  showDate: true,
  showDivider: true,
  showCoverPage: true,
  color: "#FFFFFFFF",
};
/** Fresh ids per report: pages are addressed by id inside the builder. */
function defaultPages(): JsonValue {
  return [
    {
      version: 1,
      id: globalThis.crypto.randomUUID(),
      name: "Cover page",
      widgets: [],
    },
    {
      version: 1,
      id: globalThis.crypto.randomUUID(),
      name: "Page 1",
      widgets: [],
    },
  ];
}
const defaultSchedule: JsonValue = {
  version: 1,
  frequency: "not_scheduled",
  recipients: [],
  enabled: false,
};
const defaultPermissions: JsonValue = {
  version: 1,
  visibility: "private",
  memberIds: [],
};

type Timestamp = { toString(): string };

type ReportRow = {
  id: string;
  workspaceId: string;
  name: string;
  dateRange: JsonValue;
  pageProperties: JsonValue;
  pages: JsonValue;
  schedule: JsonValue;
  permissions: JsonValue;
  summary: string | null;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

function toRecord(row: ReportRow): ReportDataRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    dateRange: row.dateRange,
    pageProperties: row.pageProperties,
    pages: row.pages,
    schedule: row.schedule,
    permissions: row.permissions,
    summary: row.summary,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function frequencyOf(report: ReportDataRecord): string {
  const value: unknown = report.schedule;
  if (value && typeof value === "object" && "frequency" in value) {
    const frequency: unknown = value.frequency;
    if (typeof frequency === "string") return frequency;
  }
  return "not_scheduled";
}

/** Snapshot creator names in one workspace-scoped read, like import runs. */
async function readCreatedByNames(
  workspaceId: string,
  createdByIds: readonly string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(createdByIds)];
  if (ids.length === 0) return new Map();
  const members = await getDb()
    .orm.public.Member.select("id", "name")
    .where((m) => and(m.workspaceId.eq(workspaceId), m.id.in(ids)))
    .all();
  return new Map(members.map((member) => [member.id, member.name]));
}

export async function listReports(
  workspaceId: string,
  query: ReportListQuery = {},
): Promise<{ reports: ReportListRecord[]; total: number }> {
  const rows = await getDb()
    .orm.public.Report.select(...reportFields)
    .where({ workspaceId })
    .all();
  const reports = rows.map((row) => toRecord(row as ReportRow));
  const needle = query.search?.trim().toLowerCase() ?? "";
  const matching = needle
    ? reports.filter((report) => report.name.toLowerCase().includes(needle))
    : reports;

  const sort = query.sort ?? "createdAt";
  const direction =
    query.direction ??
    (sort === "reportName" || sort === "createdBy" ? "asc" : "desc");
  const order = direction === "asc" ? 1 : -1;
  const sorted = [...matching].sort((a, b) => {
    let comparison: number;
    switch (sort) {
      case "reportName":
        comparison = a.name.localeCompare(b.name);
        break;
      case "frequency":
        comparison = frequencyOf(a).localeCompare(frequencyOf(b));
        break;
      case "createdBy":
        comparison = a.createdBy.localeCompare(b.createdBy);
        break;
      case "createdAt":
        comparison = a.createdAt.localeCompare(b.createdAt);
        break;
      default: {
        const exhaustive: never = sort;
        void exhaustive;
        comparison = 0;
      }
    }
    return comparison * order;
  });

  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  const start = (page - 1) * pageSize;
  const pageRows = sorted.slice(start, start + pageSize);
  const names = await readCreatedByNames(
    workspaceId,
    pageRows.map((row) => row.createdBy),
  );
  return {
    reports: pageRows.map((row) => ({
      ...row,
      createdByName: names.get(row.createdBy) ?? row.createdBy,
    })),
    total: sorted.length,
  };
}

export async function getReport(
  workspaceId: string,
  reportId: string,
): Promise<ReportDataRecord | null> {
  const row = await getDb()
    .orm.public.Report.select(...reportFields)
    .where({ id: reportId, workspaceId })
    .first();
  return row ? toRecord(row as ReportRow) : null;
}

export async function createReport(
  workspaceId: string,
  createdBy: string,
  input: { name: string },
): Promise<ReportDataRecord> {
  const row = await getDb()
    .orm.public.Report.select(...reportFields)
    .create({
      workspaceId,
      createdBy,
      name: asVarchar<200>(input.name),
      dateRange: defaultDateRange,
      pageProperties: defaultPageProperties,
      pages: defaultPages(),
      schedule: defaultSchedule,
      permissions: defaultPermissions,
    });
  return toRecord(row as ReportRow);
}

export async function updateReport(
  workspaceId: string,
  reportId: string,
  patch: ReportPatch,
): Promise<ReportDataRecord | null> {
  const row = await getDb()
    .orm.public.Report.select(...reportFields)
    .where({ id: reportId, workspaceId })
    .update({
      ...(patch.name !== undefined ? { name: asVarchar<200>(patch.name) } : {}),
      ...(patch.dateRange !== undefined ? { dateRange: patch.dateRange } : {}),
      ...(patch.pageProperties !== undefined
        ? { pageProperties: patch.pageProperties }
        : {}),
      ...(patch.pages !== undefined ? { pages: patch.pages } : {}),
      ...(patch.schedule !== undefined ? { schedule: patch.schedule } : {}),
      ...(patch.permissions !== undefined
        ? { permissions: patch.permissions }
        : {}),
      ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
    });
  return row ? toRecord(row as ReportRow) : null;
}

export async function deleteReport(
  workspaceId: string,
  reportId: string,
): Promise<boolean> {
  const existing = await getDb()
    .orm.public.Report.select("id")
    .where({ id: reportId, workspaceId })
    .first();
  if (!existing) return false;
  await getDb()
    .orm.public.Report.select("id")
    .where({ id: reportId, workspaceId })
    .delete();
  return true;
}

export async function duplicateReport(
  workspaceId: string,
  reportId: string,
  createdBy: string,
): Promise<ReportDataRecord | null> {
  const source = await getReport(workspaceId, reportId);
  if (!source) return null;
  const row = await getDb()
    .orm.public.Report.select(...reportFields)
    .create({
      workspaceId,
      createdBy,
      name: asVarchar<200>(`Copy of ${source.name}`.slice(0, 200)),
      dateRange: source.dateRange,
      pageProperties: source.pageProperties,
      pages: source.pages,
      schedule: source.schedule,
      permissions: source.permissions,
      summary: source.summary,
    });
  return toRecord(row as ReportRow);
}

// ---------------------------------------------------------------------------
// Report data. Every read is workspace-scoped; the date range only filters
// local rows, and `config` never becomes a query or a value.

type Bounds = { from: number | null; to: number | null };
type Dated = { toString(): string } | null | undefined;

function bounds(from: string, to: string): Bounds {
  const fromTime = Date.parse(from);
  const toTime = Date.parse(to);
  return {
    from: Number.isFinite(fromTime) ? fromTime : null,
    to: Number.isFinite(toTime)
      ? toTime + (/^\d{4}-\d{2}-\d{2}$/.test(to) ? 86_399_999 : 0)
      : null,
  };
}

function inRange(value: Dated, range: Bounds): boolean {
  if (!value) return false;
  const at = Date.parse(value.toString());
  if (!Number.isFinite(at)) return false;
  return (
    (range.from === null || at >= range.from) &&
    (range.to === null || at <= range.to)
  );
}

/** Unknown metrics yield an explicit empty result, never a fabricated figure. */
function emptyResult(): Extract<ReportData, { kind: "breakdown" }> {
  return { kind: "breakdown", segments: [] };
}

function labelCounts(labels: string[]): {
  kind: "breakdown";
  segments: { label: string; value: number }[];
} {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return {
    kind: "breakdown",
    segments: [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, value]) => ({ label, value })),
  };
}

export async function getReportData(
  workspaceId: string,
  input: {
    metric: string;
    from: string;
    to: string;
    config: Record<string, unknown>;
  },
): Promise<ReportData> {
  const range = bounds(input.from, input.to);

  switch (input.metric) {
    case "contacts_count": {
      const contacts = await getDb()
        .orm.public.CrmContact.select("createdAt")
        .where({ workspaceId, deletedAt: null })
        .all();
      return {
        kind: "numeric",
        value: contacts.filter((row) => inRange(row.createdAt, range)).length,
      };
    }
    case "opportunities_open":
    case "opportunities_won":
    case "opportunities_value":
    case "conversion_rate":
    case "funnel":
    case "stages_distribution": {
      const [opportunities, stages] = await Promise.all([
        getDb()
          .orm.public.CrmOpportunity.select(
            "stageId",
            "status",
            "amount",
            "createdAt",
          )
          .where({ workspaceId })
          .all(),
        getDb()
          .orm.public.CrmStage.select("id", "name", "position")
          .where({ workspaceId })
          .all(),
      ]);
      const rows = opportunities.filter((row) => inRange(row.createdAt, range));
      switch (input.metric) {
        case "opportunities_open":
          return {
            kind: "numeric",
            value: rows.filter((row) => row.status === "open").length,
          };
        case "opportunities_won":
          return {
            kind: "numeric",
            value: rows.filter((row) => row.status === "won").length,
          };
        case "opportunities_value":
          return {
            kind: "numeric",
            value: rows.reduce((sum, row) => sum + Number(row.amount ?? 0), 0),
          };
        case "conversion_rate":
          return {
            kind: "numeric",
            value:
              rows.length === 0
                ? 0
                : Math.round(
                    (rows.filter((row) => row.status === "won").length /
                      rows.length) *
                      1000,
                  ) / 10,
          };
        case "funnel":
          return {
            kind: "series",
            points: [...stages]
              .sort((a, b) => a.position - b.position)
              .map((stage) => ({
                label: stage.name,
                value: rows.filter((row) => row.stageId === stage.id).length,
              })),
          };
        case "stages_distribution": {
          const counts = new Map<string, number>();
          for (const row of rows) {
            counts.set(row.stageId, (counts.get(row.stageId) ?? 0) + 1);
          }
          return {
            kind: "breakdown",
            segments: [...stages]
              .sort((a, b) => a.position - b.position)
              .map((stage) => ({
                label: stage.name,
                value: counts.get(stage.id) ?? 0,
              })),
          };
        }
        default: {
          const exhaustive: never = input.metric;
          void exhaustive;
          return emptyResult();
        }
      }
    }
    case "tasks": {
      const tasks = await getDb()
        .orm.public.CrmTask.select("dueAt", "doneAt", "createdAt")
        .where({ workspaceId })
        .all();
      const now = Date.now();
      const today = new Date(now).toISOString().slice(0, 10);
      const buckets = new Map<string, number>([
        ["Done", 0],
        ["Overdue", 0],
        ["Due today", 0],
        ["Upcoming", 0],
        ["No due date", 0],
      ]);
      for (const task of tasks) {
        if (!inRange(task.createdAt, range)) continue;
        if (task.doneAt) {
          buckets.set("Done", (buckets.get("Done") ?? 0) + 1);
        } else if (!task.dueAt) {
          buckets.set("No due date", (buckets.get("No due date") ?? 0) + 1);
        } else {
          const due = new Date(task.dueAt.toString());
          const label =
            due.getTime() < now
              ? "Overdue"
              : due.toISOString().slice(0, 10) === today
                ? "Due today"
                : "Upcoming";
          buckets.set(label, (buckets.get(label) ?? 0) + 1);
        }
      }
      return {
        kind: "breakdown",
        segments: [...buckets.entries()].map(([label, value]) => ({
          label,
          value,
        })),
      };
    }
    case "appointments_count": {
      const appointments = await getDb()
        .orm.public.Appointment.select("startAt")
        .where({ workspaceId })
        .all();
      return {
        kind: "numeric",
        value: appointments.filter((row) => inRange(row.startAt, range)).length,
      };
    }
    case "calls_by_status":
    case "calls_by_source":
    case "agent_summary": {
      const calls = await getDb()
        .orm.public.VoiceCall.select(
          "mode",
          "status",
          "summary",
          "durationSeconds",
          "startedAt",
        )
        .where({ workspaceId })
        .all();
      const rows = calls.filter((row) => inRange(row.startedAt, range));
      if (input.metric === "calls_by_status") {
        return labelCounts(rows.map((row) => row.status));
      }
      if (input.metric === "calls_by_source") {
        // VoiceCall.mode is the local channel the call came through.
        return labelCounts(rows.map((row) => row.mode));
      }
      const [enrollments, runs] = await Promise.all([
        getDb()
          .orm.public.WorkflowEnrollment.select("startedAt")
          .where({ workspaceId })
          .all(),
        getDb()
          .orm.public.WorkflowRun.select("startedAt")
          .where({ workspaceId })
          .all(),
      ]);
      const durationSum = rows.reduce(
        (sum, row) => sum + (row.durationSeconds ?? 0),
        0,
      );
      return {
        kind: "rows",
        columns: ["metric", "value"],
        rows: [
          { metric: "Total calls", value: rows.length },
          {
            metric: "Completed calls",
            value: rows.filter((row) => row.status === "completed").length,
          },
          {
            metric: "Failed calls",
            value: rows.filter((row) => row.status === "failed").length,
          },
          {
            metric: "Calls with a summary",
            value: rows.filter((row) => Boolean(row.summary)).length,
          },
          {
            metric: "Average duration (seconds)",
            value:
              rows.length === 0 ? 0 : Math.round(durationSum / rows.length),
          },
          {
            metric: "Workflow enrollments",
            value: enrollments.filter((row) => inRange(row.startedAt, range))
              .length,
          },
          {
            metric: "Workflow runs",
            value: runs.filter((row) => inRange(row.startedAt, range)).length,
          },
        ],
      };
    }
    case "attribution_revenue":
      // No local payments or ad-spend tables in v1: no fabricated figures.
      return { kind: "rows", columns: ["channel", "revenue"], rows: [] };
    case "leads_by_source": {
      const contacts = await getDb()
        .orm.public.CrmContact.select("source", "createdAt")
        .where({ workspaceId, deletedAt: null })
        .all();
      return labelCounts(
        contacts
          .filter((row) => inRange(row.createdAt, range))
          .map((row) => row.source ?? "Not set"),
      );
    }
    case "site_events": {
      const [events, submissions] = await Promise.all([
        getDb()
          .orm.public.SiteEvent.select("type", "createdAt")
          .where({ workspaceId })
          .all(),
        getDb()
          .orm.public.SiteSubmission.select("createdAt")
          .where({ workspaceId })
          .all(),
      ]);
      const labels = events
        .filter((row) => inRange(row.createdAt, range))
        .map((row) => row.type);
      const submitted = submissions.filter((row) =>
        inRange(row.createdAt, range),
      ).length;
      const result = labelCounts(labels);
      if (submitted > 0) {
        result.segments.push({ label: "form_submission", value: submitted });
        result.segments.sort((a, b) => a.label.localeCompare(b.label));
      }
      return result;
    }
    default:
      return emptyResult();
  }
}
