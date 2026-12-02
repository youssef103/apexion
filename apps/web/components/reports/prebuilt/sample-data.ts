/**
 * Deterministic numbers for the prebuilt reports that have no real integration
 * in this workspace. Every view rendering these values shows a "Sample data"
 * badge; nothing here is fetched from Google, Meta, or any other service.
 */

export type AdProvider = "google" | "meta";
export type CampaignStatus = "Active" | "Paused" | "Ended";

export type AdCampaign = {
  id: string;
  name: string;
  status: CampaignStatus;
  /** Days before SAMPLE_TODAY; used by the report's date filter. */
  day: number;
  impressions: number;
  clicks: number;
  cost: number;
  revenue: number;
  roi: number;
  cpc: number;
  ctr: number;
  sales: number;
  cps: number;
  leads: number;
  cpl: number;
  averageRevenue: number;
};

export type DailyPoint = { day: number; label: string; value: number };

export type AdsSample = {
  campaigns: AdCampaign[];
  clicks: DailyPoint[];
  cost: DailyPoint[];
  conversions: DailyPoint[];
};

export type AttributionModel = "first" | "last";
export type AttributionMetric = "revenue" | "leads" | "opportunities";
export type AttributionGranularity = "day" | "week" | "month";

const DAY_MS = 86_400_000;
const SAMPLE_DAYS = 30;

