"use client";

import { useTranslations } from "next-intl";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDaysIcon, InfoIcon, RefreshCwIcon } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  IconButton,
  Input,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";

type RangePreset = "today" | "7d" | "30d" | "all" | "custom";
type SortKey = "won" | "conversations" | "points";

const CALLS_LIMIT = 200;
const getRangeLabel = (
  t: (key: string) => string,
): Record<RangePreset, string> => ({
  today: t("common.today"),
  "7d": t("common.last7Days"),
  "30d": t("common.last30Days"),
  all: t("common.allTime"),
  custom: t("common.customRange"),
});
const getSortLabel = (t: (key: string) => string): Record<SortKey, string> => ({
  won: t("agent.mostWon"),
  conversations: t("agent.mostConversations"),
  points: t("agent.mostPoints"),
});
const getOpportunityStats = (t: (key: string) => string) =>
  [
    t("agent.totalLeads"),
    t("agent.open"),
    t("agent.won"),
    t("agent.abandoned"),
    t("agent.lost"),
  ] as const;
const getConversationStats = (t: (key: string) => string) =>
  [
    t("agent.newLead"),
    t("agent.contacted"),
    t("agent.qualified"),
    t("agent.proposalSent"),
    t("agent.negotiation"),
  ] as const;
const getSmsStats = (t: (key: string) => string) =>
  [
    t("agent.sent"),
    t("emails.delivered"),
    t("agent.clicked"),
    t("agent.failed"),
  ] as const;
