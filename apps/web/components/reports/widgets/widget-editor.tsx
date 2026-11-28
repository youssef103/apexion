"use client";

import { useTranslations } from "next-intl";

import { Button } from "@systemcraft/design-system/ui/button";
import { Input } from "@systemcraft/design-system/ui/input";
import { Label } from "@systemcraft/design-system/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/ui/sheet";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/ui/tabs";
import {
  ChartBarIcon,
  ChartLineIcon,
  ChartPieIcon,
  FilterIcon,
  GaugeIcon,
  HashIcon,
  ImageIcon,
  PlusIcon,
  TableIcon,
  Trash2Icon,
  TypeIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import {
  THEME_OPTIONS,
  WIDGET_TYPE_OPTIONS,
  widgetDefinition,
} from "@/lib/reports/catalog";
import type {
  ReportFilter,
  ReportWidget,
  WidgetConfig,
  WidgetThemeName,
  WidgetType,
} from "@/lib/reports/types";
import { cn } from "@/lib/utils";

export type WidgetEditorProps = {
  widget: ReportWidget;
  onChange: (widget: ReportWidget) => void;
  onSave: () => void;
  onClose: () => void;
};

const typeIcons: Record<WidgetType, typeof HashIcon> = {
  numeric: HashIcon,
  bar: ChartBarIcon,
  line: ChartLineIcon,
  donut: ChartPieIcon,
  table: TableIcon,
  text: TypeIcon,
  image: ImageIcon,
  funnel: FilterIcon,
  gauge: GaugeIcon,
};

const getDateProperties = (t: (key: string) => string) => [
  { value: "createdAt", label: t("widget.createdDate") },
  { value: "updatedAt", label: t("widget.updatedDate") },
  { value: "start", label: t("widget.appointmentStart") },
  { value: "dueAt", label: t("widget.taskDue") },
];

const getDateRanges = (t: (key: string) => string) => [
  { value: "default", label: t("widget.useReportRange") },
  { value: "today", label: t("common.today") },
  { value: "last7", label: t("common.last7Days") },
  { value: "last30", label: t("common.last30Days") },
  { value: "custom", label: t("common.customRange") },
];

const getComparisonRanges = (t: (key: string) => string) => [
  { value: "none", label: t("common.none") },
  { value: "previous-period", label: t("common.previousPeriod") },
  { value: "previous-year", label: t("common.previousYear") },
];

const getFilterFields = (t: (key: string) => string) => [
  { value: "createdAt", label: t("widget.createdDate") },
  { value: "source", label: t("widget.sourceField") },
  { value: "status", label: t("common.status") },
  { value: "type", label: t("common.type") },
];

const getFilterOperators = (t: (key: string) => string) => [
  { value: "is", label: t("widget.is") },
  { value: "is_not", label: t("widget.isNot") },
  { value: "contains", label: t("widget.contains") },
  { value: "greater_than", label: t("widget.isAfter") },
  { value: "less_than", label: t("widget.isBefore") },
];

const getSourceItems = (t: (key: string) => string) => [
  { value: "local", label: t("widget.localData") },
  { value: "none", label: t("widget.noDataSource") },
];

const getAggregationItems = (t: (key: string) => string) => [
  { value: "count", label: t("common.count") },
  { value: "sum", label: t("common.sum") },
  { value: "average", label: t("common.average") },
  { value: "minimum", label: t("common.minimum") },
  { value: "maximum", label: t("common.maximum") },
];

const getFormatItems = (t: (key: string) => string) => [
  { value: "number", label: t("common.number") },
  { value: "currency", label: t("common.currency") },
  { value: "percent", label: t("common.percent") },
];

function cloneWidget(widget: ReportWidget): ReportWidget {
  return {
    ...widget,
    config: { ...widget.config },
    filters: widget.filters.map((filter) => ({ ...filter })),
  };
}

/** Stable comparison so key order does not mark a widget as changed. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

/** Configure, condition and theme settings for one report widget. */
export function WidgetEditor({
  widget,
  onChange,
  onSave,
  onClose,
}: WidgetEditorProps) {
  const t = useTranslations("reports");
  const dateProperties = getDateProperties(t);
  const dateRanges = getDateRanges(t);
  const comparisonRanges = getComparisonRanges(t);
  const filterFields = getFilterFields(t);
  const filterOperators = getFilterOperators(t);
  const sourceItems = getSourceItems(t);
  const aggregationItems = getAggregationItems(t);
  const formatItems = getFormatItems(t);
  const [editing, setEditing] = useState(() => ({
    id: widget.id,
    widget: cloneWidget(widget),
    baseline: canonical(widget),
  }));
  const [tab, setTab] = useState("configure");
  const [advanced, setAdvanced] = useState(false);

  if (editing.id !== widget.id) {
    setEditing({
      id: widget.id,
      widget: cloneWidget(widget),
      baseline: canonical(widget),
    });
  }

  const draft = editing.widget;
  const dirty = canonical(draft) !== editing.baseline;
  const definition = widgetDefinition(draft.key);

  function update(next: ReportWidget) {
    setEditing({ ...editing, widget: next });
  }

  function saveWidget() {
    onChange(draft);
    setEditing((current) => ({ ...current, baseline: canonical(draft) }));
    onSave();
  }

  function patchConfig(patch: Partial<WidgetConfig>) {
    update({ ...draft, config: { ...draft.config, ...patch } });
  }

  function patchFilter(index: number, patch: Partial<ReportFilter>) {
    update({
      ...draft,
      filters: draft.filters.map((filter, position) =>
        position === index ? { ...filter, ...patch } : filter,
      ),
    });
  }

  function addFilter() {
    update({
      ...draft,
      filters: [
        ...draft.filters,
        { field: "source", operator: t("widget.is"), value: "" },
      ],
    });
  }

  function removeFilter(index: number) {
    update({
      ...draft,
      filters: draft.filters.filter((_, position) => position !== index),
    });
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full gap-0 p-0 sm:max-w-lg"
        showCloseButton
      >
        <SheetHeader className="border-b px-5 py-4 pe-12">
          <SheetTitle>
            {draft.title || definition?.label || t("common.widget")}
          </SheetTitle>
          <SheetDescription>
            {definition?.description ?? t("widget.editorDescription")}
          </SheetDescription>
        </SheetHeader>

        <Tabs
          value={tab}
          onValueChange={(value) => setTab(String(value))}
          className="flex min-h-0 flex-1 flex-col"
        >
          <TabsList className="mx-5 mt-3">
            <TabsTrigger value="configure">{t("common.configure")}</TabsTrigger>
            <TabsTrigger value="conditions">
              {t("common.conditions")}
            </TabsTrigger>
            <TabsTrigger value="themes">{t("common.themes")}</TabsTrigger>
          </TabsList>

          <TabsContent
            value="configure"
            className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4"
          >
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">
                {t("widget.visualization")}
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {WIDGET_TYPE_OPTIONS.map((option) => {
                  const Icon = typeIcons[option.type];
                  return (
                    <Button
                      key={option.type}
                      type="button"
                      size="icon-sm"
                      variant={
                        draft.type === option.type ? "secondary" : "outline"
                      }
                      title={option.label}
                      aria-label={option.label}
                      aria-pressed={draft.type === option.type}
                      onClick={() => update({ ...draft, type: option.type })}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                    </Button>
                  );
                })}
              </div>
            </div>

            <Field label={t("common.title")}>
              <Input
                value={draft.title}
                onChange={(event) =>
                  update({ ...draft, title: event.target.value })
                }
                placeholder={t("widget.giveTitle")}
              />
            </Field>

            <Field label={t("widget.dataSource")}>
              <Select
                value={
                  typeof draft.config.source === "string"
                    ? draft.config.source
                    : "local"
                }
                items={sourceItems}
                onValueChange={(value) =>
                  patchConfig({ source: String(value) })
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="local">{t("widget.localData")}</SelectItem>
                  <SelectItem value="none">
                    {t("widget.noDataSource")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>

            <Field label={t("widget.metric")}>
              <Select
                value={
                  typeof draft.config.metric === "string"
                    ? draft.config.metric
                    : draft.key
                }
                items={[
                  { value: draft.key, label: definition?.label ?? draft.key },
                  { value: "custom", label: t("widget.customMetric") },
                ]}
                onValueChange={(value) =>
                  patchConfig({ metric: String(value) })
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={draft.key}>
                    {definition?.label ?? draft.key}
                  </SelectItem>
                  <SelectItem value="custom">
                    {t("widget.customMetric")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("widget.aggregation")}>
                <Select
                  value={
                    typeof draft.config.aggregation === "string"
                      ? draft.config.aggregation
                      : "count"
                  }
                  items={aggregationItems}
                  onValueChange={(value) =>
                    patchConfig({ aggregation: String(value) })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="count">{t("common.count")}</SelectItem>
                    <SelectItem value="sum">{t("common.sum")}</SelectItem>
                    <SelectItem value="average">
                      {t("common.average")}
                    </SelectItem>
                    <SelectItem value="minimum">
                      {t("common.minimum")}
                    </SelectItem>
                    <SelectItem value="maximum">
                      {t("common.maximum")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label={t("widget.numberFormat")}>
                <Select
                  value={
                    typeof draft.config.format === "string"
                      ? draft.config.format
                      : "number"
                  }
                  items={formatItems}
                  onValueChange={(value) =>
                    patchConfig({ format: String(value) })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="number">{t("common.number")}</SelectItem>
                    <SelectItem value="currency">
                      {t("common.currency")}
                    </SelectItem>
                    <SelectItem value="percent">
                      {t("common.percent")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div className="rounded-lg border">
              <button
                type="button"
                className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-medium"
                aria-expanded={advanced}
                onClick={() => setAdvanced((current) => !current)}
              >
                {t("common.advancedSettings")}
                <span className="text-xs text-muted-foreground">
                  {advanced ? t("common.hide") : t("common.show")}
                </span>
              </button>
              {advanced ? (
                <div className="space-y-4 border-t px-3 py-4">
                  <Field label={t("widget.dateProperty")}>
                    <Select
                      value={
                        typeof draft.config.dateProperty === "string"
                          ? draft.config.dateProperty
                          : "createdAt"
                      }
                      items={dateProperties}
                      onValueChange={(value) =>
                        patchConfig({ dateProperty: String(value) })
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {dateProperties.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label={t("widget.dateRangeOverride")}>
                    <Select
                      value={
                        typeof draft.config.dateRangeOverride === "string"
                          ? draft.config.dateRangeOverride
                          : "default"
                      }
                      items={dateRanges}
                      onValueChange={(value) =>
                        patchConfig({ dateRangeOverride: String(value) })
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {dateRanges.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={t("widget.startDate")}>
                      <Input
                        type="date"
                        value={
                          typeof draft.config.startDate === "string"
                            ? draft.config.startDate
                            : ""
                        }
                        onChange={(event) =>
                          patchConfig({ startDate: event.target.value })
                        }
                      />
                    </Field>
                    <Field label={t("widget.endDate")}>
                      <Input
                        type="date"
                        value={
                          typeof draft.config.endDate === "string"
                            ? draft.config.endDate
                            : ""
                        }
                        onChange={(event) =>
                          patchConfig({ endDate: event.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <Field label={t("widget.comparisonRange")}>
                    <Select
                      value={
                        typeof draft.config.comparisonDateRange === "string"
                          ? draft.config.comparisonDateRange
                          : "none"
                      }
                      items={comparisonRanges}
                      onValueChange={(value) =>
                        patchConfig({ comparisonDateRange: String(value) })
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {comparisonRanges.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              ) : null}
            </div>
          </TabsContent>

          <TabsContent
            value="conditions"
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4"
          >
            <p className="text-xs text-muted-foreground">
              {t("widget.filtersHint")}
            </p>
            {draft.filters.map((filter, index) => (
              <div
                key={index}
                className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2 rounded-lg border p-2"
              >
                <Field label={t("common.field")}>
                  <Select
                    value={
                      typeof filter.field === "string" ? filter.field : "source"
                    }
                    items={filterFields}
                    onValueChange={(value) =>
                      patchFilter(index, { field: String(value) })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {filterFields.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t("common.operator")}>
                  <Select
                    value={
                      typeof filter.operator === "string"
                        ? filter.operator
                        : t("widget.is")
                    }
                    items={filterOperators}
                    onValueChange={(value) =>
                      patchFilter(index, { operator: String(value) })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {filterOperators.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t("common.value")}>
                  <Input
                    value={
                      filter.value === null || filter.value === undefined
                        ? ""
                        : String(filter.value)
                    }
                    onChange={(event) =>
                      patchFilter(index, { value: event.target.value })
                    }
                    placeholder={t("common.value")}
                  />
                </Field>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Remove filter ${index + 1}`}
                  onClick={() => removeFilter(index)}
                >
                  <Trash2Icon className="size-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" onClick={addFilter}>
              <PlusIcon className="size-4" aria-hidden="true" />
              {t("widget.addFilter")}
            </Button>
          </TabsContent>

          <TabsContent
            value="themes"
            className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4"
          >
            <p className="text-xs text-muted-foreground">
              {t("widget.themesHint")}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map((option) => (
                <button
                  key={option.name}
                  type="button"
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent/50",
                    draft.theme === option.name &&
                      "border-primary bg-primary/5",
                  )}
                  aria-pressed={draft.theme === option.name}
                  onClick={() =>
                    update({
                      ...draft,
                      theme: option.name as WidgetThemeName,
                    })
                  }
                >
                  <span
                    className="size-4 shrink-0 rounded-full border"
                    style={{ backgroundColor: option.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{option.label}</span>
                </button>
              ))}
            </div>
            {draft.theme === "custom" ? (
              <Field label={t("widget.customColor")}>
                <div className="flex items-center gap-2">
                  <Input
                    type="color"
                    className="w-12 p-1"
                    value={
                      typeof draft.config.customColor === "string" &&
                      /^#[0-9a-fA-F]{6}$/.test(draft.config.customColor)
                        ? draft.config.customColor
                        : "#2563eb"
                    }
                    onChange={(event) =>
                      patchConfig({ customColor: event.target.value })
                    }
                    aria-label={t("widget.customColor")}
                  />
                  <span className="text-xs text-muted-foreground">
                    {t("widget.customColorHint")}
                  </span>
                </div>
              </Field>
            ) : null}
          </TabsContent>
        </Tabs>

        <SheetFooter className="flex-row items-center justify-between gap-2 border-t px-5 py-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            <XIcon className="size-4" aria-hidden="true" />
            {t("common.cancel")}
          </Button>
          <Button type="button" disabled={!dirty} onClick={saveWidget}>
            {t("widget.saveWidget")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
