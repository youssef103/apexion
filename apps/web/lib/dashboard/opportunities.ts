import {
  CRM_OPPORTUNITY_STATUSES,
  MAX_DASHBOARD_RANGE_DAYS,
  type CrmOpportunityStatus,
} from "@systemcraft/shared";

export function dashboardWindow(days: number, asOf: number) {
  const end = new Date(asOf);
  end.setUTCHours(0, 0, 0, 0);
  end.setUTCDate(end.getUTCDate() + 1);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days);
  return { start, end };
}

export function dashboardOpportunitiesOptions(
  listKey: readonly unknown[],
  asOf: number,
) {
  const { start, end } = dashboardWindow(MAX_DASHBOARD_RANGE_DAYS, asOf);
  const input = {
    createdSince: start.toISOString(),
    createdBefore: end.toISOString(),
  };
  return {
    input,
    // CRM mutations already invalidate queries under the opportunity list key.
    queryKey: [...listKey, "dashboard", input],
  };
}

const statusStyles = {
  open: { key: "statusOpen", color: "var(--primary)" },
  won: { key: "statusWon", color: "var(--series-1)" },
  lost: { key: "statusLost", color: "var(--series-3)" },
  abandon: { key: "statusAbandoned", color: "var(--muted-foreground)" },
} as const;

export function dashboardOpportunityStatusSegments(
  items: readonly { status: CrmOpportunityStatus }[],
  translate: (
    key: (typeof statusStyles)[CrmOpportunityStatus]["key"],
  ) => string,
) {
  const counts: Record<CrmOpportunityStatus, number> = {
    open: 0,
    won: 0,
    lost: 0,
    abandon: 0,
  };
  for (const { status } of items) counts[status] += 1;

  return CRM_OPPORTUNITY_STATUSES.map((status) => ({
    label: translate(statusStyles[status].key),
    value: counts[status],
    color: statusStyles[status].color,
  }));
}
