/** Pure helpers behind the Sites analytics panel. */

export type DayPoint = { day: string; views: number; optIns: number };
export type CountRow = { label: string; count: number };

const DAY_MS = 86_400_000;

function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * The API only returns days that had events. Fill the gaps with zeros so the
 * chart's x axis is a continuous calendar. The query window starts `days` days
 * before now, so it can touch `days + 1` calendar days; any day the API sent
 * outside that range is kept rather than dropped.
 */
export function fillSeries(
  series: readonly DayPoint[],
  days: number,
  now: number = Date.now(),
): DayPoint[] {
  const byDay = new Map(series.map((point) => [point.day, point]));
  const filled: DayPoint[] = [];
  const seen = new Set<string>();
  for (let offset = days; offset >= 0; offset -= 1) {
    const day = utcDay(now - offset * DAY_MS);
    seen.add(day);
    filled.push(byDay.get(day) ?? { day, views: 0, optIns: 0 });
  }
  for (const point of series) {
    if (!seen.has(point.day)) filled.push(point);
  }
  return filled.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/** A rounded axis maximum (1, 2, 5 times a power of ten) with even ticks. */
export function niceScale(
  max: number,
  tickCount = 4,
): { max: number; ticks: number[] } {
  const safe = Math.max(1, Math.ceil(max));
  const rough = safe / tickCount;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const step = Math.max(
    1,
    (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) *
      magnitude,
  );
  const top = Math.max(step, Math.ceil(safe / step) * step);
  const ticks: number[] = [];
  for (let value = 0; value <= top + step / 2; value += step) ticks.push(value);
  return { max: top, ticks };
}

/** Show roughly `target` x-axis labels no matter how many days are plotted. */
export function labelStride(count: number, target = 7): number {
  return Math.max(1, Math.ceil(count / target));
}

export function percent(part: number, whole: number): number {
  return whole <= 0 ? 0 : Math.min(1, Math.max(0, part / whole));
}

export function sumCounts(rows: readonly CountRow[]): number {
  return rows.reduce((total, row) => total + row.count, 0);
}

export type FunnelStepRow = {
  id: string;
  name: string;
  views: number;
  /** Share of the first step's views that reached this step (0..1). */
  ofFirst: number;
  /** Share of the previous step's views that reached this step, null for step 1. */
  ofPrevious: number | null;
  /** Visitors lost since the previous step (never negative), null for step 1. */
  dropped: number | null;
};

/**
 * Per-step funnel numbers from page-view paths. A step's page is published at
 * `<base>/<slug>`; the match is on the trailing slug so custom domains (which
 * keep only the step slug) work too. The API returns the 10 busiest paths, so
 * steps outside that list read as zero views.
 */
export function funnelStepRows(
  steps: readonly { id: string; name: string; slug: string }[],
  paths: readonly { path: string; views: number }[],
): FunnelStepRow[] {
  const viewsFor = (slug: string) =>
    paths
      .filter((entry) => {
        const trimmed = entry.path.replace(/\/+$/, "");
        return trimmed === `/${slug}` || trimmed.endsWith(`/${slug}`);
      })
      .reduce((total, entry) => total + entry.views, 0);

  const first = steps.length > 0 ? viewsFor(steps[0]!.slug) : 0;
  let previous = 0;
  return steps.map((step, index) => {
    const views = viewsFor(step.slug);
    const row: FunnelStepRow = {
      id: step.id,
      name: step.name,
      views,
      ofFirst: percent(views, first),
      ofPrevious: index === 0 ? null : percent(views, previous),
      dropped: index === 0 ? null : Math.max(0, previous - views),
    };
    previous = views;
    return row;
  });
}

/** True when a result has nothing to chart or tabulate. */
export function isEmptyAnalytics(data: {
  pageViews: number;
  optIns: number;
  sales: number;
}): boolean {
  return data.pageViews === 0 && data.optIns === 0 && data.sales === 0;
}

/** The busiest day, for the chart's accessible summary. */
export function peakDay(series: readonly DayPoint[]): DayPoint | null {
  let best: DayPoint | null = null;
  for (const point of series) {
    if (best === null || point.views > best.views) best = point;
  }
  return best && best.views > 0 ? best : null;
}

/** "2026-03-08" as a short localized date. The API's days are UTC calendar days. */
export function formatDay(day: string, locale?: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}
