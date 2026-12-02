import type {
  Appointment,
  ConversationSummary,
  CrmContact,
  CrmOpportunity,
  CrmTask,
} from "@systemcraft/shared";
import { client } from "@/lib/orpc/client";
import type {
  ReportDataPoint,
  ReportDataResult,
  ReportDataSegment,
} from "./types";

/** Shape returned by the Sites analytics procedure. */
export type SiteAnalyticsData = {
  pageViews: number;
  optIns: number;
  sales: number;
  optInRate: number;
  series: readonly { day: string; views: number; optIns: number }[];
  topPaths: readonly { path: string; views: number }[];
  browsers: readonly { label: string; count: number }[];
  devices: readonly { label: string; count: number }[];
  countries: readonly { label: string; count: number }[];
};

/**
 * Everything the computable widgets need. A `null` field means the source was
 * not loaded; no value is inferred or invented for it.
 */
export type ReportSourceData = {
  contacts: readonly CrmContact[] | null;
  opportunities: readonly CrmOpportunity[] | null;
  tasks: readonly CrmTask[] | null;
  appointments: readonly Appointment[] | null;
  conversations: readonly ConversationSummary[] | null;
  funnelAnalytics: SiteAnalyticsData | null;
  websiteAnalytics: SiteAnalyticsData | null;
  /** Results from `reports.data`, keyed by widget key when available. */
  results?: Readonly<Record<string, ReportDataResult>> | null;
};

/** Stable metrics exposed by the workspace's `reports.data` procedure. */
export const REPORT_METRIC_KEYS = [
  "contacts_count",
  "opportunities_open",
  "opportunities_won",
  "opportunities_value",
  "conversion_rate",
  "funnel",
  "stages_distribution",
  "tasks",
  "appointments_count",
  "calls_by_status",
  "calls_by_source",
  "agent_summary",
  "attribution_revenue",
  "leads_by_source",
  "site_events",
] as const;

export type ReportMetricKey = (typeof REPORT_METRIC_KEYS)[number];

/** Which reports.data metric backs each computable widget, when there is one. */
const metricByWidget: Readonly<Record<string, ReportMetricKey>> = {
  "general.total-contacts": "contacts_count",
  "contacts.count": "contacts_count",
  "contacts.by-source": "leads_by_source",
  "general.total-appointments": "appointments_count",
  "appointments.count": "appointments_count",
  "opportunities.open-count": "opportunities_open",
  "opportunities.by-stage": "stages_distribution",
};

export function reportMetricForWidget(key: string): ReportMetricKey | null {
  return metricByWidget[key] ?? null;
}

const PAGE_SIZE = 100;
const MAX_PAGES = 10;

/** A source with no data at all; every widget using it is unavailable. */
export function emptyReportSource(): ReportSourceData {
  return {
    contacts: null,
    opportunities: null,
    tasks: null,
    appointments: null,
    conversations: null,
    funnelAnalytics: null,
    websiteAnalytics: null,
    results: null,
  };
}

async function loadContacts(): Promise<CrmContact[]> {
  const contacts: CrmContact[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await client.crm.listContacts({
      filters: { groups: [] },
      page,
      pageSize: PAGE_SIZE,
    });
    contacts.push(...result.contacts);
    if (result.contacts.length < PAGE_SIZE || result.total <= contacts.length) {
      break;
    }
  }
  return contacts;
}

async function loadOpportunities(): Promise<CrmOpportunity[]> {
  const opportunities: CrmOpportunity[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await client.crm.listOpportunities({
      filters: { groups: [] },
      page,
      pageSize: PAGE_SIZE,
    });
    opportunities.push(...result.opportunities);
    if (
      result.opportunities.length < PAGE_SIZE ||
      result.total <= opportunities.length
    ) {
      break;
    }
  }
  return opportunities;
}

async function loadAppointments(): Promise<Appointment[]> {
  const [past, upcoming] = await Promise.all([
    client.appointments.listAppointments({ range: "past" }),
    client.appointments.listAppointments({ range: "upcoming" }),
  ]);
  return [...past.appointments, ...upcoming.appointments];
}

function fulfilled<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === "fulfilled" ? result.value : null;
}

async function loadReportMetrics(): Promise<Record<string, ReportDataResult>> {
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const entries = await Promise.all(
    Object.entries(metricByWidget).map(async ([widgetKey, metric]) => {
      try {
        const result = await client.reports.data({
          metric,
          from,
          to,
          config: {},
        });
        return [widgetKey, result] as const;
      } catch {
        return null;
      }
    }),
  );
  const results: Record<string, ReportDataResult> = {};
  for (const entry of entries) {
    if (entry) results[entry[0]] = entry[1];
  }
  return results;
}

