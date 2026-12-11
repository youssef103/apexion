"use client";
import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { useTranslations } from "next-intl";

import { client, orpc } from "@/lib/orpc/client";
import { safe } from "@orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { InboxIcon, Loader2Icon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Input,
  Progress,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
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
  CRM_BULK_JOB_ACTIONS,
  CRM_BULK_JOB_STATUSES,
  type CrmBulkJob,
} from "@systemcraft/shared";
import { TablePagination } from "@/components/ui/table-kit/pagination";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";

type BulkStatus = (typeof CRM_BULK_JOB_STATUSES)[number];
type BulkAction = (typeof CRM_BULK_JOB_ACTIONS)[number];

const POLL_MS = 3000;

const ACTION_LABELS = (
  t: (key: string) => string,
): Record<BulkAction, string> => ({
  update_stage: t("updateStage"),
  update_status: t("updateStatus"),
  update_owner: t("updateOwner"),
  delete: t("delete"),
  add_tag: t("addTag"),
  remove_tag: t("removeTag"),
});

const STATUS_LABELS = (
  t: (key: string) => string,
): Record<BulkStatus, string> => ({
  queued: t("queued"),
  running: t("running"),
  completed: t("completed"),
  failed: t("failed"),
});

const dateTimeFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

function statusVariant(
  status: BulkStatus,
): "secondary" | "default" | "destructive" | "outline" {
  switch (status) {
    case "queued":
      return "outline";
    case "running":
      return "secondary";
    case "completed":
      return "default";
    case "failed":
      return "destructive";
    default: {
      const unhandled: never = status;
      throw new Error(`Unhandled bulk job status: ${String(unhandled)}`);
    }
  }
}

