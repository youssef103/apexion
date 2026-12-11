"use client";

import { safe } from "@orpc/client";
import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQueryClient,
  useQuery,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import {
  DownloadIcon,
  EllipsisIcon,
  CircleAlertIcon,
  LayoutGridIcon,
  LinkIcon,
  ListIcon,
  PencilIcon,
  SearchIcon,
  Trash2Icon,
  CopyIcon,
  XIcon,
} from "lucide-react";
import { QR_CODE_TYPES } from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SiteDocument } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { sitesObjectRoute } from "@/lib/routes";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { cn } from "@/lib/utils";
import { sitesPressClass } from "./sites-ui";
import { downloadQr } from "./qr-download";
import { QrCodeImage, qrPayload } from "./qr-preview";
import { QrCreateButton } from "./qr-wizard";

type QrDocument = Extract<SiteDocument, { kind: "qrCodes" }>;
type Item = { id: string; name: string; status: string; updatedAt: string };

const PAGE_SIZE = 24;

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function QrThumbnail({
  document,
  error,
  unavailable,
}: {
  document: QrDocument | null;
  error: boolean;
  unavailable: string;
}) {
  if (!document && error) {
    return (
      <span
        role="img"
        aria-label={unavailable}
        title={unavailable}
        className="grid size-10 place-items-center rounded border bg-muted text-muted-foreground"
      >
        <CircleAlertIcon className="size-4" aria-hidden />
      </span>
    );
  }
  if (!document) return <Skeleton className="size-10 rounded border" />;
  return (
    <div className="size-10 overflow-hidden rounded border bg-white p-0.5">
      <QrCodeImage
        value={qrPayload(document)}
        design={document.design}
        size={36}
        decorative
      />
    </div>
  );
}

