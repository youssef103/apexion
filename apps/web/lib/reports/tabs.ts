import type { LocationFeatureId } from "@systemcraft/shared";

/** The report tabs in display order, each with the flag that turns it on. */
export const REPORT_TABS = [
  { slug: "custom-reports", labelKey: "layout.custom", flag: "reportCustom" },
  {
    slug: "google-ads-report",
    labelKey: "ads.googleTitle",
    flag: "reportGoogleAds",
  },
  { slug: "meta-ads-report", labelKey: "ads.metaTitle", flag: "reportMetaAds" },
  {
    slug: "attribution-report",
    labelKey: "attribution.heading",
    flag: "reportAttribution",
  },
  { slug: "call-report", labelKey: "call.heading", flag: "reportCall" },
  { slug: "agent-report", labelKey: "agent.heading", flag: "reportAgent" },
  {
    slug: "appointment-report",
    labelKey: "appointment.heading",
    flag: "reportAppointment",
  },
  { slug: "local-marketing-audit", labelKey: "audit.heading", flag: "reports" },
] as const satisfies readonly {
  slug: string;
  labelKey: string;
  flag: LocationFeatureId;
}[];
