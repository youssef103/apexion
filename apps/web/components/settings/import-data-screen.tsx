"use client";
import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useSuspenseQuery } from "@tanstack/react-query";
import { CloudUploadIcon, FileSpreadsheetIcon, SearchIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  FieldError,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import type { CrmImportRun, CrmImportStatus } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { crmErrorMessage, formatDate } from "@/features/crm/shared";
import {
  ImportStatusBadge,
  importModeLabel,
  importObjectLabel,
} from "@/components/ui/crm-import-run-badges";

/**
 * The settings surface for CSV imports. The full wizard stays in the CRM;
 * this screen surfaces its existing run history and links into it.
 */
export function ImportDataScreen() {
  const t = useTranslations("settings");
  const cols = useTableColumns("settings-import-history", [
    { id: "file", label: t("importData.file"), locked: true },
    { id: "by", label: t("importData.by") },
    { id: "status", label: t("importData.status") },
    { id: "objects", label: t("importData.objects") },
    { id: "mode", label: t("importData.mode") },
    { id: "records", label: t("importData.records") },
    { id: "errors", label: t("importData.errors") },
    { id: "started", label: t("importData.started") },
    { id: "actions", label: t("importData.actions"), locked: true },
  ]);
  const tc = useTranslations("crm");
  const {
    data: { importRuns },
  } = useSuspenseQuery(orpc.crm.listImportRuns.queryOptions());
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | CrmImportStatus>("all");
  const [selected, setSelected] = useState<CrmImportRun | null>(null);
  const [detail, setDetail] = useState<CrmImportRun | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const needle = search.trim().toLowerCase();
  const runs = [...importRuns]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .filter(
      (run) =>
        (status === "all" || run.status === status) &&
        (needle === "" ||
          run.fileName.toLowerCase().includes(needle) ||
          (run.createdByName ?? "").toLowerCase().includes(needle)),
    );

  const openDetails = async (run: CrmImportRun) => {
    setSelected(run);
    setDetail(null);
    setDetailError(null);
    setLoadingDetail(true);
    const [error, data] = await safe(client.crm.getImportRun({ id: run.id }));
    setLoadingDetail(false);
    if (error) {
      setDetailError(crmErrorMessage(error, t("importData.detailFailed")));
      return;
    }
    setDetail(data);
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("importData.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("importData.description")}
        </p>
      </header>

      <section aria-label={t("importData.methodLabel")}>
        <h3 className="mb-2 px-0.5 text-sm font-medium">
          {t("importData.methodLabel")}
        </h3>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
          <span className="flex items-start gap-3">
            <span className="rounded-lg bg-muted p-2">
              <FileSpreadsheetIcon
                className="size-5 text-muted-foreground"
                aria-hidden
              />
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-sm font-medium">
                {t("importData.csvTitle")}
              </span>
              <span className="max-w-md text-sm text-muted-foreground">
                {t("importData.csvDescription")}
              </span>
            </span>
          </span>
          <Button
            nativeButton={false}
            render={<Link href="/dashboard/crm/imports" />}
          >
            {t("importData.startImport")}
          </Button>
        </div>
      </section>

      <section
        aria-label={t("importData.historyLabel")}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-end justify-between gap-3 px-0.5">
          <div className="flex flex-col gap-0.5">
            <h3 className="text-sm font-medium">
              {t("importData.historyLabel")}
            </h3>
            <p className="text-sm text-muted-foreground">
              {t("importData.historyDescription")}
            </p>
          </div>
          <span className="flex flex-wrap items-center gap-2">
            <ManageFieldsButton manager={cols.managerProps} />
            <InputGroup className="w-56 bg-background">
              <InputGroupAddon align="inline-start">
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("importData.searchPlaceholder")}
                aria-label={t("importData.searchLabel")}
              />
            </InputGroup>
            <Select
              value={status}
              onValueChange={(value) => {
                if (value === null) return;
                setStatus(value as "all" | CrmImportStatus);
              }}
            >
              <SelectTrigger
                size="sm"
                aria-label={t("importData.filterLabel")}
                className="w-40"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(
                  [
                    "all",
                    "running",
                    "completed",
                    "completed_with_errors",
                    "failed",
                  ] as const
                ).map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`importData.statuses.${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </span>
        </div>

        {importRuns.length === 0 ? (
          <Empty className="bg-card ring-1 ring-foreground/10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CloudUploadIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>{t("importData.emptyTitle")}</EmptyTitle>
              <EmptyDescription>
                {t("importData.emptyDescription")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : runs.length === 0 ? (
          <Empty className="bg-card ring-1 ring-foreground/10">
            <EmptyHeader>
              <EmptyTitle>{t("importData.emptySearchTitle")}</EmptyTitle>
              <EmptyDescription>
                {t("importData.emptySearchDescription")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">
                      {t("importData.file")}
                    </th>
                    {cols.isVisible("by") && (
                      <th className="px-4 py-3 font-medium">
                        {t("importData.by")}
                      </th>
                    )}
                    {cols.isVisible("status") && (
                      <th className="px-4 py-3 font-medium">
                        {t("importData.status")}
                      </th>
                    )}
                    {cols.isVisible("objects") && (
                      <th className="px-4 py-3 font-medium">
                        {t("importData.objects")}
                      </th>
                    )}
                    {cols.isVisible("mode") && (
                      <th className="px-4 py-3 font-medium">
                        {t("importData.mode")}
                      </th>
                    )}
                    {cols.isVisible("records") && (
                      <th className="px-4 py-3 font-medium">
                        {t("importData.records")}
                      </th>
                    )}
                    {cols.isVisible("errors") && (
                      <th className="px-4 py-3 font-medium">
                        {t("importData.errors")}
                      </th>
                    )}
                    {cols.isVisible("started") && (
                      <th className="px-4 py-3 font-medium">
                        {t("importData.started")}
                      </th>
                    )}
                    <th className="px-4 py-3 text-right font-medium">
                      {t("importData.actions")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {runs.map((run) => (
                    <tr key={run.id}>
                      <td className="max-w-48 truncate px-4 py-3 font-medium">
                        {run.fileName}
                      </td>
                      {cols.isVisible("by") && (
                        <td className="px-4 py-3 text-muted-foreground">
                          {run.createdByName ?? "—"}
                        </td>
                      )}
                      {cols.isVisible("status") && (
                        <td className="px-4 py-3">
                          <ImportStatusBadge status={run.status} />
                        </td>
                      )}
                      {cols.isVisible("objects") && (
                        <td className="px-4 py-3">
                          {importObjectLabel(run.object, tc)}
                        </td>
                      )}
                      {cols.isVisible("mode") && (
                        <td className="px-4 py-3 text-muted-foreground">
                          {importModeLabel(run.mode, tc)}
                        </td>
                      )}
                      {cols.isVisible("records") && (
                        <td className="px-4 py-3 text-muted-foreground">
                          {t("importData.recordSummary", {
                            found: run.totalRows,
                            created: run.createdCount,
                            updated: run.updatedCount,
                          })}
                        </td>
                      )}
                      {cols.isVisible("errors") && (
                        <td className="px-4 py-3">
                          {run.failedCount > 0 ? (
                            <span className="text-destructive">
                              {run.failedCount}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </td>
                      )}
                      {cols.isVisible("started") && (
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatDate(run.startedAt)}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void openDetails(run)}
                        >
                          {t("importData.details")}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (open) return;
          setSelected(null);
          setDetail(null);
          setDetailError(null);
        }}
      >
        <DialogContent showCloseButton className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {selected?.fileName ?? t("importData.details")}
            </DialogTitle>
            <DialogDescription>
              {selected
                ? t("importData.detailsDescription", {
                    object: importObjectLabel(selected.object, tc),
                    mode: importModeLabel(selected.mode, tc),
                    date: formatDate(selected.startedAt),
                  })
                : t("importData.details")}
            </DialogDescription>
          </DialogHeader>
          {loadingDetail ? (
            <LoadingRegion label={t("common.loading")}>
              <SkeletonRows rows={4} />
            </LoadingRegion>
          ) : null}
          {detailError !== null ? <FieldError>{detailError}</FieldError> : null}
          {detail !== null ? (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <div>
                  <p className="text-muted-foreground">
                    {t("importData.found")}
                  </p>
                  <p className="font-medium">{detail.totalRows}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">
                    {t("importData.created")}
                  </p>
                  <p className="font-medium">{detail.createdCount}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">
                    {t("importData.updated")}
                  </p>
                  <p className="font-medium">{detail.updatedCount}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">
                    {t("importData.failed")}
                  </p>
                  <p className="font-medium">{detail.failedCount}</p>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                {t("importData.skipped", { count: detail.skippedCount })} ·{" "}
                {detail.completedAt
                  ? t("importData.completedOn", {
                      date: formatDate(detail.completedAt),
                    })
                  : t("importData.notCompleted")}
              </p>
              {detail.errors.length > 0 ? (
                <div className="max-h-48 overflow-y-auto rounded-lg bg-muted/40 p-3 text-sm ring-1 ring-foreground/10">
                  <p className="mb-2 font-medium">
                    {t("importData.failedRows")}
                  </p>
                  <ul className="flex flex-col gap-1">
                    {detail.errors.map((entry, index) => (
                      <li key={`${entry.row}-${index}`}>
                        <span className="text-muted-foreground">
                          {t("importData.row", { row: entry.row })}{" "}
                        </span>
                        {entry.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