export default function BulkActionsTab() {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const cols = useTableColumns("crm-opportunity-bulk-actions", [
    { id: "actionLabel", label: t("actionLabel"), locked: true },
    { id: "operation", label: t("operation") },
    { id: "status", label: t("status") },
    { id: "user", label: t("user") },
    { id: "created", label: t("created") },
    { id: "completed", label: t("completed") },
    { id: "statistics", label: t("statistics") },
    { id: "actions", label: t("actions"), locked: true },
  ]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState<BulkStatus | "all">("all");
  const [action, setAction] = useState<BulkAction | "all">("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [liveJobs, setLiveJobs] = useState<Record<string, CrmBulkJob>>({});

  const listInput = {
    page,
    pageSize,
    from: from || undefined,
    to: to || undefined,
    status: status === "all" ? undefined : status,
    action: action === "all" ? undefined : action,
  };
  const jobsQuery = useQuery(
    orpc.crm.listBulkJobs.queryOptions({ input: listInput }),
  );
  const nextPageQuery = useQuery(
    orpc.crm.listBulkJobs.queryOptions({
      input: { ...listInput, page: page + 1, pageSize: 1 },
    }),
  );
  const jobs = useMemo(() => jobsQuery.data?.jobs ?? [], [jobsQuery.data]);

  useEffect(() => {
    const activeIds = jobs
      .filter((job) => job.status === "queued" || job.status === "running")
      .map((job) => job.id);
    if (activeIds.length === 0) return;

    let cancelled = false;
    async function poll() {
      const details = await Promise.all(
        activeIds.map(async (id) => {
          const [error, detail] = await safe(client.crm.getBulkJob({ id }));
          return error || !detail ? null : detail;
        }),
      );
      if (cancelled) return;
      const terminal = details.some(
        (detail) =>
          detail &&
          (detail.status === "completed" || detail.status === "failed"),
      );
      setLiveJobs((current) => {
        const next = { ...current };
        for (const detail of details) {
          if (detail) next[detail.id] = detail;
        }
        return next;
      });
      if (terminal) {
        void queryClient.invalidateQueries({
          queryKey: orpc.crm.listBulkJobs.key(),
        });
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [jobs, queryClient]);

  const merged = useMemo(
    () =>
      jobs.map((job) =>
        liveJobs[job.id] ? { ...job, ...liveJobs[job.id] } : job,
      ),
    [jobs, liveJobs],
  );

  function resetPage() {
    setPage(1);
  }

  const hasNextPage = (nextPageQuery.data?.jobs.length ?? 0) > 0;
  const pageCount = page + (hasNextPage ? 1 : 0);
  const safePage = page;
  const visible = merged;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {t("bulkOperationsOnYourOpportunitiesMostRecentFirst")}
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="bulk-from" className="text-xs text-muted-foreground">
            {t("from")}
          </label>
          <Input
            id="bulk-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => {
              setFrom(event.target.value);
              resetPage();
            }}
            className="w-40"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="bulk-to" className="text-xs text-muted-foreground">
            To
          </label>
          <Input
            id="bulk-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => {
              setTo(event.target.value);
              resetPage();
            }}
            className="w-40"
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">{t("status")}</span>
          <Select
            value={status}
            onValueChange={(value) => {
              if (
                value === "all" ||
                CRM_BULK_JOB_STATUSES.includes(value as BulkStatus)
              ) {
                setStatus(value as BulkStatus | "all");
                resetPage();
              }
            }}
          >
            <SelectTrigger className="w-36" aria-label={t("status")}>
              <SelectValue>
                {(value: unknown) =>
                  value === "all"
                    ? t("allStatuses")
                    : (STATUS_LABELS(t)[value as BulkStatus] ??
                      String(value ?? ""))
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("allStatuses")}</SelectItem>
              {CRM_BULK_JOB_STATUSES.map((option) => (
                <SelectItem key={option} value={option}>
                  {STATUS_LABELS(t)[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">{t("action")}</span>
          <Select
            value={action}
            onValueChange={(value) => {
              if (
                value === "all" ||
                CRM_BULK_JOB_ACTIONS.includes(value as BulkAction)
              ) {
                setAction(value as BulkAction | "all");
                resetPage();
              }
            }}
          >
            <SelectTrigger className="w-40" aria-label={t("action")}>
              <SelectValue>
                {(value: unknown) =>
                  value === "all"
                    ? t("allActions")
                    : (ACTION_LABELS(t)[value as BulkAction] ??
                      String(value ?? ""))
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("allActions")}</SelectItem>
              {CRM_BULK_JOB_ACTIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {ACTION_LABELS(t)[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ManageFieldsButton manager={cols.managerProps} className="ms-auto" />
      </div>

      <div className="overflow-hidden rounded-xl border bg-background">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-40">{t("actionLabel")}</TableHead>
                {cols.isVisible("operation") && (
                  <TableHead className="w-36">{t("operation")}</TableHead>
                )}
                {cols.isVisible("status") && (
                  <TableHead className="w-28">{t("status")}</TableHead>
                )}
                {cols.isVisible("user") && (
                  <TableHead className="w-24">{t("user")}</TableHead>
                )}
                {cols.isVisible("created") && (
                  <TableHead className="w-44">{t("created")}</TableHead>
                )}
                {cols.isVisible("completed") && (
                  <TableHead className="w-44">{t("completed")}</TableHead>
                )}
                {cols.isVisible("statistics") && (
                  <TableHead className="w-56">{t("statistics")}</TableHead>
                )}
                <TableHead className="w-32 text-end">{t("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobsQuery.isPending ? (
                <TableRow>
                  <TableCell
                    colSpan={cols.visibleIds.length}
                    className="h-24 text-center text-sm text-muted-foreground"
                  >
                    <LoadingRegion label={t("loadingBulkActions")}>
                      <SkeletonRows rows={3} />
                    </LoadingRegion>
                  </TableCell>
                </TableRow>
              ) : visible.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={cols.visibleIds.length} className="p-0">
                    <Empty className="py-16">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <InboxIcon />
                        </EmptyMedia>
                        <EmptyTitle>{t("noBulkActionsFound")}</EmptyTitle>
                        <EmptyDescription>
                          {t(
                            "bulkEditsToOpportunitiesWillShowUpHereWithTheirResults",
                          )}
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : (
                visible.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell className="font-medium">
                      {ACTION_LABELS(t)[job.action]}
                    </TableCell>
                    {cols.isVisible("operation") && (
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {job.action}
                      </TableCell>
                    )}
                    {cols.isVisible("status") && (
                      <TableCell>
                        <Badge variant={statusVariant(job.status)}>
                          {job.status === "running" ||
                          job.status === "queued" ? (
                            <Loader2Icon className="animate-spin" aria-hidden />
                          ) : null}
                          {STATUS_LABELS(t)[job.status]}
                        </Badge>
                      </TableCell>
                    )}
                    {cols.isVisible("user") && (
                      <TableCell className="text-sm text-muted-foreground">
                        {t("you")}
                      </TableCell>
                    )}
                    {cols.isVisible("created") && (
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDateTime(job.createdAt)}
                      </TableCell>
                    )}
                    {cols.isVisible("completed") && (
                      <TableCell className="text-sm text-muted-foreground">
                        {job.completedAt
                          ? formatDateTime(job.completedAt)
                          : "—"}
                      </TableCell>
                    )}
                    {cols.isVisible("statistics") && (
                      <TableCell>
                        <div className="flex flex-col gap-1.5">
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {job.processed}/{job.total} processed ·{" "}
                            {job.succeeded} ok · {job.failed} failed
                          </span>
                          <Progress
                            value={
                              job.total > 0
                                ? Math.round((job.processed / job.total) * 100)
                                : 0
                            }
                            className="h-1.5"
                            aria-label={t("ofTargetsProcessed", {
                              processed: job.processed,
                              total: job.total,
                            })}
                          />
                        </div>
                      </TableCell>
                    )}
                    <TableCell className="text-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedId(job.id)}
                      >
                        {t("viewResults")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        <div className="border-t px-4 py-3">
          <TablePagination
            page={safePage}
            pageCount={pageCount}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setPageSize(size);
              resetPage();
            }}
          />
        </div>
      </div>

      {selectedId ? (
        <BulkJobDrawer jobId={selectedId} onClose={() => setSelectedId(null)} />
      ) : null}
    </div>
  );
}

function BulkJobDrawer({
  jobId,
  onClose,
}: {
  jobId: string;
  onClose: () => void;
}) {
  const t = useTranslations("crm");
  const detailQuery = useQuery(
    orpc.crm.getBulkJob.queryOptions({
      input: { id: jobId },
      refetchInterval: (query) => {
        const job = query.state.data;
        return job && (job.status === "queued" || job.status === "running")
          ? POLL_MS
          : false;
      },
    }),
  );
  const job = detailQuery.data;

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b">
          <SheetTitle>{t("bulkJobResults")}</SheetTitle>
          <SheetDescription>
            {job ? (
              ACTION_LABELS(t)[job.action]
            ) : (
              <span className="sr-only">{t("loadingResults")}</span>
            )}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
          {detailQuery.isPending ? (
            <LoadingRegion label={t("loadingResults")}>
              <SkeletonRows rows={5} />
            </LoadingRegion>
          ) : !job ? (
            <p className="text-sm text-destructive">
              {t("couldnTLoadThisBulkJob")}
            </p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-border ring-1 ring-foreground/10">
                <div className="bg-card px-3 py-2.5">
                  <dt className="text-xs text-muted-foreground">
                    {t("status")}
                  </dt>
                  <dd className="mt-0.5 text-sm font-medium">
                    {STATUS_LABELS(t)[job.status]}
                  </dd>
                </div>
                <div className="bg-card px-3 py-2.5">
                  <dt className="text-xs text-muted-foreground">
                    {t("targets")}
                  </dt>
                  <dd className="mt-0.5 text-sm font-medium tabular-nums">
                    {job.processed}/{job.total}
                  </dd>
                </div>
                <div className="bg-card px-3 py-2.5">
                  <dt className="text-xs text-muted-foreground">
                    {t("succeeded")}
                  </dt>
                  <dd className="mt-0.5 text-sm font-medium tabular-nums">
                    {job.succeeded}
                  </dd>
                </div>
                <div className="bg-card px-3 py-2.5">
                  <dt className="text-xs text-muted-foreground">
                    {t("failed")}
                  </dt>
                  <dd className="mt-0.5 text-sm font-medium tabular-nums">
                    {job.failed}
                  </dd>
                </div>
              </dl>
              {job.error ? (
                <p
                  role="alert"
                  className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive"
                >
                  {job.error}
                </p>
              ) : null}
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold tracking-[-0.01em]">
                  {t("perTargetResults")}
                </h3>
                {job.results.length === 0 ? (
                  <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                    {t("resultsAppearHereAsTheJobRuns")}
                  </p>
                ) : (
                  <ul className="flex flex-col divide-y overflow-hidden rounded-lg border">
                    {job.results.map((result) => (
                      <li
                        key={result.targetId}
                        className="flex items-start justify-between gap-3 bg-card px-3 py-2.5"
                      >
                        <span className="min-w-0 font-mono text-xs text-muted-foreground">
                          {result.targetId}
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-0.5">
                          <Badge
                            variant={result.success ? "default" : "destructive"}
                          >
                            {result.success ? t("succeeded") : t("failed")}
                          </Badge>
                          {result.message ? (
                            <span className="text-xs text-muted-foreground">
                              {result.message}
                            </span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