const getEmailStats = (t: (key: string) => string) =>
  [
    t("agent.sent"),
    t("agent.opened"),
    t("agent.clicked"),
    t("agent.replied"),
  ] as const;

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

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) return rest > 0 ? `${minutes}m ${rest}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder > 0 ? `${hours}h ${remainder}m` : `${hours}h`;
}

function StatRow({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/50 py-1.5 text-sm last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}

/** Agent performance report. Untracked channels show honest zeros. */
export function AgentReport() {
  const tA11y = useTranslations("a11y");
  const t = useTranslations("reports");
  const RANGE_LABEL = getRangeLabel(t);
  const SORT_LABEL = getSortLabel(t);
  const OPPORTUNITY_STATS = getOpportunityStats(t);
  const CONVERSATION_STATS = getConversationStats(t);
  const SMS_STATS = getSmsStats(t);
  const EMAIL_STATS = getEmailStats(t);
  const callsQuery = useQuery(
    orpc.voiceAi.listCalls.queryOptions({ input: { limit: CALLS_LIMIT } }),
  );
  const [user, setUser] = useState("none");
  const [range, setRange] = useState<RangePreset>("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [compare, setCompare] = useState(false);
  const [fetched, setFetched] = useState(false);
  const [sort, setSort] = useState<SortKey>("won");

  const bounds = boundsFor(range, customFrom, customTo);
  const calls = useMemo(
    () =>
      (callsQuery.data?.calls ?? []).filter((call) => {
        const day = localDay(new Date(call.startedAt));
        if (bounds.from && day < bounds.from) return false;
        if (bounds.to && day > bounds.to) return false;
        return true;
      }),
    [callsQuery.data, bounds.from, bounds.to],
  );

  const totalSeconds = calls.reduce(
    (sum, call) => sum + (call.durationSeconds ?? 0),
    0,
  );
  const incoming = calls.filter((call) => call.direction === "inbound");
  const answered = (list: readonly (typeof calls)[number][]) =>
    list.filter((call) => call.status === "completed").length;
  const missed = (list: readonly (typeof calls)[number][]) =>
    list.filter((call) => call.status === "failed" || call.status === "ringing")
      .length;

  function fetchReport() {
    setFetched(true);
    void callsQuery.refetch();
  }

  return (
    <section className="flex flex-col gap-5" aria-label={t("agent.heading")}>
      <div>
        <h2 className="text-lg font-semibold tracking-[-0.02em]">
          {t("agent.heading")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("agent.subtitle")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={user}
          items={[{ value: "none", label: t("agent.noUsers") }]}
          onValueChange={(value) => setUser(value ?? "none")}
        >
          <SelectTrigger aria-label={tA11y("users")} className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("agent.noUsers")}</SelectItem>
          </SelectContent>
        </Select>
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
        <IconButton label={t("agent.compareHint")} size="icon-xs">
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
        <Button
          variant="link"
          className="h-9 gap-1 px-2 no-underline"
          aria-pressed={compare}
          onClick={() => setCompare((value) => !value)}
        >
          {t("agent.compare")}
          <Badge variant="secondary" className="size-4 justify-center p-0">
            <InfoIcon className="size-3" aria-hidden />
          </Badge>
        </Button>
        <Button
          className="bg-brand text-brand-foreground hover:bg-brand/90"
          onClick={fetchReport}
        >
          <RefreshCwIcon aria-hidden />
          {t("agent.fetch")}
        </Button>
        {fetched ? (
          <span className="text-xs text-muted-foreground">
            {t("agent.localRefreshed")}
          </span>
        ) : null}
      </div>

      {compare ? (
        <p
          role="status"
          className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground"
        >
          {t("agent.compareNotice")}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("agent.opportunities")}</CardTitle>
          </CardHeader>
          <CardContent>
            {OPPORTUNITY_STATS.map((label) => (
              <StatRow key={label} label={label} value={0} />
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("agent.conversations")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-40 pe-2">
              {CONVERSATION_STATS.map((label) => (
                <StatRow key={label} label={label} value={0} />
              ))}
            </ScrollArea>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>SMS</CardTitle>
          </CardHeader>
          <CardContent>
            {SMS_STATS.map((label) => (
              <StatRow key={label} label={label} value={0} />
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("appointment.colEmail")}</CardTitle>
          </CardHeader>
          <CardContent>
            {EMAIL_STATS.map((label) => (
              <StatRow key={label} label={label} value={0} />
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("agent.leaderboard")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Select
              value={sort}
              items={(["won", "conversations", "points"] as const).map(
                (key) => ({ value: key, label: SORT_LABEL[key] }),
              )}
              onValueChange={(value) =>
                setSort(
                  value === "conversations" || value === "points"
                    ? value
                    : "won",
                )
              }
            >
              <SelectTrigger
                aria-label={t("agent.sortLeaderboard")}
                className="w-36"
              >
                <span className="truncate" title={SORT_LABEL[sort]}>
                  {SORT_LABEL[sort]}
                </span>
              </SelectTrigger>
              <SelectContent>
                {(["won", "conversations", "points"] as const).map((key) => (
                  <SelectItem key={key} value={key}>
                    {SORT_LABEL[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">
              Sorted by {SORT_LABEL[sort].toLowerCase()}.
            </span>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-20">{t("agent.rank")}</TableHead>
                <TableHead>{t("agent.agentName")}</TableHead>
                <TableHead className="text-end">{t("agent.points")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="h-20 text-center text-muted-foreground"
                >
                  {t("agent.noAgents")}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("agent.callMetrics")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <StatRow label={t("agent.totalCalls")} value={calls.length} />
            <StatRow
              label={t("agent.totalCallTime")}
              value={formatDuration(totalSeconds)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: t("agent.automation"), calls: [] },
              { label: t("agent.manual"), calls: [] },
              { label: t("agent.dialer"), calls: [] },
              { label: t("agent.incoming"), calls: incoming },
            ].map((group) => (
              <div key={group.label} className="rounded-lg border p-3 text-sm">
                <p className="mb-1.5 font-medium">{group.label}</p>
                <StatRow
                  label={t("agent.totalCalls")}
                  value={group.calls.length}
                />
                <StatRow
                  label={t("agent.answered")}
                  value={answered(group.calls)}
                />
                <StatRow
                  label={t("agent.missed")}
                  value={missed(group.calls)}
                />
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {t("agent.trackingNote")}
          </p>
          {callsQuery.isError ? (
            <p role="status" className="text-xs text-muted-foreground">
              {t("agent.callsError")}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}

export default AgentReport;
