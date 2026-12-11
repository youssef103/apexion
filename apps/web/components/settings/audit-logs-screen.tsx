"use client";
import { useTranslations } from "next-intl";

import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { DownloadIcon, EyeIcon, RefreshCwIcon } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  IconButton,
  Input,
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
import {
  AUDIT_LOG_ACTIONS,
  AUDIT_LOG_MODULES,
  type AuditLogAction,
  type AuditLogEvent,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { AuditLogRetention } from "./audit-log-retention";

const PAGE_SIZE = 20;

const timestampFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function formatTimestamp(value: Date | string): string {
  return timestampFormat.format(
    typeof value === "string" ? new Date(value) : value,
  );
}

/** Workspace-wide, read-only audit trail with filters, detail rows and CSV export. */
export function AuditLogsScreen() {
  const t = useTranslations("settings");
  const cols = useTableColumns("settings-audit-logs", [
    { id: "name", label: t("auditLogs.name"), locked: true },
    { id: "module", label: t("auditLogs.module") },
    { id: "action", label: t("auditLogs.action") },
    { id: "actor", label: t("auditLogs.actor") },
    { id: "dateTime", label: t("auditLogs.dateTime") },
    { id: "details", label: t("auditLogs.details"), locked: true },
  ]);
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(orpc.auditLogs.list.queryOptions());
  const [search, setSearch] = useState("");
  const [module, setModule] = useState("all");
  const [action, setAction] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return data.events.filter((event) => {
      if (
        needle &&
        !`${event.name} ${event.actorName ?? ""} ${event.details ?? ""}`
          .toLowerCase()
          .includes(needle)
      ) {
        return false;
      }
      if (module !== "all" && event.module !== module) return false;
      if (action !== "all" && event.action !== action) return false;
      const day = toDate(event.createdAt).toISOString().slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      return true;
    });
  }, [data.events, search, module, action, from, to]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function resetPage() {
    setPage(1);
  }

  function exportCsv() {
    const header = [
      t("auditLogs.name"),
      t("auditLogs.module"),
      t("auditLogs.action"),
      t("auditLogs.actor"),
      t("auditLogs.dateTime"),
      t("auditLogs.details"),
    ];
    const lines = filtered.map((event) =>
      [
        event.name,
        t(`auditLogs.modules.${event.module}`),
        t(`auditLogs.actions.${event.action}`),
        event.actorName ?? t("auditLogs.system"),
        formatTimestamp(event.createdAt),
        event.details ?? "",
      ]
        .map((value) => `"${String(value).replaceAll('"', '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "audit-logs.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-2xl flex-col gap-1">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("auditLogs.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("auditLogs.description")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ManageFieldsButton manager={cols.managerProps} />
          <Button variant="outline" onClick={exportCsv}>
            <DownloadIcon data-icon="inline-start" aria-hidden />
            {t("auditLogs.export")}
          </Button>
          <Button
            onClick={() => {
              void queryClient.invalidateQueries({
                queryKey: orpc.auditLogs.list.key(),
              });
            }}
          >
            <RefreshCwIcon data-icon="inline-start" aria-hidden />
            {t("auditLogs.refresh")}
          </Button>
        </div>
      </header>

      <AuditLogRetention />

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={t("auditLogs.searchLabel")}
          placeholder={t("auditLogs.searchPlaceholder")}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            resetPage();
          }}
          className="w-full sm:w-56"
        />
        <Select
          value={module}
          onValueChange={(value) => {
            setModule(value ?? "all");
            resetPage();
          }}
        >
          <SelectTrigger aria-label={t("auditLogs.module")} className="w-40">
            <SelectValue>
              {(value: unknown) =>
                value === "all" || typeof value !== "string"
                  ? t("auditLogs.allModules")
                  : t(`auditLogs.modules.${value}`)
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("auditLogs.allModules")}</SelectItem>
            {AUDIT_LOG_MODULES.map((item) => (
              <SelectItem key={item} value={item}>
                {t(`auditLogs.modules.${item}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={action}
          onValueChange={(value) => {
            setAction(value ?? "all");
            resetPage();
          }}
        >
          <SelectTrigger aria-label={t("auditLogs.action")} className="w-36">
            <SelectValue>
              {(value: unknown) =>
                value === "all" || typeof value !== "string"
                  ? t("auditLogs.allActions")
                  : t(`auditLogs.actions.${value}`)
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("auditLogs.allActions")}</SelectItem>
            {AUDIT_LOG_ACTIONS.map((item) => (
              <SelectItem key={item} value={item}>
                {t(`auditLogs.actions.${item}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          type="date"
          aria-label={t("auditLogs.fromDate")}
          value={from}
          onChange={(event) => {
            setFrom(event.target.value);
            resetPage();
          }}
          className="w-36"
        />
        <Input
          type="date"
          aria-label={t("auditLogs.toDate")}
          value={to}
          onChange={(event) => {
            setTo(event.target.value);
            resetPage();
          }}
          className="w-36"
        />
      </div>

      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("auditLogs.name")}</TableHead>
              {cols.isVisible("module") && (
                <TableHead>{t("auditLogs.module")}</TableHead>
              )}
              {cols.isVisible("action") && (
                <TableHead>{t("auditLogs.action")}</TableHead>
              )}
              {cols.isVisible("actor") && (
                <TableHead>{t("auditLogs.actor")}</TableHead>
              )}
              {cols.isVisible("dateTime") && (
                <TableHead>{t("auditLogs.dateTime")}</TableHead>
              )}
              <TableHead className="w-10">
                <span className="sr-only">{t("auditLogs.details")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={cols.visibleIds.length}
                  className="h-24 text-center"
                >
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>{t("auditLogs.emptyTitle")}</EmptyTitle>
                      <EmptyDescription>
                        {t("auditLogs.emptyDescription")}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((event) => (
                <AuditEventRow
                  key={event.id}
                  event={event}
                  isVisible={cols.isVisible}
                  colSpan={cols.visibleIds.length}
                />
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-end gap-2 text-sm">
        <span className="text-muted-foreground">
          {t("auditLogs.rowsPerPage", { count: PAGE_SIZE })}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => setPage((current) => current - 1)}
        >
          {t("auditLogs.previous")}
        </Button>
        <span>
          {page} / {pageCount}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pageCount}
          onClick={() => setPage((current) => current + 1)}
        >
          {t("auditLogs.next")}
        </Button>
      </div>
    </div>
  );
}

function toDate(value: Date | string): Date {
  return typeof value === "string" ? new Date(value) : value;
}

function AuditEventRow({
  event,
  isVisible,
  colSpan,
}: {
  event: AuditLogEvent;
  isVisible: (id: string) => boolean;
  colSpan: number;
}) {
  const t = useTranslations("settings");
  const [details, setDetails] = useState(false);
  return (
    <>
      <TableRow>
        <TableCell className="font-medium">{event.name}</TableCell>
        {isVisible("module") && (
          <TableCell>
            <Badge variant="outline">
              {t(`auditLogs.modules.${event.module}`)}
            </Badge>
          </TableCell>
        )}
        {isVisible("action") && (
          <TableCell className={actionColor(event.action)}>
            {t(`auditLogs.actions.${event.action}`)}
          </TableCell>
        )}
        {isVisible("actor") && (
          <TableCell>{event.actorName ?? t("auditLogs.system")}</TableCell>
        )}
        {isVisible("dateTime") && (
          <TableCell className="text-muted-foreground">
            {formatTimestamp(event.createdAt)}
          </TableCell>
        )}
        <TableCell>
          <IconButton
            label={t("auditLogs.detailsFor", { name: event.name })}
            variant="ghost"
            size="icon-xs"
            onClick={() => setDetails((open) => !open)}
          >
            <EyeIcon aria-hidden />
          </IconButton>
        </TableCell>
      </TableRow>
      {details ? (
        <TableRow>
          <TableCell colSpan={colSpan} className="bg-muted/30 text-xs">
            {event.details ?? t("auditLogs.noDetails")}
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function actionColor(action: AuditLogAction): string {
  if (action === "created") return "text-green-600";
  if (action === "deleted") return "text-destructive";
  return "text-brand";
}
