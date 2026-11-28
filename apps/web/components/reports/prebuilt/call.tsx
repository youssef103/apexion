"use client";

import { useTranslations } from "next-intl";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarDaysIcon,
  FilterIcon,
  InfoIcon,
  Maximize2Icon,
  Minimize2Icon,
  RefreshCwIcon,
} from "lucide-react";
import {
  Button,
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import type { Call, CallStatus } from "@systemcraft/shared";
import {
  DonutChart,
  HorizontalBars,
} from "@/components/dashboard/dashboard-charts";
import { orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";

type Direction = "inbound" | "outbound";
type RangePreset = "today" | "7d" | "30d" | "all" | "custom";
type StatusFilter = CallStatus | "all";
type ModeFilter = "web" | "phone" | "all";
type ContactPick = "first" | "last";

const CALLS_LIMIT = 200;
const STATUS_ORDER: readonly CallStatus[] = [
  "completed",
  "failed",
  "ringing",
  "active",
];
const getStatusLabel = (
  t: (key: string) => string,
): Record<CallStatus, string> => ({
  completed: t("call.completed"),
  failed: t("agent.failed"),
  ringing: t("call.ringing"),
  active: t("ads.active"),
});
const STATUS_COLOR: Record<CallStatus, string> = {
  completed: "#16a34a",
  failed: "#ef4444",
  ringing: "#f59e0b",
  active: "#2563eb",
};
const getRangeLabel = (
  t: (key: string) => string,
): Record<RangePreset, string> => ({
  today: t("common.today"),
  "7d": t("common.last7Days"),
  "30d": t("common.last30Days"),
  all: t("common.allTime"),
  custom: t("common.customRange"),
});
const getModeLabel = (
  t: (key: string) => string,
): Record<"web" | "phone", string> => ({
  web: t("call.webCall"),
  phone: t("call.phoneCall"),
});

function localDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function boundsFor(
  preset: RangePreset,
  from: string,
  to: string,
): { from: string; to: string } {
  if (preset === "custom") return { from, to };
  if (preset === "all") return { from: "", to: "" };
  const today = localDay(new Date());
  if (preset === "today") return { from: today, to: today };
  const start = new Date();
  start.setDate(start.getDate() - (preset === "7d" ? 6 : 29));
  return { from: localDay(start), to: today };
}

function counterpart(call: Call, direction: Direction): string {
  return direction === "inbound" ? call.fromNumber : call.toNumber;
}

function statusSegments(
  calls: readonly Call[],
  statusLabel: Record<CallStatus, string>,
) {
  return STATUS_ORDER.map((status) => ({
    label: statusLabel[status],
    value: calls.filter((call) => call.status === status).length,
    color: STATUS_COLOR[status],
  }));
}

function durationLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) return rest > 0 ? `${minutes}m ${rest}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder > 0 ? `${hours}h ${remainder}m` : `${hours}h`;
}

/** Calls saved in this workspace, with GHL's call-report controls. */
export function CallReport() {
  const t = useTranslations("reports");
  const STATUS_LABEL = getStatusLabel(t);
  const RANGE_LABEL = getRangeLabel(t);
  const MODE_LABEL = getModeLabel(t);
  const callsQuery = useQuery(
    orpc.voiceAi.listCalls.queryOptions({ input: { limit: CALLS_LIMIT } }),
  );
  const [direction, setDirection] = useState<Direction>("inbound");
  const [range, setRange] = useState<RangePreset>("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [number, setNumber] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [mode, setMode] = useState<ModeFilter>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [contactPick, setContactPick] = useState<ContactPick>("first");
  const [expanded, setExpanded] = useState(false);

  const allCalls = useMemo(
    () => callsQuery.data?.calls ?? [],
    [callsQuery.data],
  );
  const bounds = boundsFor(range, customFrom, customTo);

  const numbers = useMemo(() => {
    const seen = new Set<string>();
    for (const call of allCalls) {
      if (call.direction === direction) seen.add(counterpart(call, direction));
    }
    return [...seen].sort();
  }, [allCalls, direction]);

  const calls = useMemo(
    () =>
      allCalls.filter((call) => {
        if (call.direction !== direction) return false;
        if (number !== "all" && counterpart(call, direction) !== number) {
          return false;
        }
        if (status !== "all" && call.status !== status) return false;
        if (mode !== "all" && call.mode !== mode) return false;
        const day = localDay(new Date(call.startedAt));
        if (bounds.from && day < bounds.from) return false;
        if (bounds.to && day > bounds.to) return false;
        return true;
      }),
    [allCalls, direction, number, status, mode, bounds.from, bounds.to],
  );

  const contactCalls = useMemo(() => {
    const byNumber = new Map<string, Call>();
    for (const call of [...calls].sort((a, b) =>
      a.startedAt.localeCompare(b.startedAt),
    )) {
      const key = counterpart(call, direction);
      const previous = byNumber.get(key);
      if (!previous) {
        byNumber.set(key, call);
      } else if (
        contactPick === "last" ||
        previous.startedAt < call.startedAt
      ) {
        byNumber.set(key, call);
      }
    }
    return [...byNumber.values()];
  }, [calls, direction, contactPick]);

  const sourceRows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const call of calls) {
      const key = counterpart(call, direction);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [calls, direction]);

  const totalSeconds = calls.reduce(
    (sum, call) => sum + (call.durationSeconds ?? 0),
    0,
  );
  const averageSeconds = calls.length
    ? Math.round(totalSeconds / calls.length)
    : 0;
  const durationPill = t("call.durationPill", {
    average: durationLabel(averageSeconds),
    total: durationLabel(totalSeconds),
  });

  function changeDirection(value: string | null) {
    const next: Direction = value === "outbound" ? "outbound" : "inbound";
    setDirection(next);
    setNumber("all");
  }

  function clearFilters() {
    setStatus("all");
    setMode("all");
  }

  return (
    <section
      className={cn(
        "flex flex-col gap-5",
        expanded &&
          "fixed inset-3 z-50 overflow-y-auto rounded-xl bg-background p-5 shadow-2xl ring-1 ring-foreground/20",
      )}
      aria-label={t("call.heading")}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">
            {t("call.heading")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("call.subtitle")}</p>
        </div>
        <IconButton
          label={expanded ? t("call.exitFullScreen") : t("call.fullScreen")}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? (
            <Minimize2Icon aria-hidden />
          ) : (
            <Maximize2Icon aria-hidden />
          )}
        </IconButton>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <CalendarDaysIcon
          className="size-4 text-muted-foreground"
          aria-hidden
        />
        <Select
          value={range}
          items={(["today", "7d", "30d", "all", "custom"] as const).map(
            (preset) => ({ value: preset, label: RANGE_LABEL[preset] }),
          )}
          onValueChange={(value) => setRange((value ?? "30d") as RangePreset)}
        >
          <SelectTrigger
            aria-label={t("dialog.dateRangeTitle")}
            className="w-40"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(["today", "7d", "30d", "all", "custom"] as const).map(
              (preset) => (
                <SelectItem key={preset} value={preset}>
                  {RANGE_LABEL[preset]}
                </SelectItem>
              ),
            )}
          </SelectContent>
        </Select>
        <IconButton label={t("call.datesHint")} size="icon-xs">
          <InfoIcon aria-hidden />
        </IconButton>
        {range === "custom" ? (
          <>
            <Input
              type="date"
              aria-label={t("common.fromDate")}
              value={customFrom}
              onChange={(event) => setCustomFrom(event.target.value)}
              className="w-36"
            />
            <Input
              type="date"
              aria-label={t("common.toDate")}
              value={customTo}
              onChange={(event) => setCustomTo(event.target.value)}
              className="w-36"
            />
          </>
        ) : null}
        <Select
          value={number}
          items={[
            { value: "all", label: t("call.allNumbers") },
            ...numbers.map((item) => ({ value: item, label: item })),
          ]}
          onValueChange={(value) => setNumber(value ?? "all")}
        >
          <SelectTrigger aria-label={t("call.phoneAria")} className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("call.allNumbers")}</SelectItem>
            {numbers.map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((value) => !value)}
        >
          <FilterIcon aria-hidden />
          {t("call.filters")}
        </Button>
        <IconButton
          label={t("call.refreshCalls")}
          onClick={() => void callsQuery.refetch()}
          disabled={callsQuery.isFetching}
        >
          <RefreshCwIcon
            className={cn(callsQuery.isFetching && "animate-spin")}
            aria-hidden
          />
        </IconButton>
      </div>

      {filtersOpen ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-3">
          <span className="text-sm text-muted-foreground">
            {t("common.status")}
          </span>
          <Select
            value={status}
            items={[
              { value: "all", label: t("call.allStatuses") },
              ...STATUS_ORDER.map((item) => ({
                value: item,
                label: STATUS_LABEL[item],
              })),
            ]}
            onValueChange={(value) =>
              setStatus((value ?? "all") as StatusFilter)
            }
          >
            <SelectTrigger aria-label={t("call.statusAria")} className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("call.allStatuses")}</SelectItem>
              {STATUS_ORDER.map((item) => (
                <SelectItem key={item} value={item}>
                  {STATUS_LABEL[item]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-sm text-muted-foreground">
            {t("common.type")}
          </span>
          <Select
            value={mode}
            items={[
              { value: "all", label: t("call.allTypes") },
              ...(["web", "phone"] as const).map((item) => ({
                value: item,
                label: MODE_LABEL[item],
              })),
            ]}
            onValueChange={(value) => setMode((value ?? "all") as ModeFilter)}
          >
            <SelectTrigger aria-label={t("call.typeAria")} className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("call.allTypes")}</SelectItem>
              {(["web", "phone"] as const).map((item) => (
                <SelectItem key={item} value={item}>
                  {MODE_LABEL[item]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            {t("call.clearFilters")}
          </Button>
        </div>
      ) : null}

      {callsQuery.isError ? (
        <p
          role="status"
          className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground"
        >
          {t("call.dataUnavailable")}
        </p>
      ) : null}

      <Tabs value={direction} onValueChange={changeDirection}>
        <TabsList variant="line">
          <TabsTrigger value="inbound">{t("agent.incoming")}</TabsTrigger>
          <TabsTrigger value="outbound">{t("call.outgoing")}</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("call.callByStatus")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <DonutChart
              segments={statusSegments(calls, STATUS_LABEL)}
              label={t("call.callByStatus")}
            />
            <p className="rounded-full bg-muted/60 px-3 py-1.5 text-center text-xs text-muted-foreground">
              {durationPill}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("call.firstTimeByStatus")}</CardTitle>
            <CardAction>
              <div
                className="flex items-center gap-1"
                role="group"
                aria-label={t("call.perNumber")}
              >
                <Button
                  type="button"
                  size="sm"
                  variant={contactPick === "first" ? "secondary" : "ghost"}
                  aria-pressed={contactPick === "first"}
                  onClick={() => setContactPick("first")}
                >
                  {t("call.firstCall")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={contactPick === "last" ? "secondary" : "ghost"}
                  aria-pressed={contactPick === "last"}
                  onClick={() => setContactPick("last")}
                >
                  {t("call.lastCall")}
                </Button>
              </div>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <DonutChart
              segments={statusSegments(contactCalls, STATUS_LABEL)}
              label={t("call.firstTimeByStatus")}
            />
            <p className="rounded-full bg-muted/60 px-3 py-1.5 text-center text-xs text-muted-foreground">
              {durationPill}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("call.topSources")}</CardTitle>
          <CardAction>
            <span className="text-xs text-muted-foreground">
              {direction === "inbound"
                ? t("agent.incoming")
                : t("call.outgoing")}
            </span>
          </CardAction>
        </CardHeader>
        <CardContent>
          {sourceRows.length > 0 ? (
            <HorizontalBars
              rows={sourceRows}
              format={(value) => t("call.callsSuffix", { count: value })}
            />
          ) : (
            <p className="flex h-28 items-center justify-center rounded-lg border border-dashed border-border/70 text-sm text-muted-foreground">
              {t("common.noDataFound")}
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

export default CallReport;