/**
 * Read every local source once, client-side. Individual failures degrade to
 * `null` so a disabled feature cannot block the rest of the report.
 */
export async function loadReportSource(): Promise<ReportSourceData> {
  const [
    contacts,
    opportunities,
    tasks,
    appointments,
    conversations,
    funnels,
    websites,
    reportResults,
  ] = await Promise.allSettled([
    loadContacts(),
    loadOpportunities(),
    client.crm.listTasks({ view: "all" }).then((result) => result.tasks),
    loadAppointments(),
    client.inbox.list(undefined).then((result) => result.conversations),
    client.sites.analytics({ entity: "funnels", itemId: null, days: "30" }),
    client.sites.analytics({ entity: "websites", itemId: null, days: "30" }),
    loadReportMetrics(),
  ]);

  return {
    contacts: fulfilled(contacts),
    opportunities: fulfilled(opportunities),
    tasks: fulfilled(tasks),
    appointments: fulfilled(appointments),
    conversations: fulfilled(conversations),
    funnelAnalytics: fulfilled(funnels),
    websiteAnalytics: fulfilled(websites),
    results: fulfilled(reportResults),
  };
}

/** Convenience for callers that only need one widget's data. */
export async function loadWidgetData(
  key: string,
  source?: ReportSourceData,
  now: Date = new Date(),
): Promise<ReportDataResult | null> {
  const resolved = source ?? (await loadReportSource());
  return computeWidgetData(key, resolved, now);
}

// ---------------------------------------------------------------------------
// Pure aggregation helpers

export function countBy<T>(
  items: readonly T[] | null,
  keyOf: (item: T) => string,
): ReportDataResult | null {
  if (items === null) return null;
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = keyOf(item) || "Unknown";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return {
    kind: "breakdown",
    segments: [...counts.entries()]
      .map(([label, value]) => ({ label: labelize(label), value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)),
  };
}

export function sumBy<T>(
  items: readonly T[] | null,
  valueOf: (item: T) => number,
): number | null {
  if (items === null) return null;
  return items.reduce((sum, item) => sum + valueOf(item), 0);
}

export function toRows(
  columns: readonly string[],
  rows: readonly Record<string, string | number | null>[],
): ReportDataResult {
  return { kind: "rows", columns: [...columns], rows: [...rows] };
}

/** Chart points from a series result, in the producer's order. */
export function pointsFromResult(
  data: ReportDataResult | undefined,
): ReportDataPoint[] {
  if (!data || data.kind !== "series") return [];
  return [...data.points];
}

/** Segments from a breakdown result. */
export function segmentsFromResult(
  data: ReportDataResult | undefined,
): ReportDataSegment[] {
  if (!data || data.kind !== "breakdown") return [];
  return [...data.segments];
}

/** Sentence-case labels from raw database values. */
export function labelize(value: string): string {
  const known: Record<string, string> = {
    ai: "AI",
    human: "Human",
    waiting: "Waiting",
    closed: "Closed",
    sms: "SMS",
    email: "Email",
    widget: "Widget",
    remote: "Remote",
    "in-place": "In place",
    desktop: "Desktop",
    mobile: "Mobile",
    tablet: "Tablet",
  };
  if (known[value.toLowerCase()]) return known[value.toLowerCase()];
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (first) => first.toUpperCase());
}

export function formatReportDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(date);
}

function withinDays(
  value: string | null | undefined,
  days: number,
  now: Date,
): boolean {
  if (!value) return false;
  const time = Date.parse(value);
  if (Number.isNaN(time)) return false;
  return time >= now.getTime() - days * 86_400_000 && time <= now.getTime();
}

function numeric(value: number): ReportDataResult {
  return { kind: "numeric", value };
}

function analyticsTotal(
  a: SiteAnalyticsData | null,
  b: SiteAnalyticsData | null,
  pick: (data: SiteAnalyticsData) => number,
): ReportDataResult | null {
  if (a === null && b === null) return null;
  return numeric((a ? pick(a) : 0) + (b ? pick(b) : 0));
}

// ---------------------------------------------------------------------------
// Key-to-metric mapping. Each result comes from a real local source.

/**
 * Compute a widget from the loaded source. Returns `null` when no source is
 * available for the metric, which the view renders as "No data source
 * connected".
 */
