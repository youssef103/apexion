"use client";
import { useTranslations } from "next-intl";

import { useSuspenseQuery } from "@tanstack/react-query";
import { InboxIcon } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@systemcraft/design-system/components";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/ui/table";
import {
  CRM_IMPORT_STATUSES,
  type CrmImportMode,
  type CrmImportObject,
  type CrmImportRun,
  type CrmImportStatus,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";

/** Fixed locale and zone so server and client render the same string. */
const dateTimeFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

const DATE_RANGES = ["all", "today", "last7", "last30"] as const;
type DateRange = (typeof DATE_RANGES)[number];

const DATE_RANGE_LABELS = (
  t: (key: string) => string,
): Record<DateRange, string> => ({
  all: t("allTime"),
  today: t("today"),
  last7: t("last7Days"),
  last30: t("last30Days"),
});

const STATUS_LABELS = (
  t: (key: string) => string,
): Record<CrmImportStatus, string> => ({
  running: t("running"),
  completed: t("completed"),
  completed_with_errors: t("completedWithErrors"),
  failed: t("failed"),
});

const OBJECT_LABELS = (
  t: (key: string) => string,
): Record<CrmImportObject, string> => ({
  contact: t("contacts"),
  company: t("companies"),
  opportunity: t("opportunities"),
});

const MODE_LABELS = (
  t: (key: string) => string,
): Record<CrmImportMode, string> => ({
  create: t("create"),
  create_update: "Create & update",
  update: "Update",
});

/**
 * The workspace's bulk operations, as far back as v1 records them: the
 * import runs. Real bulk-action history (tag edits, deletes) needs an audit
 * log behind it and is future work.
 */
export function BulkTab() {
  const t = useTranslations("crm");
  const { data } = useSuspenseQuery(orpc.crm.listImportRuns.queryOptions());
  const [status, setStatus] = useState<CrmImportStatus | "all">("all");
  const [range, setRange] = useState<DateRange>("all");
  const cols = useTableColumns("crm-bulk-imports", [
    { id: "source", label: t("source"), locked: true },
    { id: "status", label: t("status") },
    { id: "records", label: t("records") },
    { id: "started", label: t("started") },
    { id: "completed", label: t("completed") },
  ]);

  const runs = useMemo(() => {
    let filtered = data.importRuns;
    if (status !== "all") {
      filtered = filtered.filter((run) => run.status === status);
    }
    if (range !== "all") {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      if (range === "last7") start.setDate(start.getDate() - 6);
      if (range === "last30") start.setDate(start.getDate() - 29);
      const startIso = start.toISOString();
      filtered = filtered.filter((run) => run.startedAt >= startIso);
    }
    return filtered;
  }, [data.importRuns, status, range]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-end gap-2 px-0.5">
        <span className="flex items-center gap-2">
          <Select
            value={range}
            onValueChange={(value) => {
              if (value !== null) setRange(value as DateRange);
            }}
          >
            <SelectTrigger
              size="sm"
              className="w-36"
              aria-label={t("dateRange")}
            >
              <SelectValue>
                {(value: unknown) =>
                  DATE_RANGE_LABELS(t)[value as DateRange] ??
                  String(value ?? "")
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {DATE_RANGES.map((option) => (
                <SelectItem key={option} value={option}>
                  {DATE_RANGE_LABELS(t)[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={status}
            onValueChange={(value) => {
              if (value !== null) setStatus(value as CrmImportStatus | "all");
            }}
          >
            <SelectTrigger size="sm" className="w-44" aria-label={t("status")}>
              <SelectValue>
                {(value: unknown) =>
                  value === "all"
                    ? t("allStatuses")
                    : (STATUS_LABELS(t)[value as CrmImportStatus] ??
                      String(value ?? ""))
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("allStatuses")}</SelectItem>
              {CRM_IMPORT_STATUSES.map((option) => (
                <SelectItem key={option} value={option}>
                  {STATUS_LABELS(t)[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ManageFieldsButton manager={cols.managerProps} />
        </span>
      </div>
      <div className="overflow-hidden rounded-xl border bg-background">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {cols.isVisible("source") && (
                <TableHead className="w-72">{t("source")}</TableHead>
              )}
              {cols.isVisible("status") && (
                <TableHead className="w-40">{t("status")}</TableHead>
              )}
              {cols.isVisible("records") && (
                <TableHead>{t("records")}</TableHead>
              )}
              {cols.isVisible("started") && (
                <TableHead className="w-32">{t("started")}</TableHead>
              )}
              {cols.isVisible("completed") && (
                <TableHead className="w-32">{t("completed")}</TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.length === 0 ? (
              <tr>
                <td colSpan={cols.visibleIds.length} className="p-0">
                  <Empty className="py-16">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <InboxIcon />
                      </EmptyMedia>
                      <EmptyTitle>{t("noImportsYet")}</EmptyTitle>
                      <EmptyDescription>
                        {t(
                          "importACsvOfContactsCompaniesOrOpportunitiesAndItWillSho",
                        )}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </td>
              </tr>
            ) : (
              runs.map((run) => (
                <ImportRunRow
                  key={run.id}
                  run={run}
                  isVisible={cols.isVisible}
                />
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function ImportRunRow({
  run,
  isVisible,
}: {
  run: CrmImportRun;
  isVisible: (id: string) => boolean;
}) {
  const t = useTranslations("crm");
  const summary = [
    t("createdTmpl", { count: run.createdCount }),
    t("updatedTmpl", { count: run.updatedCount }),
    t("skipped", { count: run.skippedCount }),
    t("failedTmpl2", { count: run.failedCount }),
  ].join(" · ");

  return (
    <TableRow>
      <TableCell>
        <span className="flex flex-col gap-0.5">
          <span className="truncate font-medium">{run.fileName}</span>
          <span className="text-xs text-muted-foreground">
            {OBJECT_LABELS(t)[run.object]} · {MODE_LABELS(t)[run.mode]}
          </span>
        </span>
      </TableCell>
      {isVisible("status") && (
        <TableCell>
          <Badge
            variant={
              run.status === "failed"
                ? "destructive"
                : run.status === "running"
                  ? "secondary"
                  : run.status === "completed_with_errors"
                    ? "outline"
                    : "default"
            }
          >
            {STATUS_LABELS(t)[run.status]}
          </Badge>
        </TableCell>
      )}
      {isVisible("records") && (
        <TableCell>
          <span className="text-sm text-muted-foreground">
            {run.totalRows} rows · {summary}
          </span>
        </TableCell>
      )}
      {isVisible("started") && (
        <TableCell>
          <span className="text-sm text-muted-foreground">
            {formatDateTime(run.startedAt)}
          </span>
        </TableCell>
      )}
      {isVisible("completed") && (
        <TableCell>
          <span className="text-sm text-muted-foreground">
            {run.completedAt === null ? "—" : formatDateTime(run.completedAt)}
          </span>
        </TableCell>
      )}
    </TableRow>
  );
}
