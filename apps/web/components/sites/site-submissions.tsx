"use client";

import { safe } from "@orpc/client";
import {
  keepPreviousData,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Input,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import type { SiteField, SiteKind } from "@systemcraft/shared";
import { DownloadIcon, SearchIcon, XIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMergeCatalog } from "@/components/ui/merge-fields";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { client, orpc } from "@/lib/orpc/client";
import {
  CSV_EXPORT_LIMIT,
  CSV_PAGE_SIZE,
  buildSubmissionRows,
  csvFilename,
  dayBoundary,
  describeAnswers,
  isRangeInverted,
  summarizeAnswers,
  toCsv,
  type AnswerDef,
  type CsvSubmission,
} from "./submissions-logic";
import { EmptyState, SectionCard, sitesPressClass } from "./sites-ui";

const PAGE_SIZE = 25;

type Scope = { kind: SiteKind } | { objectId: string };
type ObjectDefs = { name: string; fields: AnswerDef[] };

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

type DetailItem = {
  id: string;
  objectId: string;
  createdAt: string;
  data: Record<string, unknown>;
  score: number | null;
  resultLabel: string | null;
};

export function SiteSubmissions(scope: Scope) {
  const t = useTranslations("sites");
  const tm = useTranslations("marketing");
  const format = useFormatter();
  const { customFields } = useMergeCatalog();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<DetailItem | null>(null);
  const [exportState, setExportState] = useState<
    | { phase: "idle" }
    | { phase: "running" }
    | { phase: "done"; count: number; total: number }
    | { phase: "error" }
  >({ phase: "idle" });

  const search = useDebounced(searchInput.trim(), 300);
  const inverted = isRangeInverted(from, to);
  const fromIso = inverted ? undefined : dayBoundary(from, "start");
  const toIso = inverted ? undefined : dayBoundary(to, "end");
  const filtered = Boolean(search || fromIso || toIso);
  const objectScoped = "objectId" in scope;
  const cols = useTableColumns(
    objectScoped ? "site-submissions-object" : "site-submissions",
    [
      { id: "submitted", label: t("submissions.submitted"), locked: true },
      ...(objectScoped ? [] : [{ id: "form", label: t("submissions.form") }]),
      { id: "answers", label: t("submissions.answers") },
      { id: "result", label: t("submissions.result") },
    ],
  );
  const filters = { ...scope, search, from: fromIso, to: toIso };

  const { data, isPending, isFetching, error, refetch } = useQuery({
    ...orpc.sites.listSubmissions.queryOptions({
      input: { ...filters, page, pageSize: PAGE_SIZE },
    }),
    placeholderData: keepPreviousData,
  });

  const scopedId = "objectId" in scope ? scope.objectId : null;
  const objectIds = useMemo(() => {
    const ids = new Set<string>();
    if (scopedId) ids.add(scopedId);
    for (const item of data?.items ?? []) ids.add(item.objectId);
    return [...ids];
  }, [data?.items, scopedId]);
  const docs = useQueries({
    queries: objectIds.map((id) => ({
      ...orpc.sites.get.queryOptions({ input: { id } }),
      staleTime: 60_000,
    })),
  });
  // The CRM field an answer fills is shown next to its label, so a column
  // reads "Phone number (CRM: Phone)" in the table, detail and CSV.
  const answerDef = useCallback(
    (field: SiteField): AnswerDef => {
      const target = field.crmField;
      if (!target) return { id: field.id, label: field.label };
      const key = target.slice(target.indexOf(".") + 1);
      const name = target.startsWith("contact.")
        ? tm(`mergeFields.contact.${key}`)
        : (customFields.find((item) => item.slug === key)?.name ?? key);
      return {
        id: field.id,
        label: field.label,
        mapped: t("submissions.mappedTo", { name }),
      };
    },
    [customFields, t, tm],
  );
  const defsByObject = useMemo(() => {
    const map = new Map<string, ObjectDefs>();
    docs.forEach((query, index) => {
      const detail = query.data;
      if (!detail) return;
      const document = detail.document;
      const fields =
        document.kind === "forms" ||
        document.kind === "surveys" ||
        document.kind === "quizzes"
          ? document.fields.map(answerDef)
          : [];
      map.set(objectIds[index]!, { name: detail.name, fields });
    });
    return map;
  }, [answerDef, docs, objectIds]);

  const words = {
    yes: t("submissions.yes"),
    no: t("submissions.no"),
    removed: t("submissions.removedField"),
  };
  const total = data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const items = data?.items ?? [];
  const firstShown = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(total, page * PAGE_SIZE);

  const clearFilters = () => {
    setSearchInput("");
    setFrom("");
    setTo("");
    setPage(1);
  };

  const exportCsv = async () => {
    setExportState({ phase: "running" });
    try {
      const all: CsvSubmission[] = [];
      let grandTotal = 0;
      for (let current = 1; all.length < CSV_EXPORT_LIMIT; current += 1) {
        const [err, result] = await safe(
          client.sites.listSubmissions({
            ...filters,
            page: current,
            pageSize: CSV_PAGE_SIZE,
          }),
        );
        if (err) throw err;
        grandTotal = result.total;
        all.push(...result.items);
        if (result.items.length < CSV_PAGE_SIZE || all.length >= result.total) {
          break;
        }
      }
      const rows = all.slice(0, CSV_EXPORT_LIMIT);
      const defs = new Map(defsByObject);
      const missing = [...new Set(rows.map((row) => row.objectId))].filter(
        (id) => !defs.has(id),
      );
      await Promise.all(
        missing.map(async (id) => {
          try {
            const detail = await queryClient.fetchQuery(
              orpc.sites.get.queryOptions({ input: { id } }),
            );
            const document = detail.document;
            defs.set(id, {
              name: detail.name,
              fields:
                document.kind === "forms" ||
                document.kind === "surveys" ||
                document.kind === "quizzes"
                  ? document.fields.map(answerDef)
                  : [],
            });
          } catch {
            // Rows from a deleted object export with raw field ids.
          }
        }),
      );
      const csv = toCsv(
        buildSubmissionRows(
          rows,
          defs,
          {
            submitted: t("submissions.submitted"),
            form: t("submissions.form"),
            score: t("submissions.score"),
            result: t("submissions.result"),
            removed: t("submissions.removedField"),
          },
          words,
          !objectScoped,
        ),
      );
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = csvFilename(
        objectScoped ? (defs.get(scope.objectId)?.name ?? "") : "submissions",
        new Date(),
      );
      window.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setExportState({ phase: "done", count: rows.length, total: grandTotal });
    } catch {
      setExportState({ phase: "error" });
    }
  };

  const detailDefs = selected ? defsByObject.get(selected.objectId) : undefined;
  const detailRows = selected
    ? describeAnswers(selected.data, detailDefs?.fields, words)
    : [];

  return (
    <SectionCard
      title={t("submissions.title")}
      description={t("submissions.description")}
    >
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <SearchIcon
            className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={t("submissions.search")}
            placeholder={t("submissions.search")}
            className="ps-8"
            maxLength={120}
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("submissions.from")}
          <Input
            type="date"
            value={from}
            max={to || undefined}
            aria-invalid={inverted || undefined}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("submissions.to")}
          <Input
            type="date"
            value={to}
            min={from || undefined}
            aria-invalid={inverted || undefined}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
          />
        </label>
        {searchInput || from || to ? (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <XIcon className="size-3.5" aria-hidden />{" "}
            {t("submissions.clearFilters")}
          </Button>
        ) : null}
        <ManageFieldsButton manager={cols.managerProps} className="ms-auto" />
        <Button
          variant="outline"
          size="sm"
          disabled={total === 0 || exportState.phase === "running"}
          onClick={exportCsv}
        >
          <DownloadIcon className="size-3.5" aria-hidden />{" "}
          {exportState.phase === "running"
            ? t("submissions.exporting")
            : t("submissions.exportCsv")}
        </Button>
      </div>
      {inverted ? (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {t("submissions.rangeInvalid")}
        </p>
      ) : null}
      {exportState.phase === "done" ? (
        <p role="status" className="mb-3 text-xs text-muted-foreground">
          {exportState.total > exportState.count
            ? t("submissions.exportTruncated", {
                count: exportState.count,
                total: exportState.total,
              })
            : t("submissions.exportDone", { count: exportState.count })}
        </p>
      ) : null}
      {exportState.phase === "error" ? (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {t("submissions.exportFailed")}
        </p>
      ) : null}

      {error && !data ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-sm text-destructive">
            {error.message || t("submissions.loadFailed")}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t("common.tryAgain")}
          </Button>
        </div>
      ) : isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : items.length ? (
        <div
          className={isFetching ? "opacity-70 transition-opacity" : undefined}
          aria-busy={isFetching || undefined}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("submissions.submitted")}</TableHead>
                {objectScoped || !cols.isVisible("form") ? null : (
                  <TableHead>{t("submissions.form")}</TableHead>
                )}
                {cols.isVisible("answers") && (
                  <TableHead>{t("submissions.answers")}</TableHead>
                )}
                {cols.isVisible("result") && (
                  <TableHead>{t("submissions.result")}</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const defs = defsByObject.get(item.objectId);
                const rows = describeAnswers(item.data, defs?.fields, words);
                const summary = summarizeAnswers(rows);
                const date = format.dateTime(new Date(item.createdAt), {
                  dateStyle: "medium",
                  timeStyle: "short",
                });
                return (
                  <TableRow
                    key={item.id}
                    className="cursor-pointer"
                    onClick={() => setSelected(item)}
                  >
                    <TableCell className="whitespace-nowrap">
                      <button
                        type="button"
                        className={`${sitesPressClass} -mx-1 rounded px-1 text-start underline-offset-4 hover:underline`}
                        aria-label={t("submissions.openDetails", { date })}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelected(item);
                        }}
                      >
                        {date}
                      </button>
                    </TableCell>
                    {objectScoped || !cols.isVisible("form") ? null : (
                      <TableCell className="max-w-48 truncate">
                        {defs?.name ?? "—"}
                      </TableCell>
                    )}
                    {cols.isVisible("answers") && (
                      <TableCell className="max-w-lg break-words whitespace-normal">
                        {summary.shown.length ? (
                          <span>
                            {summary.shown.map((row, index) => (
                              <span key={row.id}>
                                {index > 0 ? (
                                  <span className="text-muted-foreground">
                                    {" "}
                                    ·{" "}
                                  </span>
                                ) : null}
                                {row.known ? (
                                  <span className="text-muted-foreground">
                                    {row.label}
                                    {row.mapped ? ` (${row.mapped})` : ""}:{" "}
                                  </span>
                                ) : null}
                                {row.value}
                              </span>
                            ))}
                            {summary.more > 0 ? (
                              <span className="text-muted-foreground">
                                {" "}
                                {t("submissions.more", { count: summary.more })}
                              </span>
                            ) : null}
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                    )}
                    {cols.isVisible("result") && (
                      <TableCell className="whitespace-nowrap">
                        {item.score ?? "—"}
                        {item.resultLabel ? ` · ${item.resultLabel}` : ""}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : filtered ? (
        <EmptyState
          title={t("submissions.noMatches")}
          action={
            <Button variant="outline" size="sm" onClick={clearFilters}>
              {t("submissions.clearFilters")}
            </Button>
          }
        />
      ) : (
        <EmptyState
          title={t("submissions.empty")}
          description={t("submissions.emptyHint")}
        />
      )}

      {total > 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground tabular-nums">
            {t("submissions.showing", {
              from: firstShown,
              to: lastShown,
              total,
            })}
          </p>
          {lastPage > 1 ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                {t("common.previous")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= lastPage}
                onClick={() => setPage((current) => current + 1)}
              >
                {t("common.next")}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <Sheet
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent className="overflow-y-auto sm:max-w-md">
          {selected ? (
            <>
              <SheetHeader>
                <SheetTitle>{t("submissions.detailTitle")}</SheetTitle>
                <SheetDescription>
                  {format.dateTime(new Date(selected.createdAt), {
                    dateStyle: "long",
                    timeStyle: "short",
                  })}
                  {detailDefs ? ` · ${detailDefs.name}` : ""}
                </SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-4 px-4 pb-6">
                {selected.score !== null || selected.resultLabel ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {selected.score !== null ? (
                      <Badge variant="secondary">
                        {t("submissions.score")}: {selected.score}
                      </Badge>
                    ) : null}
                    {selected.resultLabel ? (
                      <Badge>{selected.resultLabel}</Badge>
                    ) : null}
                  </div>
                ) : null}
                {detailRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("submissions.answerEmpty")}
                  </p>
                ) : (
                  <dl className="flex flex-col gap-3">
                    {detailRows.map((row) => (
                      <div key={row.id}>
                        <dt className="text-xs text-muted-foreground">
                          {row.label}
                          {row.mapped ? ` · ${row.mapped}` : ""}
                        </dt>
                        <dd className="text-sm break-words whitespace-pre-wrap">
                          {row.value || (
                            <span className="text-muted-foreground">
                              {t("submissions.answerEmpty")}
                            </span>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </SectionCard>
  );
}