export function QrList() {
  const t = useTranslations("sites");
  const cols = useTableColumns("site-qr-codes", [
    { id: "name", label: t("common.name"), locked: true },
    { id: "type", label: t("common.type") },
    { id: "status", label: t("common.status") },
    { id: "updated", label: t("common.updated") },
    { id: "actions", label: t("list.rowActions"), locked: true },
  ]);
  const [view, setView] = useState<"list" | "grid">("list");
  const [searchInput, setSearchInput] = useState("");
  const [sort, setSort] = useState<"dateUpdated" | "name">("dateUpdated");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<Item[] | null>(null);
  // Row that should receive focus once the delete dialog has closed.
  const focusAfterDelete = useRef<string | null>(null);
  const [notice, setNotice] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);
  const queryClient = useQueryClient();
  const router = useRouter();
  const search = useDebounced(searchInput.trim(), 300);

  const list = useQuery({
    ...orpc.sites.list.queryOptions({
      input: {
        kind: "qrCodes",
        folderId: null,
        view: "list",
        search,
        sort,
        direction: sort === "name" ? "asc" : "desc",
        page,
        pageSize: PAGE_SIZE,
      },
    }),
    placeholderData: keepPreviousData,
  });
  const items = useMemo(() => list.data?.items ?? [], [list.data?.items]);
  const total = list.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // Deleting the last row of the last page leaves `page` past the end: pull it
  // back once fresh data confirms the new total.
  if (list.data && !list.isPlaceholderData && page > lastPage) {
    setPage(lastPage);
  }

  const documents = useQueries({
    queries: items.map((item) => ({
      ...orpc.sites.get.queryOptions({ input: { id: item.id } }),
      staleTime: 60_000,
    })),
  });
  const documentQueries = new Map(
    items.map((item, index) => [item.id, documents[index]]),
  );
  const docById = new Map<string, QrDocument>();
  documents.forEach((query, index) => {
    const item = items[index];
    const doc = query.data?.document;
    if (item && doc?.kind === "qrCodes") docById.set(item.id, doc);
  });
  const visible =
    typeFilter === "all"
      ? items
      : items.filter((item) => docById.get(item.id)?.type === typeFilter);
  const typeLoading =
    typeFilter !== "all" && documents.some((q) => q.isPending);

  const fail = (error?: unknown) =>
    setNotice({
      tone: "error",
      text:
        error instanceof Error && error.message
          ? error.message
          : t("list.actionFailed"),
    });
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: orpc.sites.key() });

  const copyContent = useMutation({
    mutationFn: async (id: string) => {
      const { document } = await queryClient.fetchQuery(
        orpc.sites.get.queryOptions({ input: { id } }),
      );
      if (document.kind !== "qrCodes") throw new Error(t("list.actionFailed"));
      await navigator.clipboard.writeText(qrPayload(document));
    },
    onSuccess: () => setNotice({ tone: "ok", text: t("qr.contentCopied") }),
    onError: fail,
  });
  const duplicate = useMutation({
    mutationFn: async (id: string) => {
      const [err, result] = await safe(client.sites.duplicate({ id }));
      if (err) throw err;
      return result;
    },
    onSuccess: invalidate,
    onError: fail,
  });
  const removeMany = useMutation({
    mutationFn: async (ids: string[]) => {
      const failures: unknown[] = [];
      for (const id of ids) {
        const [err] = await safe(client.sites.remove({ id }));
        if (err) failures.push(err);
      }
      if (failures.length > 0) {
        throw new Error(t("qr.deleteSomeFailed", { count: failures.length }));
      }
    },
    onSettled: async (_data, _err, ids) => {
      setSelected((current) => {
        const next = new Set(current);
        for (const id of ids) next.delete(id);
        return next;
      });
      setPendingDelete(null);
      await invalidate();
    },
    onError: fail,
  });

  const download = async (item: Item, format: "png" | "svg") => {
    const doc = docById.get(item.id);
    if (!doc) return;
    const result = await downloadQr({
      document: doc,
      name: item.name,
      format,
      size: 1024,
    });
    if (!result.ok) setNotice({ tone: "error", text: t("qr.download.failed") });
    else if (result.logo === "skipped") {
      setNotice({ tone: "ok", text: t("qr.download.logoSkipped") });
    } else setNotice({ tone: "ok", text: t("qr.download.done") });
  };

  const open = (id: string) => router.push(sitesObjectRoute("qr-codes", id));
  const allVisibleSelected =
    visible.length > 0 && visible.every((item) => selected.has(item.id));
  const toggle = (id: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const toggleAll = (on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      for (const item of visible) {
        if (on) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  // Only rows the user can see: a type filter must not leave hidden rows in a
  // bulk delete.
  const selectedItems = visible.filter((item) => selected.has(item.id));
  const clearSelection = () => setSelected(new Set());
  /** Opens the delete dialog and remembers which row focus returns to. */
  const requestDelete = (doomed: Item[]) => {
    const ids = new Set(doomed.map((item) => item.id));
    const first = visible.findIndex((item) => ids.has(item.id));
    const neighbour =
      visible.slice(first + 1).find((item) => !ids.has(item.id)) ??
      visible
        .slice(0, Math.max(first, 0))
        .reverse()
        .find((item) => !ids.has(item.id));
    focusAfterDelete.current = neighbour?.id ?? null;
    setPendingDelete(doomed);
  };
  const filtering = Boolean(search) || typeFilter !== "all";
  const typeItems: Record<string, string> = { all: t("qr.allTypes") };
  for (const type of QR_CODE_TYPES) typeItems[type] = t(`qr.typeLabel.${type}`);
  const sortItems: Record<string, string> = {
    dateUpdated: t("qr.sort.dateUpdated"),
    name: t("qr.sort.name"),
  };

  const rowMenu = (item: Item) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("common.moreActions", { name: item.name })}
          />
        }
      >
        <EllipsisIcon className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={() => void download(item, "png")}
          disabled={!docById.has(item.id)}
        >
          <DownloadIcon className="size-4" /> {t("qr.downloadPng")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => void download(item, "svg")}
          disabled={!docById.has(item.id)}
        >
          <DownloadIcon className="size-4" /> {t("qr.downloadSvg")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => duplicate.mutate(item.id)}>
          <CopyIcon className="size-4" /> {t("common.clone")}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onClick={() => requestDelete([item])}
        >
          <Trash2Icon className="size-4" /> {t("common.delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <Card className="py-0">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <div className="relative w-full sm:w-64">
          <SearchIcon
            className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            data-qr-search
            aria-label={t("qr.search")}
            placeholder={t("qr.search")}
            className="ps-8"
            maxLength={120}
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
              clearSelection();
            }}
          />
        </div>
        <Select
          items={typeItems}
          value={typeFilter}
          onValueChange={(value) => {
            setTypeFilter(value as string);
            clearSelection();
          }}
        >
          <SelectTrigger className="w-40" aria-label={t("qr.filterType")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("qr.allTypes")}</SelectItem>
            {QR_CODE_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {t(`qr.typeLabel.${type}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={sortItems}
          value={sort}
          onValueChange={(value) => {
            setSort(value as "dateUpdated" | "name");
            setPage(1);
            clearSelection();
          }}
        >
          <SelectTrigger className="w-40" aria-label={t("qr.sort.label")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="dateUpdated">
              {t("qr.sort.dateUpdated")}
            </SelectItem>
            <SelectItem value="name">{t("qr.sort.name")}</SelectItem>
          </SelectContent>
        </Select>
        <div
          className="ms-auto flex gap-1 rounded-md bg-muted p-1"
          role="group"
          aria-label={t("qr.viewMode")}
        >
          {(["grid", "list"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-label={t(mode === "grid" ? "qr.gridView" : "qr.listView")}
              aria-pressed={view === mode}
              onClick={() => setView(mode)}
              className={cn(
                sitesPressClass,
                "rounded p-1.5",
                view === mode
                  ? "bg-background shadow-sm"
                  : "text-muted-foreground",
              )}
            >
              {mode === "grid" ? (
                <LayoutGridIcon className="size-4" />
              ) : (
                <ListIcon className="size-4" />
              )}
            </button>
          ))}
        </div>
        {view === "list" ? (
          <ManageFieldsButton manager={cols.managerProps} />
        ) : null}
      </div>

      {selectedItems.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-3 py-2 text-sm">
          <span aria-live="polite">
            {t("qr.selected", { count: selectedItems.length })}
          </span>
          <Button
            size="sm"
            variant="destructive"
            onClick={() => requestDelete(selectedItems)}
          >
            <Trash2Icon className="size-3.5" /> {t("qr.deleteSelected")}
          </Button>
          <Button size="sm" variant="ghost" onClick={clearSelection}>
            <XIcon className="size-3.5" /> {t("qr.clearSelection")}
          </Button>
        </div>
      ) : null}

      {notice ? (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={cn(
            "border-b px-3 py-2 text-sm",
            notice.tone === "error"
              ? "text-destructive"
              : "text-muted-foreground",
          )}
        >
          {notice.text}
        </p>
      ) : null}

      <div className="p-3" aria-busy={list.isFetching || undefined}>
        {list.error && !list.data ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-2 px-4 py-12 text-center"
          >
            <p className="text-sm text-destructive">
              {list.error.message || t("list.loadFailed")}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void list.refetch()}
            >
              {t("common.tryAgain")}
            </Button>
          </div>
        ) : list.isPending ? (
          <div className="flex flex-col gap-2">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-14 w-full" />
            ))}
          </div>
        ) : items.length === 0 && !filtering ? (
          <div className="flex flex-col items-center gap-2 px-4 py-16 text-center">
            <p className="text-sm font-medium">{t("qr.emptyTitle")}</p>
            <p className="text-sm text-muted-foreground">{t("qr.emptyDesc")}</p>
            <QrCreateButton />
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
            <p className="text-sm font-medium">
              {typeLoading ? t("qr.loadingTypes") : t("qr.noMatches")}
            </p>
            {typeLoading ? null : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchInput("");
                  setTypeFilter("all");
                  setPage(1);
                  clearSelection();
                }}
              >
                {t("submissions.clearFilters")}
              </Button>
            )}
          </div>
        ) : view === "list" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label={t("qr.selectAll")}
                    checked={allVisibleSelected}
                    onCheckedChange={(checked) => toggleAll(Boolean(checked))}
                  />
                </TableHead>
                <TableHead>{t("common.name")}</TableHead>
                {cols.isVisible("type") && (
                  <TableHead>{t("common.type")}</TableHead>
                )}
                {cols.isVisible("status") && (
                  <TableHead>{t("common.status")}</TableHead>
                )}
                {cols.isVisible("updated") && (
                  <TableHead>{t("common.updated")}</TableHead>
                )}
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((item) => {
                const doc = docById.get(item.id) ?? null;
                const detailQuery = documentQueries.get(item.id);
                return (
                  <TableRow
                    key={item.id}
                    data-qr-row={item.id}
                    data-state={selected.has(item.id) ? "selected" : undefined}
                  >
                    <TableCell>
                      <Checkbox
                        aria-label={t("qr.selectRow", { name: item.name })}
                        checked={selected.has(item.id)}
                        onCheckedChange={(checked) =>
                          toggle(item.id, Boolean(checked))
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        data-qr-focus
                        className={cn(
                          sitesPressClass,
                          "flex items-center gap-3 rounded text-start font-medium hover:underline",
                        )}
                        onClick={() => open(item.id)}
                      >
                        <QrThumbnail
                          document={doc}
                          error={detailQuery?.isError ?? false}
                          unavailable={t("qr.detailsUnavailable")}
                        />
                        <span className="max-w-64 truncate">{item.name}</span>
                      </button>
                    </TableCell>
                    {cols.isVisible("type") && (
                      <TableCell>
                        {doc ? (
                          <Badge variant="secondary">
                            <LinkIcon className="size-3" />
                            {t(`qr.typeLabel.${doc.type}`)}
                          </Badge>
                        ) : detailQuery?.isError ? (
                          <span className="text-xs text-destructive">
                            {t("qr.detailsUnavailable")}
                          </span>
                        ) : (
                          <Skeleton className="h-5 w-16" />
                        )}
                      </TableCell>
                    )}
                    {cols.isVisible("status") && (
                      <TableCell className="text-sm text-muted-foreground">
                        {item.status}
                      </TableCell>
                    )}
                    {cols.isVisible("updated") && (
                      <TableCell className="text-sm text-muted-foreground">
                        {new Date(item.updatedAt).toLocaleDateString()}
                      </TableCell>
                    )}
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t("qr.edit")}
                          onClick={() => open(item.id)}
                        >
                          <PencilIcon className="size-4" />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t("qr.copyContent")}
                          onClick={() => copyContent.mutate(item.id)}
                        >
                          <LinkIcon className="size-4" />
                        </Button>
                        {rowMenu(item)}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {visible.map((item) => {
              const doc = docById.get(item.id) ?? null;
              const detailQuery = documentQueries.get(item.id);
              return (
                <div
                  key={item.id}
                  data-qr-row={item.id}
                  className={cn(
                    "relative flex flex-col gap-2 rounded-xl border bg-card p-3 transition-shadow hover:shadow-md",
                    selected.has(item.id) && "ring-2 ring-primary/60",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <Checkbox
                      aria-label={t("qr.selectRow", { name: item.name })}
                      checked={selected.has(item.id)}
                      onCheckedChange={(checked) =>
                        toggle(item.id, Boolean(checked))
                      }
                    />
                    {rowMenu(item)}
                  </div>
                  <button
                    type="button"
                    data-qr-focus
                    onClick={() => open(item.id)}
                    className={cn(
                      sitesPressClass,
                      "flex w-full flex-col items-start gap-2 rounded-lg text-start",
                    )}
                  >
                    {doc ? (
                      <QrCodeImage
                        value={qrPayload(doc) || item.name}
                        design={doc.design}
                        size={110}
                        decorative
                      />
                    ) : detailQuery?.isError ? (
                      <div
                        role="img"
                        aria-label={t("qr.detailsUnavailable")}
                        className="grid size-28 place-items-center rounded-lg border bg-muted text-muted-foreground"
                      >
                        <CircleAlertIcon className="size-5" aria-hidden />
                      </div>
                    ) : (
                      <Skeleton className="size-28" />
                    )}
                    <span className="w-full truncate text-sm font-medium">
                      {item.name}
                    </span>
                  </button>
                  <div className="flex items-center justify-between gap-2">
                    {doc ? (
                      <Badge variant="secondary">
                        <LinkIcon className="size-3" />{" "}
                        {t(`qr.typeLabel.${doc.type}`)}
                      </Badge>
                    ) : null}
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("qr.copyContent")}
                      onClick={() => copyContent.mutate(item.id)}
                    >
                      <LinkIcon className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {total > PAGE_SIZE ? (
          <div className="mt-4 flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground tabular-nums">
              {t("qr.pageOf", { page, pages: lastPage })}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => {
                  setPage((current) => Math.max(1, current - 1));
                  clearSelection();
                }}
              >
                {t("common.previous")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= lastPage}
                onClick={() => {
                  setPage((current) => current + 1);
                  clearSelection();
                }}
              >
                {t("common.next")}
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(next) => {
          if (!next && !removeMany.isPending) setPendingDelete(null);
        }}
      >
        <DialogContent
          finalFocus={() => {
            // The opener row is gone: land on its neighbour, else the search.
            const key = focusAfterDelete.current;
            const neighbour = key
              ? document.querySelector<HTMLElement>(
                  `[data-qr-row="${CSS.escape(key)}"] [data-qr-focus]`,
                )
              : null;
            return (
              neighbour ??
              document.querySelector<HTMLElement>("[data-qr-search]") ??
              true
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {pendingDelete && pendingDelete.length > 1
                ? t("qr.deleteManyTitle", { count: pendingDelete.length })
                : t("list.deleteTitle")}
            </DialogTitle>
            <DialogDescription>
              {pendingDelete && pendingDelete.length > 1
                ? t("qr.deleteManyDescription")
                : t("list.deleteDescription", {
                    name: pendingDelete?.[0]?.name ?? "",
                  })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={removeMany.isPending}
              onClick={() => setPendingDelete(null)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={removeMany.isPending}
              onClick={() =>
                pendingDelete &&
                removeMany.mutate(pendingDelete.map((item) => item.id))
              }
            >
              {removeMany.isPending ? t("common.saving") : t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
