"use client";

import { useTranslations } from "next-intl";

import type { ReactNode } from "react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTrigger,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  TableHead,
} from "@systemcraft/design-system/components";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  CalendarDaysIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
  MessageSquareTextIcon,
  SearchIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isoDateDaysAgo, SAMPLE_TODAY } from "./sample-data";

// ---------------------------------------------------------------------------
// Tables

export type SortState = { columnId: string; direction: "asc" | "desc" } | null;

export type ReportColumn<T> = {
  id: string;
  label: string;
  sortable?: boolean;
  numeric?: boolean;
  value: (row: T) => string | number;
  render?: (row: T) => ReactNode;
};

export function toggleSort(current: SortState, columnId: string): SortState {
  if (!current || current.columnId !== columnId) {
    return { columnId, direction: "asc" };
  }
  if (current.direction === "asc") {
    return { columnId, direction: "desc" };
  }
  return null;
}

export function sortRows<T>(
  rows: readonly T[],
  columns: readonly ReportColumn<T>[],
  sort: SortState,
): T[] {
  const column = sort
    ? columns.find((entry) => entry.id === sort.columnId)
    : null;
  if (!sort || !column) return [...rows];
  const direction = sort.direction === "asc" ? 1 : -1;
  return [...rows].sort((left, right) => {
    const a = column.value(left);
    const b = column.value(right);
    if (typeof a === "number" && typeof b === "number") {
      return (a - b) * direction;
    }
    return (
      String(a).localeCompare(String(b), undefined, {
        numeric: true,
        sensitivity: "base",
      }) * direction
    );
  });
}

export function SortableHeader({
  label,
  columnId,
  sort,
  onSort,
  numeric,
  className,
}: {
  label: string;
  columnId: string;
  sort: SortState;
  onSort: (columnId: string) => void;
  numeric?: boolean;
  className?: string;
}) {
  const active = sort?.columnId === columnId ? sort.direction : null;
  return (
    <TableHead
      aria-sort={
        active ? (active === "asc" ? "ascending" : "descending") : "none"
      }
      className={cn(numeric && "text-end", className)}
    >
      <button
        type="button"
        onClick={() => onSort(columnId)}
        className={cn(
          "inline-flex items-center gap-1 rounded text-sm font-medium outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50",
          numeric && "w-full justify-end",
        )}
      >
        {label}
        {active === "asc" ? (
          <ArrowUpIcon className="size-3.5" aria-hidden="true" />
        ) : active === "desc" ? (
          <ArrowDownIcon className="size-3.5" aria-hidden="true" />
        ) : (
          <ArrowUpDownIcon className="size-3.5 opacity-50" aria-hidden="true" />
        )}
      </button>
    </TableHead>
  );
}

export function ReportSearch({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
}) {
  const t = useTranslations("reports");
  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      <SearchIcon
        aria-hidden="true"
        className="absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        aria-label={label ?? t("common.search")}
        placeholder={placeholder ?? t("table.typeToSearch")}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="ps-8"
      />
    </div>
  );
}

export function ReportPagination({
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [15, 25, 50],
  noun,
}: {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: readonly number[];
  noun?: string;
}) {
  const t = useTranslations("reports");
  const resolvedNoun = noun ?? t("common.results");
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2.5 text-sm">
      <p className="text-muted-foreground">
        Showing{" "}
        <span className="font-medium text-foreground tabular-nums">
          {first}-{last}
        </span>{" "}
        of{" "}
        <span className="font-medium text-foreground tabular-nums">
          {total}
        </span>{" "}
        {resolvedNoun}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {onPageSizeChange ? (
          <Select
            value={String(pageSize)}
            items={pageSizeOptions.map((option) => ({
              value: String(option),
              label: `${option} per page`,
            }))}
            onValueChange={(value) => {
              if (value !== null) onPageSizeChange(Number(value));
            }}
          >
            <SelectTrigger size="sm" aria-label={t("common.rowsPerPage")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pageSizeOptions.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option} per page
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("table.firstPage")}
            disabled={page <= 1}
            onClick={() => onPageChange(1)}
          >
            <ChevronsLeftIcon />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("table.previousPage")}
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeftIcon />
          </Button>
          <Select
            value={String(page)}
            items={Array.from({ length: pageCount }, (_, index) => ({
              value: String(index + 1),
              label: `Page ${index + 1}`,
            }))}
            onValueChange={(value) => {
              if (value !== null) onPageChange(Number(value));
            }}
          >
            <SelectTrigger
              size="sm"
              className="w-20"
              aria-label={t("common.page")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: pageCount }, (_, index) => (
                <SelectItem key={index + 1} value={String(index + 1)}>
                  Page {index + 1}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("table.nextPage")}
            disabled={page >= pageCount}
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRightIcon />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("table.lastPage")}
            disabled={page >= pageCount}
            onClick={() => onPageChange(pageCount)}
          >
            <ChevronsRightIcon />
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared controls

