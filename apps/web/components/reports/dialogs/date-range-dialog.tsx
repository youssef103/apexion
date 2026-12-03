"use client";

import { useTranslations } from "next-intl";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import type { DateRangeConfig } from "@systemcraft/shared";
import { cn } from "@/lib/utils";

const getPresets = (t: (key: string) => string) =>
  [
    { value: "last7", label: t("common.last7Days"), days: 7 },
    { value: "last30", label: t("common.last30Days"), days: 30 },
    { value: "last90", label: t("common.last90Days"), days: 90 },
    { value: "custom", label: t("common.customRange"), days: null },
  ] as const;

const getComparisons = (t: (key: string) => string) =>
  [
    { value: "none", label: t("common.noComparison") },
    { value: "previousPeriod", label: t("common.previousPeriod") },
    { value: "previousYear", label: t("common.previousYear") },
  ] as const;

function iso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function boundsFor(
  preset: string,
  presets: readonly { value: string; days: number | null }[],
): { from: string; to: string } {
  const days = presets.find((item) => item.value === preset)?.days ?? 30;
  const today = new Date();
  const from = new Date(today);
  from.setDate(today.getDate() - days + 1);
  return { from: iso(from), to: iso(today) };
}

function monthDays(view: Date): (Date | null)[] {
  const year = view.getFullYear();
  const month = view.getMonth();
  const offset = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  return [
    ...Array.from({ length: offset }, () => null),
    ...Array.from(
      { length: count },
      (_, index) => new Date(year, month, index + 1),
    ),
  ];
}

const getWeekdays = (t: (key: string) => string) =>
  [
    t("common.weekdaySu"),
    t("common.weekdayMo"),
    t("common.weekdayTu"),
    t("common.weekdayWe"),
    t("common.weekdayTh"),
    t("common.weekdayFr"),
    t("common.weekdaySa"),
  ] as const;

function Month({
  view,
  start,
  end,
  onPick,
  weekdays,
}: {
  view: Date;
  start: string | null;
  end: string | null;
  onPick: (value: string) => void;
  weekdays: readonly string[];
}) {
  return (
    <div className="flex-1">
      <p className="mb-2 text-center text-sm font-medium">
        {view.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
      </p>
      <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
        {weekdays.map((day) => (
          <span key={day} className="py-1 text-muted-foreground">
            {day}
          </span>
        ))}
        {monthDays(view).map((date, index) => {
          if (!date) return <span key={`blank-${index}`} />;
          const value = iso(date);
          const selected = value === start || value === end;
          const inRange = !!start && !!end && value > start && value < end;
          return (
            <button
              key={value}
              type="button"
              aria-label={date.toDateString()}
              aria-pressed={selected}
              onClick={() => onPick(value)}
              className={cn(
                "size-8 rounded-md text-sm tabular-nums transition-colors hover:bg-accent",
                inRange && "bg-primary/10",
                selected &&
                  "bg-primary text-primary-foreground hover:bg-primary",
              )}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DateRangeDialog({
  open,
  onOpenChange,
  value,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: DateRangeConfig;
  onApply: (next: DateRangeConfig) => void;
}) {
  const t = useTranslations("reports");
  const PRESETS = getPresets(t);
  const COMPARISONS = getComparisons(t);
  const WEEKDAYS = getWeekdays(t);
  const [preset, setPreset] = useState<DateRangeConfig["preset"]>(value.preset);
  const [from, setFrom] = useState(value.from ?? "");
  const [to, setTo] = useState(value.to ?? "");
  const [comparison, setComparison] = useState(value.comparison);
  const [view, setView] = useState(() => {
    const base = value.from ? new Date(`${value.from}T00:00:00`) : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  function reset() {
    setPreset(value.preset);
    setFrom(value.from ?? "");
    setTo(value.to ?? "");
    setComparison(value.comparison);
    const base = value.from ? new Date(`${value.from}T00:00:00`) : new Date();
    setView(new Date(base.getFullYear(), base.getMonth(), 1));
  }

  function choosePreset(next: string) {
    const resolved = PRESETS.some((item) => item.value === next)
      ? (next as DateRangeConfig["preset"])
      : "custom";
    setPreset(resolved);
    if (resolved === "custom") return;
    const bounds = boundsFor(resolved, PRESETS);
    setFrom(bounds.from);
    setTo(bounds.to);
  }

  function pickDay(day: string) {
    setPreset("custom");
    if (!from || to || day < from) {
      setFrom(day);
      setTo("");
      return;
    }
    setTo(day);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-2xl gap-5">
        <DialogHeader>
          <DialogTitle>{t("dialog.dateRangeTitle")}</DialogTitle>
          <DialogDescription>
            {t("dialog.dateRangeDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-end gap-3">
          <Field className="min-w-40 flex-1">
            <FieldLabel htmlFor="daterangedialog-preset">
              {t("dialog.preset")}
            </FieldLabel>
            <Select
              value={preset}
              items={PRESETS.map((item) => ({
                value: item.value,
                label: item.label,
              }))}
              onValueChange={(next) => choosePreset(next ?? "custom")}
            >
              <SelectTrigger id="daterangedialog-preset" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRESETS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field className="min-w-36 flex-1">
            <FieldLabel htmlFor="report-range-start">
              {t("common.start")}
            </FieldLabel>
            <Input
              id="report-range-start"
              type="date"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                setPreset("custom");
              }}
            />
          </Field>
          <Field className="min-w-36 flex-1">
            <FieldLabel htmlFor="report-range-end">
              {t("common.end")}
            </FieldLabel>
            <Input
              id="report-range-end"
              type="date"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                setPreset("custom");
              }}
            />
          </Field>
        </div>

        <div className="flex items-start gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("dialog.previousMonth")}
            onClick={() =>
              setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))
            }
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <Month
            view={view}
            start={from || null}
            end={to || null}
            onPick={pickDay}
            weekdays={WEEKDAYS}
          />
          <Month
            view={new Date(view.getFullYear(), view.getMonth() + 1, 1)}
            start={from || null}
            end={to || null}
            onPick={pickDay}
            weekdays={WEEKDAYS}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("dialog.nextMonth")}
            onClick={() =>
              setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))
            }
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>

        <Field className="max-w-72">
          <FieldLabel>{t("dialog.compareWith")}</FieldLabel>
          <Select
            value={comparison}
            items={COMPARISONS.map((item) => ({
              value: item.value,
              label: item.label,
            }))}
            onValueChange={(next) =>
              setComparison(
                COMPARISONS.some((item) => item.value === next)
                  ? (next as DateRangeConfig["comparison"])
                  : "none",
              )
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COMPARISONS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => {
              const bounds =
                from && to
                  ? { from, to }
                  : boundsFor(preset === "custom" ? "last30" : preset, PRESETS);
              onApply({ preset, from: bounds.from, to: bounds.to, comparison });
              onOpenChange(false);
            }}
          >
            {t("common.apply")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
