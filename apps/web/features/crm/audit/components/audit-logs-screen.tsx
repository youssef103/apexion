"use client";
import { useTranslations } from "next-intl";

import { useMemo, useState } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { DownloadIcon, EyeIcon, RefreshCwIcon } from "lucide-react";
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
  Tabs,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import type { CrmAuditAction, CrmAuditEvent } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { formatDateTime } from "@/features/crm/shared";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";

const ACTION_LABEL = (
  t: (key: string) => string,
): Record<CrmAuditAction, string> => ({
  created: t("created"),
  edited: t("updated"),
  deleted: t("deleted"),
  merged: t("merged"),
  restored: t("restored"),
});

const PAGE_SIZE = 20;

/** Workspace-wide audit log page: filters, table, pagination and CSV export. */
export function AuditLogsScreen() {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const cols = useTableColumns("crm-audit-logs", [
    { id: "name", label: t("name"), locked: true },
    { id: "module", label: t("module") },
    { id: "action", label: t("action") },
    { id: "doneBy", label: t("doneBy") },
    { id: "dateTime", label: t("dateTime") },
    { id: "details", label: t("details"), locked: true },
  ]);
  const {
    data: { events },
  } = useSuspenseQuery(orpc.crm.listAuditEvents.queryOptions());
  const [tab, setTab] = useState("logs");
  const [search, setSearch] = useState("");
  const [module, setModule] = useState("all");
  const [action, setAction] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return events.filter((event) => {
      if (
        needle &&
        !`${event.entityLabel} ${event.actorName ?? ""} ${event.summary ?? ""}`
          .toLowerCase()
          .includes(needle)
      ) {
        return false;
      }
      if (module !== "all" && event.entityType !== module) return false;
      if (action !== "all" && event.action !== action) return false;
      const day = event.createdAt.slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      return true;
    });
  }, [events, search, module, action, from, to]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function resetPage() {
    setPage(1);
  }

  function exportCsv() {
    const header = [
      t("name"),
      t("module"),
      t("action"),
      t("doneBy"),
      t("dateAndTime"),
    ];
    const lines = filtered.map((event) =>
      [
        event.entityLabel,
        event.entityType,
        ACTION_LABEL(t)[event.action],
        event.actorName ?? t("system"),
        event.createdAt,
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
    <div className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("auditLogs")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("trackAndMonitorAllSystemActivitiesUserActionsAndDataChan")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={exportCsv}>
            <DownloadIcon data-icon="inline-start" aria-hidden />

            {t("export")}
          </Button>
          <Button
            onClick={() => {
              void queryClient.invalidateQueries({
                queryKey: orpc.crm.listAuditEvents.key(),
              });
            }}
          >
            <RefreshCwIcon data-icon="inline-start" aria-hidden />

            {t("refresh")}
          </Button>
        </div>
      </div>
      <Tabs value={tab} onValueChange={(value) => setTab(value ?? "logs")}>
        <TabsList aria-label={t("auditLogViews")}>
          <TabsTrigger value="logs">{t("auditLogs")}</TabsTrigger>
          <TabsTrigger value="exports">{t("exports")}</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "exports" ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyTitle>{t("noExportsYet")}</EmptyTitle>
            <EmptyDescription>
              {t("useExportToSaveTheCurrentAuditLogViewAsACsvFile")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-full sm:w-56">
              <Input
                aria-label={t("searchAuditLogs")}
                placeholder={t("searchLogs")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  resetPage();
                }}
              />
            </div>
            <Select
              value={module}
              onValueChange={(value) => {
                setModule(value ?? "all");
                resetPage();
              }}
            >
              <SelectTrigger aria-label={t("module")} className="w-36">
                <SelectValue>
                  {(value: unknown) => {
                    switch (value) {
                      case "contact":
                        return t("contacts");
                      case "company":
                        return t("companies");
                      case "opportunity":
                        return t("opportunities");
                      case "task":
                        return t("tasks");
                      case "note":
                        return t("notes");
                      default:
                        return t("allModules");
                    }
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("allModules")}</SelectItem>
                <SelectItem value="contact">{t("contacts")}</SelectItem>
                <SelectItem value="company">{t("companies")}</SelectItem>
                <SelectItem value="opportunity">
                  {t("opportunities")}
                </SelectItem>
                <SelectItem value="task">{t("tasks")}</SelectItem>
                <SelectItem value="note">{t("notes")}</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={action}
              onValueChange={(value) => {
                setAction(value ?? "all");
                resetPage();
              }}
            >
              <SelectTrigger aria-label={t("action")} className="w-36">
                <SelectValue>
                  {(value: unknown) =>
                    typeof value === "string" && value !== "all"
                      ? (ACTION_LABEL(t)[value as CrmAuditAction] ??
                        t("allActions"))
                      : t("allActions")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("allActions")}</SelectItem>
                <SelectItem value="created">{t("created")}</SelectItem>
                <SelectItem value="edited">{t("updated")}</SelectItem>
                <SelectItem value="deleted">{t("deleted")}</SelectItem>
                <SelectItem value="merged">{t("merged")}</SelectItem>
              </SelectContent>
            </Select>
            <Input
              type="date"
              aria-label={t("fromDate")}
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                resetPage();
              }}
              className="w-36"
            />
            <Input
              type="date"
              aria-label={t("toDate")}
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                resetPage();
              }}
              className="w-36"
            />
            <ManageFieldsButton manager={cols.managerProps} />
          </div>
          <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow>
                  {cols.isVisible("name") && <TableHead>{t("name")}</TableHead>}
                  {cols.isVisible("module") && (
                    <TableHead>{t("module")}</TableHead>
                  )}
                  {cols.isVisible("action") && (
                    <TableHead>{t("action")}</TableHead>
                  )}
                  {cols.isVisible("doneBy") && (
                    <TableHead>{t("doneBy")}</TableHead>
                  )}
                  {cols.isVisible("dateTime") && (
                    <TableHead>{t("dateTime")}</TableHead>
                  )}
                  <TableHead className="w-10">
                    <span className="sr-only">{t("details")}</span>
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
                      {t("noAuditEventsMatchTheseFilters")}
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((event) => (
                    <AuditRow
                      key={event.id}
                      event={event}
                      isVisible={cols.isVisible}
                      colCount={cols.visibleIds.length}
                    />
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <div className="flex items-center justify-end gap-2 text-sm">
            <span className="text-muted-foreground">
              Rows per page: {PAGE_SIZE}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
            >
              {t("previous")}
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
              {t("next")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function AuditRow({
  event,
  isVisible,
  colCount,
}: {
  event: CrmAuditEvent;
  isVisible: (id: string) => boolean;
  colCount: number;
}) {
  const t = useTranslations("crm");
  const [details, setDetails] = useState(false);
  return (
    <>
      <TableRow>
        {isVisible("name") && (
          <TableCell className="font-medium">{event.entityLabel}</TableCell>
        )}
        {isVisible("module") && (
          <TableCell>
            <Badge variant="outline" className="capitalize">
              {event.entityType}
            </Badge>
          </TableCell>
        )}
        {isVisible("action") && (
          <TableCell className={actionColor(event.action)}>
            {ACTION_LABEL(t)[event.action]}
          </TableCell>
        )}
        {isVisible("doneBy") && (
          <TableCell>
            <div className="flex flex-col">
              <span>{event.actorName ?? t("system")}</span>
              <span className="text-xs text-muted-foreground">
                {t("member")}
              </span>
            </div>
          </TableCell>
        )}
        {isVisible("dateTime") && (
          <TableCell>{formatDateTime(event.createdAt)}</TableCell>
        )}
        <TableCell>
          <IconButton
            label={t("auditDetailsFor", { entity: event.entityLabel })}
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
          <TableCell colSpan={colCount} className="bg-muted/30 text-xs">
            {event.summary ?? t("noAdditionalDetails")}
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function actionColor(action: CrmAuditAction): string {
  if (action === "created") return "text-green-600";
  if (action === "deleted") return "text-destructive";
  return "text-brand";
}
