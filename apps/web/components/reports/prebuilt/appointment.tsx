"use client";

import { useTranslations } from "next-intl";

import { useMemo, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import type {
  Appointment,
  AppointmentStatus,
  AppointmentType,
} from "@systemcraft/shared";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import { BarChart3Icon, DownloadIcon } from "lucide-react";
import { toast } from "sonner";
import { orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import {
  ColumnsMenu,
  ReportPagination,
  SortableHeader,
  sortRows,
  toggleSort,
  type ReportColumn,
  type SortState,
} from "./table-parts";

type StatusFilter = AppointmentStatus | "all";

const getStatusOptions = (
  t: (key: string) => string,
): readonly { value: StatusFilter; label: string }[] => [
  { value: "all", label: t("appointment.allStatus") },
  { value: "pending", label: t("appointment.pending") },
  { value: "confirmed", label: t("appointment.confirmed") },
  { value: "cancelled", label: t("appointment.cancelled") },
];

const getColumns = (
  t: (key: string) => string,
): readonly ReportColumn<Appointment>[] => [
  { id: "id", label: t("appointment.colId"), value: (row) => row.id },
  {
    id: "requestedTime",
    label: t("appointment.colRequested"),
    value: (row) => row.start,
  },
  {
    id: "calendar",
    label: t("appointment.calendar"),
    value: (row) => row.typeTitle,
  },
  {
    id: "dateAdded",
    label: t("appointment.dateAdded"),
    value: (row) => row.createdAt,
  },
  {
    id: "contactName",
    label: t("appointment.colContact"),
    value: (row) => row.visitorName,
  },
  {
    id: "email",
    label: t("appointment.colEmail"),
    value: (row) => row.visitorEmail,
  },
  { id: "phone", label: t("appointment.colPhone"), value: () => "" },
  {
    id: "appointmentOwner",
    label: t("appointment.colOwner"),
    value: () => t("appointment.you"),
  },
  {
    id: "createdBy",
    label: t("overview.colCreatedBy"),
    value: () => t("appointment.visitor"),
  },
  {
    id: "mode",
    label: t("appointment.colMode"),
    value: (row) => row.meetingType,
  },
  {
    id: "source",
    label: t("widget.sourceField"),
    value: (row) =>
      row.conversationId
        ? t("appointment.chatWidget")
        : t("appointment.bookingPage"),
  },
  {
    id: "outcome",
    label: t("appointment.colOutcome"),
    value: (row) => row.status,
  },
  {
    id: "rescheduled",
    label: t("appointment.colRescheduled"),
    value: () => "",
  },
];

function formatDate(value: string, timeZone?: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(date);
}

function isAppointmentStatus(value: string): value is AppointmentStatus {
  return value === "pending" || value === "confirmed" || value === "cancelled";
}

function statusLabel(
  status: AppointmentStatus,
  t: (key: string) => string,
): string {
  switch (status) {
    case "pending":
      return t("appointment.pending");
    case "confirmed":
      return t("appointment.confirmed");
    case "cancelled":
      return t("appointment.cancelled");
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

function StatusBadge({
  status,
  t,
}: {
  status: AppointmentStatus;
  t: (key: string) => string;
}) {
  switch (status) {
    case "pending":
      return (
        <Badge
          variant="outline"
          className="border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-300"
        >
          {t("appointment.pending")}
        </Badge>
      );
    case "confirmed":
      return <Badge variant="outline">{t("appointment.confirmed")}</Badge>;
    case "cancelled":
      return (
        <Badge variant="outline" className="text-muted-foreground line-through">
          {t("appointment.cancelled")}
        </Badge>
      );
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** Workspace appointments in a GHL-style report table; no sample rows. */
export function AppointmentReport() {
  const t = useTranslations("reports");
  const STATUS_OPTIONS = getStatusOptions(t);
  const COLUMNS = useMemo(() => getColumns(t), [t]);
  const { data: upcoming } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "upcoming" },
    }),
  );
  const { data: past } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "past" },
    }),
  );
  const { data: types } = useSuspenseQuery(
    orpc.appointments.listTypes.queryOptions(),
  );
  const { data: settings } = useSuspenseQuery(
    orpc.appointments.getSettings.queryOptions(),
  );
  const { data: funnels } = useSuspenseQuery(
    orpc.sites.list.queryOptions({
      input: {
        kind: "funnels",
        folderId: null,
        view: "list",
        search: "",
        sort: "dateUpdated",
        direction: "desc",
        page: 1,
        pageSize: 50,
      },
    }),
  );

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [dateAdded, setDateAdded] = useState("");
  const [calendarId, setCalendarId] = useState("all");
  const [funnelId, setFunnelId] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortState>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [visibleIds, setVisibleIds] = useState<readonly string[]>(() =>
    COLUMNS.map((column) => column.id),
  );
  const [insightsOpen, setInsightsOpen] = useState(false);

  const timezone = settings.schedule.timezone;
  const allAppointments = useMemo(
    () =>
      [...upcoming.appointments, ...past.appointments].sort(
        (left, right) => Date.parse(right.start) - Date.parse(left.start),
      ),
    [upcoming.appointments, past.appointments],
  );
  const calendars = useMemo(() => {
    const options = types.types.map((type: AppointmentType) => ({
      id: type.id,
      label: type.title,
    }));
    for (const appointment of allAppointments) {
      if (
        appointment.typeId &&
        !options.some((option) => option.id === appointment.typeId)
      ) {
        options.push({
          id: appointment.typeId,
          label: t("appointment.removedCalendar"),
        });
      }
    }
    return options;
  }, [types.types, allAppointments, t]);

  const filtered = useMemo(
    () =>
      allAppointments.filter((appointment) => {
        const day = appointment.start.slice(0, 10);
        if (startDate && day < startDate) return false;
        if (endDate && day > endDate) return false;
        if (dateAdded && appointment.createdAt.slice(0, 10) !== dateAdded) {
          return false;
        }
        if (calendarId !== "all" && appointment.typeId !== calendarId) {
          return false;
        }
        if (status !== "all" && appointment.status !== status) return false;
        // Local bookings have no funnel attribution, so selecting one matches
        // nothing rather than pretending a funnel was recorded.
        if (funnelId !== "all") return false;
        return true;
      }),
    [
      allAppointments,
      startDate,
      endDate,
      dateAdded,
      calendarId,
      status,
      funnelId,
    ],
  );
  const sorted = useMemo(
    () => sortRows(filtered, COLUMNS, sort),
    [filtered, COLUMNS, sort],
  );
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const rows = sorted.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const visibleColumns = COLUMNS.filter((column) =>
    visibleIds.includes(column.id),
  );

  const counts = useMemo(
    () => ({
      confirmed: filtered.filter((row) => row.status === "confirmed").length,
      pending: filtered.filter((row) => row.status === "pending").length,
      cancelled: filtered.filter((row) => row.status === "cancelled").length,
    }),
    [filtered],
  );

  const clearFilters = () => {
    setStartDate("");
    setEndDate("");
    setDateAdded("");
    setCalendarId("all");
    setFunnelId("all");
    setStatus("all");
    setPage(1);
  };

  const download = () => {
    const lines = [
      visibleColumns.map((column) => column.label),
      ...sorted.map((appointment) =>
        visibleColumns.map((column) => {
          if (column.id === "requestedTime") {
            return csvField(formatDate(appointment.start, timezone));
          }
          if (column.id === "dateAdded") {
            return csvField(formatDate(appointment.createdAt, timezone));
          }
          if (column.id === "outcome") {
            return csvField(statusLabel(appointment.status, t));
          }
          return csvField(String(column.value(appointment)));
        }),
      ),
    ];
    const csv = `${lines.map((line) => line.join(",")).join("\r\n")}\r\n`;
    const url = URL.createObjectURL(
      new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "appointments.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success(
      t("appointment.downloaded", {
        count: sorted.length,
        plural: sorted.length === 1 ? "" : "s",
      }),
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8">
      <div className="min-w-0">
        <h1 className="font-display text-2xl tracking-[-0.03em] text-balance">
          {t("appointment.heading")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("appointment.subtitle")}
        </p>
      </div>

      <Card className="py-0">
        <div className="flex flex-wrap items-end gap-3 border-b p-3">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {t("widget.startDate")}
            <Input
              type="date"
              aria-label={t("widget.startDate")}
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
                setPage(1);
              }}
              className="w-40"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {t("widget.endDate")}
            <Input
              type="date"
              aria-label={t("widget.endDate")}
              value={endDate}
              onChange={(event) => {
                setEndDate(event.target.value);
                setPage(1);
              }}
              className="w-40"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {t("appointment.dateAdded")}
            <Input
              type="date"
              aria-label={t("appointment.dateAdded")}
              value={dateAdded}
              onChange={(event) => {
                setDateAdded(event.target.value);
                setPage(1);
              }}
              className="w-40"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {t("appointment.calendar")}
            <Select
              value={calendarId}
              items={[
                { value: "all", label: t("appointment.allCalendars") },
                ...calendars.map((calendar) => ({
                  value: calendar.id,
                  label: calendar.label,
                })),
              ]}
              onValueChange={(value) => {
                setCalendarId(value ?? "all");
                setPage(1);
              }}
            >
              <SelectTrigger
                aria-label={t("appointment.calendar")}
                className="w-44"
              >
                <SelectValue placeholder={t("appointment.allCalendars")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {t("appointment.allCalendars")}
                </SelectItem>
                {calendars.map((calendar) => (
                  <SelectItem key={calendar.id} value={calendar.id}>
                    {calendar.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {t("builder.funnel")}
            <Select
              value={funnelId}
              items={[
                { value: "all", label: t("appointment.allFunnels") },
                ...funnels.items.map((funnel) => ({
                  value: funnel.id,
                  label: funnel.name,
                })),
              ]}
              onValueChange={(value) => {
                setFunnelId(value ?? "all");
                setPage(1);
              }}
            >
              <SelectTrigger aria-label={t("builder.funnel")} className="w-44">
                <SelectValue placeholder={t("appointment.allFunnels")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {t("appointment.allFunnels")}
                </SelectItem>
                {funnels.items.map((funnel) => (
                  <SelectItem key={funnel.id} value={funnel.id}>
                    {funnel.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {t("common.status")}
            <Select
              value={status}
              items={STATUS_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
              }))}
              onValueChange={(value) => {
                setStatus(
                  value !== null && isAppointmentStatus(value) ? value : "all",
                );
                setPage(1);
              }}
            >
              <SelectTrigger aria-label={t("common.status")} className="w-40">
                <SelectValue placeholder={t("appointment.allStatus")} />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <Dialog open={insightsOpen} onOpenChange={setInsightsOpen}>
              <Button variant="outline" onClick={() => setInsightsOpen(true)}>
                <BarChart3Icon className="size-3.5" />{" "}
                {t("appointment.insights")}
              </Button>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t("appointment.insights")}</DialogTitle>
                  <DialogDescription>
                    Counts from the {filtered.length} appointment
                    {filtered.length === 1 ? "" : "s"} matching the current
                    filters.
                  </DialogDescription>
                </DialogHeader>
                <dl className="grid grid-cols-2 gap-3">
                  {[
                    [t("appointment.confirmed"), counts.confirmed],
                    [t("appointment.pending"), counts.pending],
                    [t("appointment.cancelled"), counts.cancelled],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-muted/50 p-3">
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="mt-1 text-xl font-semibold tabular-nums">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => setInsightsOpen(false)}
                  >
                    {t("common.close")}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <ColumnsMenu
              columns={COLUMNS}
              visibleIds={visibleIds}
              onChange={setVisibleIds}
            />
            <Button variant="outline" onClick={download}>
              <DownloadIcon className="size-3.5" /> {t("appointment.download")}
            </Button>
          </div>
        </div>

        <Table aria-label={t("appointment.heading")}>
          <TableHeader>
            <TableRow>
              {visibleColumns.map((column) => (
                <SortableHeader
                  key={column.id}
                  label={column.label}
                  columnId={column.id}
                  sort={sort}
                  onSort={(columnId) => {
                    setSort((current) => toggleSort(current, columnId));
                    setPage(1);
                  }}
                />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((appointment) => (
              <TableRow key={appointment.id}>
                {visibleColumns.map((column) => (
                  <TableCell
                    key={column.id}
                    className={cn(
                      column.id === "id" &&
                        "max-w-48 truncate text-muted-foreground",
                    )}
                  >
                    {column.id === "requestedTime" ? (
                      formatDate(appointment.start, timezone)
                    ) : column.id === "dateAdded" ? (
                      formatDate(appointment.createdAt, timezone)
                    ) : column.id === "outcome" ? (
                      <StatusBadge status={appointment.status} t={t} />
                    ) : column.id === "phone" || column.id === "rescheduled" ? (
                      "—"
                    ) : (
                      String(column.value(appointment))
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {sorted.length === 0 ? (
          <Empty className="m-3 border">
            <EmptyHeader>
              <EmptyTitle>
                {allAppointments.length === 0
                  ? t("appointment.noAppointments")
                  : t("appointment.noMatches")}
              </EmptyTitle>
              <EmptyDescription>
                {allAppointments.length === 0
                  ? t("appointment.noAppointmentsHint")
                  : funnelId !== "all"
                    ? t("appointment.noFunnelHint")
                    : t("appointment.tryFilters")}
              </EmptyDescription>
            </EmptyHeader>
            {allAppointments.length > 0 ? (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                {t("call.clearFilters")}
              </Button>
            ) : null}
          </Empty>
        ) : null}

        <ReportPagination
          total={sorted.length}
          page={currentPage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          pageSizeOptions={[10, 25, 50, 100]}
          noun="appointments"
        />
      </Card>
    </div>
  );
}

export default AppointmentReport;
