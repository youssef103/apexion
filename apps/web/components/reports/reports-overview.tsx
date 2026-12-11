"use client";

import { useTranslations } from "next-intl";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  EllipsisIcon,
  LockIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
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
import type { ReportListResult } from "@systemcraft/shared";
import { DeleteReportDialog } from "@/components/reports/dialogs/delete-report-dialog";
import { ManagePermissionsDialog } from "@/components/reports/dialogs/manage-permissions-dialog";
import { UnavailableDialog } from "@/components/reports/dialogs/unavailable-dialog";
import { orpc } from "@/lib/orpc/client";
import { reportsNewRoute, reportsTabRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";

export type ReportSort = "reportName" | "frequency" | "createdAt" | "createdBy";

type Column = { key: ReportSort; label: string };

const getColumns = (t: (key: string) => string): readonly Column[] => [
  { key: "reportName", label: t("overview.colReportName") },
  { key: "frequency", label: t("overview.colSchedule") },
  { key: "createdAt", label: t("overview.colCreatedAt") },
  { key: "createdBy", label: t("overview.colCreatedBy") },
];

const getFrequencyLabels = (
  t: (key: string) => string,
): Record<string, string> => ({
  not_scheduled: t("common.notScheduled"),
  daily: t("common.daily"),
  weekly: t("common.weekly"),
  monthly: t("common.monthly"),
});

function SortIcon({
  active,
  direction,
}: {
  active: boolean;
  direction: "asc" | "desc";
}) {
  if (!active) return <ArrowUpDownIcon className="size-3.5 opacity-50" />;
  return direction === "asc" ? (
    <ArrowUpIcon className="size-3.5" />
  ) : (
    <ArrowDownIcon className="size-3.5" />
  );
}

export function ReportsOverview({
  data,
  search,
  onSearchChange,
  page,
  onPageChange,
  pageSize,
  onPageSizeChange,
  sort,
  onSortChange,
  direction,
  onDirectionChange,
}: {
  data: ReportListResult;
  search: string;
  onSearchChange: (value: string) => void;
  page: number;
  onPageChange: (page: number) => void;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  sort: ReportSort;
  onSortChange: (sort: ReportSort) => void;
  direction: "asc" | "desc";
  onDirectionChange: (direction: "asc" | "desc") => void;
}) {
  const t = useTranslations("reports");
  const router = useRouter();
  const queryClient = useQueryClient();
  const COLUMNS = getColumns(t);
  const FREQUENCY_LABELS = getFrequencyLabels(t);
  const cols = useTableColumns(
    "reports-overview",
    COLUMNS.map((column) => ({
      id: column.key,
      label: column.label,
      locked: column.key === "reportName",
    })),
  );
  const [deleteTarget, setDeleteTarget] = useState<
    (typeof data.reports)[number] | null
  >(null);
  const [permissionsTarget, setPermissionsTarget] = useState<
    (typeof data.reports)[number] | null
  >(null);
  const [unavailableOpen, setUnavailableOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const duplicate = useMutation(
    orpc.reports.duplicate.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: orpc.reports.key() });
        setActionError(null);
      },
      onError: (cause) => {
        setActionError(
          cause instanceof Error ? cause.message : t("overview.failedClone"),
        );
      },
    }),
  );

  const rows = direction === "asc" ? [...data.reports].reverse() : data.reports;
  const first = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const last = Math.min(data.page * data.pageSize, data.total);
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  function toggleSort(key: ReportSort) {
    if (key === sort) {
      onDirectionChange(direction === "asc" ? "desc" : "asc");
      return;
    }
    onSortChange(key);
    onDirectionChange("desc");
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl tracking-[-0.02em]">
            {t("overview.heading")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("overview.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ManageFieldsButton manager={cols.managerProps} />
          <Button onClick={() => router.push(reportsNewRoute())}>
            <PlusIcon className="size-4" /> {t("overview.newReport")}
          </Button>
        </div>
      </div>

      <div className="relative w-full max-w-sm">
        <SearchIcon className="absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="ps-8"
          placeholder={t("overview.search")}
          aria-label={t("overview.search")}
          value={search}
          onChange={(event) => {
            onSearchChange(event.target.value);
            onPageChange(1);
          }}
        />
      </div>

      {actionError ? (
        <p className="text-sm text-destructive" role="alert">
          {actionError}
        </p>
      ) : null}

      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              {COLUMNS.filter((column) => cols.isVisible(column.key)).map((column) => (
                <TableHead key={column.key}>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 hover:text-foreground"
                    onClick={() => toggleSort(column.key)}
                  >
                    {column.label}
                    <SortIcon
                      active={sort === column.key}
                      direction={direction}
                    />
                  </button>
                </TableHead>
              ))}
              <TableHead className="text-end">
                {t("overview.actions")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map((report) => (
                <TableRow key={report.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`${reportsTabRoute("custom-reports")}/${report.id}`}
                      className="hover:underline"
                    >
                      {report.name}
                    </Link>
                  </TableCell>
                  {cols.isVisible("frequency") && (<TableCell className="text-muted-foreground">
                    {FREQUENCY_LABELS[report.frequency] ?? report.frequency}
                  </TableCell>)}
                  {cols.isVisible("createdAt") && (<TableCell className="text-muted-foreground">
                    {new Date(report.createdAt).toLocaleDateString()}
                  </TableCell>)}
                  {cols.isVisible("createdBy") && (<TableCell className="text-muted-foreground">
                    {report.createdByName}
                  </TableCell>)}
                  <TableCell className="text-end">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("icu.actionsFor", {
                              name: report.name,
                            })}
                          />
                        }
                      >
                        <EllipsisIcon className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => setPermissionsTarget(report)}
                        >
                          <LockIcon className="size-4" />{" "}
                          {t("overview.managePermissions")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={duplicate.isPending}
                          onSelect={() => {
                            if (!duplicate.isPending)
                              duplicate.mutate({ reportId: report.id });
                          }}
                        >
                          <CopyIcon className="size-4" />
                          {duplicate.isPending
                            ? t("overview.cloning")
                            : t("overview.clone")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => setUnavailableOpen(true)}
                        >
                          <CopyIcon className="size-4" />{" "}
                          {t("overview.duplicateOther")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => setDeleteTarget(report)}
                        >
                          <Trash2Icon className="size-4" /> {t("common.delete")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={cols.visibleIds.length + 1}
                  className="py-10 text-center text-muted-foreground"
                >
                  {search.trim() ? t("overview.noMatch") : t("overview.empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <div className="flex items-center gap-2">
          <span>{t("common.rowsPerPage")}</span>
          <Select
            value={String(pageSize)}
            items={[
              { value: "10", label: "10" },
              { value: "20", label: "20" },
              { value: "50", label: "50" },
            ]}
            onValueChange={(value) => {
              onPageSizeChange(Number(value ?? 10));
              onPageChange(1);
            }}
          >
            <SelectTrigger
              className="h-8 w-16"
              aria-label={t("common.rowsPerPage")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10">10</SelectItem>
              <SelectItem value="20">20</SelectItem>
              <SelectItem value="50">50</SelectItem>
            </SelectContent>
          </Select>
          <span className="tabular-nums">
            {first} - {last} of {data.total}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeftIcon className="size-4" /> {t("common.previous")}
          </Button>
          <span className={cn("tabular-nums", "text-foreground")}>
            {page} / {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => onPageChange(page + 1)}
          >
            {t("common.next")} <ChevronRightIcon className="size-4" />
          </Button>
        </div>
      </div>

      <DeleteReportDialog
        report={deleteTarget}
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        onDeleted={() => {
          const remaining = Math.max(0, data.total - 1);
          const lastPage = Math.max(1, Math.ceil(remaining / pageSize));
          if (page > lastPage) onPageChange(lastPage);
        }}
      />
      <ManagePermissionsDialog
        report={permissionsTarget}
        open={!!permissionsTarget}
        onOpenChange={(open) => {
          if (!open) setPermissionsTarget(null);
        }}
      />
      <UnavailableDialog
        open={unavailableOpen}
        onOpenChange={setUnavailableOpen}
        title={t("overview.duplicateTitle")}
        description={t("overview.duplicateDescription")}
      />
    </section>
  );
}