/** Fixed relative "today" so sample reports never shift between renders. */
export const SAMPLE_TODAY = "2026-11-27";
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function isoDateDaysAgo(daysAgo: number): string {
  const base = Date.parse(`${SAMPLE_TODAY}T00:00:00Z`);
  return new Date(base - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`; negative when `from` is later. */
export function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.round((end - start) / DAY_MS);
}

export function dayLabel(daysAgo: number): string {
  const date = new Date(
    Date.parse(`${SAMPLE_TODAY}T00:00:00Z`) - daysAgo * DAY_MS,
  );
  return `${MONTHS[date.getUTCMonth()]!} ${date.getUTCDate()}`;
}

/** Smooth but uneven series; the modulo arithmetic keeps it reproducible. */
function dailySeries(seed: number, base: number, spread: number): DailyPoint[] {
  return Array.from({ length: SAMPLE_DAYS }, (_, index) => {
    const wave = Math.sin((index + seed) * 0.55) * spread * 0.35;
    const zigzag = ((index * (3 + (seed % 7)) + seed) % 11) - 5;
    const daysAgo = SAMPLE_DAYS - 1 - index;
    return {
      day: daysAgo,
      label: dayLabel(daysAgo),
      value: Math.max(0, Math.round(base + wave + (zigzag * spread) / 12)),
    };
  });
}

const GOOGLE_CAMPAIGNS = [
  "Brand search - exact",
  "Brand search - phrase",
  "Winter sale - search",
  "Local services - map",
  "Dynamic search ads",
  "Product category - shoes",
  "Product category - bags",
  "Competitor conquesting",
  "Free shipping - shopping",
  "New arrival - shopping",
  "Remarketing - all visitors",
  "Remarketing - cart abandoners",
  "Mobile app installs",
  "Newsletter signups",
  "Demo requests - search",
  "Pricing page - search",
  "Support articles - search",
  "Seasonal gifts - broad",
  "Gift guide - shopping",
  "Loyalty program - search",
  "Webinar registration",
  "Case studies - search",
  "Trial signup - branded",
  "Trial signup - generic",
  "Local event - awareness",
  "Customer stories - display",
  "Retargeting - pricing",
  "Cross-sell - shopping",
  "Upsell - search partners",
  "Lookalike - high intent",
  "Video - product demo",
  "Video - testimonials",
] as const;

const META_CAMPAIGNS = [
  "Lookalike - warm leads",
  "Lookalike - customers",
  "Retargeting - cart abandoners",
  "Retargeting - product views",
  "Retargeting - pricing page",
  "Winter sale - feed",
  "Brand awareness - video",
  "Brand awareness - reach",
  "New arrival - carousel",
  "Free shipping - feed",
  "Product catalog - shoes",
  "Product catalog - bags",
  "Demo requests - lead form",
  "Webinar registration",
  "Newsletter signups",
  "Trial signup - instant form",
  "Customer stories - carousel",
  "Testimonials - video",
  "Gift guide - collection",
  "Loyalty program - feed",
  "Local event - awareness",
  "Seasonal gifts - dynamic",
  "Cross-sell - collection",
  "Upsell - feed",
  "Abandoned checkout - dynamic",
  "Mobile app installs",
  "Video - product demo",
  "Video - behind the scenes",
  "Awareness - broad audience",
  "Conversions - broad audience",
] as const;

function buildCampaign(
  provider: AdProvider,
  name: string,
  index: number,
): AdCampaign {
  const seed = index + (provider === "google" ? 3 : 41);
  const impressions = 14_000 + ((seed * 3_719) % 52_000);
  const clicks = Math.round(impressions * (0.018 + ((seed * 7) % 13) / 1_000));
  const ctr = (clicks / impressions) * 100;
  const cpc = 0.65 + ((seed * 13) % 90) / 100;
  const cost = Math.round(clicks * cpc * 100) / 100;
  const leads = Math.max(
    1,
    Math.round(clicks * (0.02 + ((seed * 5) % 9) / 1_000)),
  );
  const sales = Math.max(
    0,
    Math.round(leads * (0.12 + ((seed * 3) % 11) / 100)),
  );
  const averageRevenue = 45 + ((seed * 17) % 220);
  const revenue = sales * averageRevenue;
  const roi = cost > 0 ? ((revenue - cost) / cost) * 100 : 0;
  const status: CampaignStatus =
    index % 7 === 0 ? "Ended" : index % 5 === 0 ? "Paused" : "Active";

  return {
    id: `${provider}-${String(index + 1).padStart(3, "0")}`,
    name,
    status,
    day: index % SAMPLE_DAYS,
    impressions,
    clicks,
    cost,
    revenue,
    roi,
    cpc,
    ctr,
    sales,
    cps: sales > 0 ? cost / sales : 0,
    leads,
    cpl: cost / leads,
    averageRevenue,
  };
}

export const ADS_SAMPLE: Record<AdProvider, AdsSample> = {
  google: {
    campaigns: GOOGLE_CAMPAIGNS.map((name, index) =>
      buildCampaign("google", name, index),
    ),
    clicks: dailySeries(4, 980, 260),
    cost: dailySeries(7, 1_240, 340),
    conversions: dailySeries(11, 74, 24),
  },
  meta: {
    campaigns: META_CAMPAIGNS.map((name, index) =>
      buildCampaign("meta", name, index),
    ),
    clicks: dailySeries(13, 1_160, 310),
    cost: dailySeries(19, 980, 280),
    conversions: dailySeries(23, 62, 21),
  },
};

/** A date range expressed as "days before the fixed sample today". */
export function sampleDayWindow(
  from: string,
  to: string,
): { fromDay: number; toDay: number } {
  const fromDay = Math.min(
    SAMPLE_DAYS - 1,
    Math.max(0, daysBetween(from, SAMPLE_TODAY)),
  );
  const toDay = Math.min(
    SAMPLE_DAYS - 1,
    Math.max(0, daysBetween(to, SAMPLE_TODAY)),
  );
  return {
    fromDay: Math.min(fromDay, toDay),
    toDay: Math.max(fromDay, toDay),
  };
}

const ATTRIBUTION_BASE: Record<
  AttributionModel,
  Record<AttributionMetric, { seed: number; base: number; spread: number }>
> = {
  first: {
    revenue: { seed: 5, base: 1_720, spread: 460 },
    leads: { seed: 9, base: 42, spread: 12 },
    opportunities: { seed: 14, base: 9, spread: 4 },
  },
  last: {
    revenue: { seed: 17, base: 1_890, spread: 520 },
    leads: { seed: 21, base: 46, spread: 14 },
    opportunities: { seed: 29, base: 11, spread: 5 },
  },
};

const MONTH_LABELS = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"] as const;

/**
 * Attribution chart values. `revision` rotates the deterministic series so
 * the refresh control changes the sample without inventing live data.
 */
export function attributionSeries(
  model: AttributionModel,
  metric: AttributionMetric,
  granularity: AttributionGranularity,
  revision = 0,
): { values: number[]; labels: string[] } {
  const config = ATTRIBUTION_BASE[model][metric];
  const points = dailySeries(
    config.seed + revision,
    config.base,
    config.spread,
  );

  if (granularity === "day") {
    const recent = points.slice(-14);
    return {
      values: recent.map((point) => point.value),
      labels: recent.map((point) => point.label),
    };
  }

  if (granularity === "week") {
    const weeks = points.slice(-28);
    return {
      values: Array.from({ length: 4 }, (_, week) =>
        weeks
          .slice(week * 7, week * 7 + 7)
          .reduce((sum, point) => sum + point.value, 0),
      ),
      labels: ["Week 1", "Week 2", "Week 3", "Week 4"],
    };
  }

  const recent = points.slice(-24);
  return {
    values: MONTH_LABELS.map((_, month) =>
      recent
        .slice(month * 4, month * 4 + 4)
        .reduce((sum, point) => sum + point.value, 0),
    ),
    labels: [...MONTH_LABELS],
  };
}

export const ATTRIBUTION_KPIS: Record<
  AttributionModel,
  { revenueClosed: number; opportunitiesWon: number; totalLeads: number }
> = {
  first: { revenueClosed: 48_250, opportunitiesWon: 18, totalLeads: 126 },
  last: { revenueClosed: 52_900, opportunitiesWon: 21, totalLeads: 119 },
};

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value < 100 ? 2 : 0,
  }).format(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
    value,
  );
}

export function formatDecimal(value: number): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPercent(value: number): string {
  return `${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}%`;
}