export function computeWidgetData(
  key: string,
  source: ReportSourceData,
  now: Date = new Date(),
): ReportDataResult | null {
  const precomputed = source.results?.[key];
  if (precomputed) return precomputed;

  const contacts = source.contacts;
  const opportunities = source.opportunities;
  const appointments = source.appointments;
  const conversations = source.conversations;
  const funnels = source.funnelAnalytics;
  const websites = source.websiteAnalytics;

  switch (key) {
    case "general.total-contacts":
    case "contacts.count":
      return contacts === null ? null : numeric(contacts.length);

    case "general.total-opportunities":
      return opportunities === null ? null : numeric(opportunities.length);

    case "general.total-appointments":
    case "appointments.count":
      return appointments === null ? null : numeric(appointments.length);

    case "general.total-conversations":
    case "conversations.count":
      return conversations === null ? null : numeric(conversations.length);

    case "contacts.new-contacts":
      return contacts === null
        ? null
        : numeric(
            contacts.filter((contact) => withinDays(contact.createdAt, 30, now))
              .length,
          );

    case "contacts.by-source":
      return countBy(contacts, (contact) => contact.source ?? "Unknown");

    case "contacts.recent":
      if (contacts === null) return null;
      return toRows(
        ["name", "source", "createdAt"],
        [...contacts]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 8)
          .map((contact) => ({
            name: contact.name,
            source: contact.source ?? "Unknown",
            createdAt: formatReportDate(contact.createdAt),
          })),
      );

    case "appointments.by-type":
      return countBy(appointments, (appointment) => appointment.typeTitle);

    case "appointments.upcoming":
      if (appointments === null) return null;
      return toRows(
        ["visitor", "type", "start"],
        appointments
          .filter(
            (appointment) => Date.parse(appointment.start) >= now.getTime(),
          )
          .sort((a, b) => a.start.localeCompare(b.start))
          .slice(0, 8)
          .map((appointment) => ({
            visitor: appointment.visitorName,
            type: appointment.typeTitle,
            start: formatReportDate(appointment.start),
          })),
      );

    case "opportunities.open-count":
      return opportunities === null
        ? null
        : numeric(
            opportunities.filter((opportunity) => opportunity.status === "open")
              .length,
          );

    case "opportunities.pipeline-value":
      return opportunities === null
        ? null
        : numeric(
            sumBy(
              opportunities.filter(
                (opportunity) => opportunity.status === "open",
              ),
              (opportunity) => opportunity.amount ?? 0,
            ) ?? 0,
          );

    case "opportunities.by-stage":
      return countBy(opportunities, (opportunity) => opportunity.stageName);

    case "visitors.by-device":
      return countBy(
        conversations,
        (conversation) => conversation.visitor.details.device,
      );

    case "visitors.by-browser":
      return countBy(
        conversations,
        (conversation) => conversation.visitor.details.browser ?? "Unknown",
      );

    case "emails.addresses":
      return contacts === null
        ? null
        : numeric(
            contacts.filter((contact) => contact.emails.length > 0).length,
          );

    case "conversations.by-state":
      return countBy(conversations, (conversation) => conversation.state);

    case "conversations.by-channel":
      return countBy(conversations, (conversation) => conversation.channel);

    case "analytics.funnel-views":
      return funnels === null ? null : numeric(funnels.pageViews);

    case "analytics.website-views":
      return websites === null ? null : numeric(websites.pageViews);

    case "analytics.page-views":
      return analyticsTotal(funnels, websites, (data) => data.pageViews);

    case "analytics.opt-ins":
      return analyticsTotal(funnels, websites, (data) => data.optIns);

    case "analytics.top-pages":
      if (funnels === null && websites === null) return null;
      return toRows(
        ["path", "views"],
        [...(funnels?.topPaths ?? []), ...(websites?.topPaths ?? [])]
          .sort((a, b) => b.views - a.views)
          .slice(0, 8)
          .map((row) => ({ path: row.path || "/", views: row.views })),
      );

    case "analytics.traffic-by-device": {
      if (funnels === null && websites === null) return null;
      const totals = new Map<string, number>();
      for (const entry of [
        ...(funnels?.devices ?? []),
        ...(websites?.devices ?? []),
      ]) {
        totals.set(entry.label, (totals.get(entry.label) ?? 0) + entry.count);
      }
      return {
        kind: "breakdown",
        segments: [...totals.entries()]
          .map(([label, value]) => ({ label: labelize(label), value }))
          .sort((a, b) => b.value - a.value),
      };
    }

    default:
      return null;
  }
}
