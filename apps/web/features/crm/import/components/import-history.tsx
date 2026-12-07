"use client";
import { useTranslations } from "next-intl";

import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { CloudUploadIcon } from "lucide-react";
import type { CrmImportStatus } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/ui/table";
import { formatDate } from "@/features/crm/shared";
import {
  ImportStatusBadge,
  importObjectLabel,
} from "@/components/ui/crm-import-run-badges";

const STATUS_OPTIONS = (
  t: (key: string) => string,
): readonly {
  value: "all" | CrmImportStatus;
  label: string;
}[] => [
  { value: "all", label: t("allStatuses") },
  { value: "running", label: t("running") },
  { value: "completed", label: t("completed") },
  { value: "completed_with_errors", label: t("withErrors") },
  { value: "failed", label: t("failed") },
];

/**
 * The workspace's import runs, newest first, with a client-side status
 * filter. Rows keep the counts even while a run is still going.
 */
export function ImportHistory() {
  const t = useTranslations("crm");
  const {
    data: { importRuns },
  } = useSuspenseQuery(orpc.crm.listImportRuns.queryOptions());
  const [status, setStatus] = useState<"all" | CrmImportStatus>("all");

  const filtered =
    status === "all"
      ? importRuns
      : importRuns.filter((run) => run.status === status);

  return (
    <section aria-label={t("previousImports")} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4 px-0.5">
        <h2 className="text-sm font-medium">{t("previousImports")}</h2>
        <Select
          value={status}
          onValueChange={(value) => {
            if (value === null) return;
            setStatus(value as "all" | CrmImportStatus);
          }}
        >
          <SelectTrigger
            size="sm"
            aria-label={t("filterByStatus")}
            className="w-40"
          >
            <SelectValue>
              {(value: unknown) =>
                STATUS_OPTIONS(t).find((option) => option.value === value)
                  ?.label ?? t("allStatuses")
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS(t).map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {importRuns.length === 0 ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CloudUploadIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("noImportsYet")}</EmptyTitle>
            <EmptyDescription>
              {t("startACsvImportAndItsHistoryShowsUpHere")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t("file")}</TableHead>
                <TableHead>By</TableHead>
                <TableHead>{t("status")}</TableHead>
                <TableHead>{t("objects")}</TableHead>
                <TableHead>{t("records")}</TableHead>
                <TableHead>{t("started")}</TableHead>
                <TableHead>{t("completed")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((run) => (
                <TableRow key={run.id}>
                  <TableCell className="max-w-48 truncate font-medium">
                    {run.fileName}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {run.createdByName ?? "—"}
                  </TableCell>
                  <TableCell>
                    <ImportStatusBadge status={run.status} />
                  </TableCell>
                  <TableCell>{importObjectLabel(run.object, t)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {run.totalRows} found, {run.createdCount} created,{" "}
                    {run.updatedCount} updated, {run.failedCount} failed
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(run.startedAt)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {run.completedAt ? formatDate(run.completedAt) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
