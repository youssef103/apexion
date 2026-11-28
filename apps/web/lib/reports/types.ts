/**
 * Types for the report widget engine. Widgets and results come straight from
 * the shared schemas, so the builder shell can pass them through unchanged.
 */
import type {
  ReportDataResult as SharedReportDataResult,
  Widget as SharedWidget,
} from "@systemcraft/shared";

export type WidgetType = SharedWidget["type"];

export type WidgetThemeName =
  | "none"
  | "blue"
  | "green"
  | "purple"
  | "pink"
  | "orange"
  | "yellow"
  | "lightBlue"
  | "custom";

export type ReportDataPoint = Extract<
  SharedReportDataResult,
  { kind: "series" }
>["points"][number];
export type ReportDataSegment = Extract<
  SharedReportDataResult,
  { kind: "breakdown" }
>["segments"][number];
export type ReportDataColumn = string;

/** The four result kinds the report data pipeline produces. */
export type ReportDataResult = SharedReportDataResult;

export type WidgetConfig = {
  metric?: string;
  aggregation?: string;
  format?: "number" | "currency" | "percent" | string;
  visualization?: WidgetType;
  text?: string;
  src?: string;
  alt?: string;
  dateProperty?: string;
  dateRangeOverride?: string;
  startDate?: string;
  endDate?: string;
  comparisonDateRange?: string;
  customColor?: string;
  [key: string]: unknown;
};

export type ReportFilter = SharedWidget["filters"][number];

export type ReportWidget = SharedWidget;

/** One row of the widget catalog shown in the picker. */
export type WidgetCatalogItem = {
  key: string;
  label: string;
  description: string;
  /** True when the widget computes from data already in the workspace. */
  available?: boolean;
};

export type WidgetCategory = {
  name: string;
  count: number;
  widgets: readonly WidgetCatalogItem[];
};

/** A catalog entry plus the metadata the renderer/editor need. */
export type WidgetDefinition = WidgetCatalogItem & {
  category: string;
  type: WidgetType;
  available: boolean;
};

/** The result of aggregating a widget's metric from local data. */
export type WidgetComputation = ReportDataResult | null;