export function ColumnsMenu({
  columns,
  visibleIds,
  onChange,
  label,
}: {
  columns: readonly { id: string; label: string }[];
  visibleIds: readonly string[];
  onChange: (ids: string[]) => void;
  label?: string;
}) {
  const t = useTranslations("reports");
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" className="gap-1.5">
            <SlidersHorizontalIcon className="size-3.5" />{" "}
            {label ?? t("common.columns")}
          </Button>
        }
      />
      <PopoverContent align="end" className="w-60 gap-3">
        <ColumnsMenuBody
          columns={columns}
          visibleIds={visibleIds}
          onChange={onChange}
          t={t}
        />
      </PopoverContent>
    </Popover>
  );
}

function ColumnsMenuBody({
  columns,
  visibleIds,
  onChange,
  t,
}: {
  columns: readonly { id: string; label: string }[];
  visibleIds: readonly string[];
  onChange: (ids: string[]) => void;
  t: (key: string) => string;
}) {
  const [draft, setDraft] = useState<ReadonlySet<string>>(
    () => new Set(visibleIds),
  );
  const toggle = (id: string, checked: boolean) => {
    setDraft((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  return (
    <>
      <p className="text-sm font-medium">{t("table.visibleColumns")}</p>
      <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
        {columns.map((column) => (
          <label
            key={column.id}
            className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted/60"
          >
            <Checkbox
              checked={draft.has(column.id)}
              onCheckedChange={(checked) => toggle(column.id, checked === true)}
            />
            {column.label}
          </label>
        ))}
      </div>
      <div className="flex items-center justify-between border-t pt-2.5">
        <Button variant="ghost" size="sm" onClick={() => setDraft(new Set())}>
          {t("common.clear")}
        </Button>
        <Button
          size="sm"
          onClick={() =>
            onChange(columns.filter((c) => draft.has(c.id)).map((c) => c.id))
          }
        >
          {t("common.apply")}
        </Button>
      </div>
    </>
  );
}

export type DateRange = { from: string; to: string };

const getDatePresets = (t: (key: string) => string) =>
  [
    { id: "custom", label: t("common.custom") },
    { id: "today", label: t("common.today") },
    { id: "yesterday", label: t("common.yesterday") },
    { id: "last7", label: t("common.last7Days") },
    { id: "last30", label: t("common.last30Days") },
    { id: "thisMonth", label: t("common.thisMonth") },
    { id: "lastMonth", label: t("common.lastMonth") },
  ] as const;

function presetRange(id: string): DateRange {
  const [year, month] = SAMPLE_TODAY.split("-").map(Number);
  const previousMonth = new Date(Date.UTC(year, month - 2, 1));
  const lastOfPrevious = new Date(Date.UTC(year, month - 1, 0));
  switch (id) {
    case "today":
      return { from: SAMPLE_TODAY, to: SAMPLE_TODAY };
    case "yesterday":
      return { from: isoDateDaysAgo(1), to: isoDateDaysAgo(1) };
    case "last7":
      return { from: isoDateDaysAgo(6), to: SAMPLE_TODAY };
    case "last30":
      return { from: isoDateDaysAgo(29), to: SAMPLE_TODAY };
    case "thisMonth":
      return { from: `${SAMPLE_TODAY.slice(0, 7)}-01`, to: SAMPLE_TODAY };
    case "lastMonth":
      return {
        from: previousMonth.toISOString().slice(0, 10),
        to: lastOfPrevious.toISOString().slice(0, 10),
      };
    default:
      return { from: isoDateDaysAgo(29), to: SAMPLE_TODAY };
  }
}

export function DateRangePicker({
  value,
  onChange,
}: {
  value: DateRange;
  onChange: (range: DateRange) => void;
}) {
  const t = useTranslations("reports");
  const DATE_PRESETS = getDatePresets(t);
  const [preset, setPreset] = useState("last30");
  const [draft, setDraft] = useState<DateRange>(value);
  const label =
    value.from === value.to ? value.from : `${value.from} – ${value.to}`;

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) {
          setDraft(value);
          setPreset("custom");
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button variant="outline" className="gap-1.5">
            <CalendarDaysIcon className="size-3.5" /> {label}
          </Button>
        }
      />
      <PopoverContent align="end" className="w-72 gap-3">
        <p className="text-sm font-medium">{t("dialog.dateRangeTitle")}</p>
        <Select
          value={preset}
          items={DATE_PRESETS.map((entry) => ({
            value: entry.id,
            label: entry.label,
          }))}
          onValueChange={(next) => {
            if (next === null) return;
            setPreset(next);
            if (next !== "custom") setDraft(presetRange(next));
          }}
        >
          <SelectTrigger
            aria-label={t("table.dateRangePreset")}
            className="w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DATE_PRESETS.map((entry) => (
              <SelectItem key={entry.id} value={entry.id}>
                {entry.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("common.from")}
          <Input
            type="date"
            value={draft.from}
            onChange={(event) => {
              setPreset("custom");
              setDraft((current) => ({ ...current, from: event.target.value }));
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("common.to")}
          <Input
            type="date"
            value={draft.to}
            onChange={(event) => {
              setPreset("custom");
              setDraft((current) => ({ ...current, to: event.target.value }));
            }}
          />
        </label>
        <Button
          size="sm"
          className="self-end"
          onClick={() => {
            onChange({
              from: draft.from || SAMPLE_TODAY,
              to: draft.to || SAMPLE_TODAY,
            });
          }}
        >
          {t("common.apply")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

export function SampleDataNotice({
  provider,
  description,
}: {
  provider: string;
  description?: string;
}) {
  const t = useTranslations("reports");
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
      <Badge
        variant="outline"
        className="border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
      >
        {t("common.sampleData")}
      </Badge>
      <p className="min-w-0 flex-1">
        {description ??
          `This ${provider} report uses clearly labeled sample data. No ${provider} account is connected.`}
      </p>
      <Dialog>
        <DialogTrigger
          render={
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0 text-amber-900 dark:text-amber-200"
            />
          }
        >
          {t("table.clickHere")}
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("table.aboutSampleCurly")}</DialogTitle>
            <DialogDescription>
              {provider} reporting is not connected in this workspace. The
              numbers and campaigns shown here are generated locally from a
              fixed, deterministic sample so the report can be explored without
              calling any external service.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline">{t("common.gotIt")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function FeedbackButton({ report }: { report: string }) {
  const t = useTranslations("reports");
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <MessageSquareTextIcon className="size-3.5" />{" "}
        {t("table.submitFeedback")}
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("table.feedbackTitle")}</DialogTitle>
          <DialogDescription>
            Feedback for the {report} isn&apos;t being collected yet.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ReportCard({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("min-w-0", className)}>
      <div className="flex items-center justify-between gap-2 px-4 pt-4">
        <span className="text-sm font-medium text-muted-foreground">
          {title}
        </span>
        {action}
      </div>
      <CardContent className="pt-2">{children}</CardContent>
    </Card>
  );
}
