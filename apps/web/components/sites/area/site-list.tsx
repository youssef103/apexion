"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Button,
  Card,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@systemcraft/design-system/components";
import {
  FolderCogIcon,
  FolderPlusIcon,
  LayoutGridIcon,
  ListIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { isPublishableSiteKind, type SiteKind } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import {
  SITE_LIST_MAX_PAGE_SIZE,
  matchesStatusFilter,
  pageAfterRemoval,
  paginate,
  pruneSelection,
  runBulk,
  setVisibleSelection,
  toggleSelection,
  totalPagesFor,
  type SiteStatusFilter,
} from "../sites-area-logic";
import {
  AreaHeader,
  AreaIcon,
  EmptyState,
  sitesPressClass,
  useSiteAreaLabel,
  useSiteAreaSingular,
} from "../sites-ui";
import { AreaExtras } from "./area-extras";
import type { SitesAreaExtensions } from "./area-meta";
import { BulkBar } from "./bulk-bar";
import { ConfirmDialog } from "./confirm-dialog";
import { CreateDialog } from "./create-dialog";
import { CreateFolderDialog, ManageFoldersDialog } from "./folder-dialogs";
import { SiteGrid, SiteTable, type SortKey } from "./site-list-views";
import { useDebounced } from "./use-debounced";

const PAGE_SIZE = 15;

type DeleteTarget = { ids: string[]; name: string } | null;

/**
 * The paginated list for one area: search, folder and status filters, a
 * table/grid toggle, row actions, and bulk move/delete with confirmation.
 */
export function SiteList({
  kind,
  chromeHidden = false,
  extensions,
}: {
  kind: SiteKind;
  chromeHidden?: boolean;
  extensions?: SitesAreaExtensions;
}) {
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState<"table" | "grid">("table");
  const [sort, setSort] = useState<SortKey>("dateUpdated");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [status, setStatus] = useState<SiteStatusFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<DeleteTarget>(null);
  // Row that should receive focus once the delete dialog has closed.
  const focusAfterDelete = useRef<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const t = useTranslations("sites");
  const debouncedSearch = useDebounced(search);
  const areaLabel = useSiteAreaLabel(kind);
  const areaSingular = useSiteAreaSingular(kind);
  const queryClient = useQueryClient();
  const publishable = isPublishableSiteKind(kind);
  // The API has no status filter: filter the (up to 100) loaded rows locally.
  const statusActive = publishable && status !== "all";

  // useQuery + keepPreviousData keeps the table (and search focus) mounted
  // while filters change; a suspense query would swap in the fallback.
  const {
    data: result,
    isPending,
    isFetching,
    error: listError,
    refetch,
  } = useQuery({
    ...orpc.sites.list.queryOptions({
      input: {
        kind,
        folderId,
        view: "list",
        search: debouncedSearch,
        sort,
        direction,
        page: statusActive ? 1 : page,
        pageSize: statusActive ? SITE_LIST_MAX_PAGE_SIZE : PAGE_SIZE,
      },
    }),
    placeholderData: keepPreviousData,
  });
  const { data: folders } = useSuspenseQuery(
    orpc.sites.listFolders.queryOptions(),
  );

  const view = useMemo(() => {
    if (!result) return null;
    if (!statusActive) {
      return {
        items: result.items,
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
        totalPages: totalPagesFor(result.total, result.pageSize),
        truncated: false,
      };
    }
    const matching = result.items.filter((item) =>
      matchesStatusFilter(item, status),
    );
    const paged = paginate(matching, page, PAGE_SIZE);
    return {
      items: paged.items,
      total: paged.total,
      page: paged.page,
      pageSize: PAGE_SIZE,
      totalPages: paged.totalPages,
      truncated: result.total > result.items.length,
    };
  }, [result, statusActive, status, page]);

  const items = view?.items ?? [];
  const activeSelected = pruneSelection(
    selected,
    items.map((item) => item.id),
  );
  const filtering = search.trim() !== "" || folderId !== null || statusActive;

  /** Opens the delete dialog and remembers which row focus should return to. */
  const requestDelete = (ids: string[], name: string) => {
    const doomed = new Set(ids);
    const first = items.findIndex((item) => doomed.has(item.id));
    const neighbour =
      items.slice(first + 1).find((item) => !doomed.has(item.id)) ??
      items
        .slice(0, Math.max(first, 0))
        .reverse()
        .find((item) => !doomed.has(item.id));
    focusAfterDelete.current = neighbour?.id ?? null;
    setPendingDelete({ ids, name });
  };

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const fail = (message: string) => setActionError(message);
  const failWith = (err: Error) => fail(err.message || t("list.actionFailed"));
  const invalidate = async () => {
    setActionError(null);
    await queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
  };
  const resetView = () => {
    setPage(1);
    setSelected(new Set());
  };
  const onSort = (column: SortKey) => {
    if (sort === column) {
      setDirection((value) => (value === "asc" ? "desc" : "asc"));
    } else {
      setSort(column);
      setDirection(column === "name" ? "asc" : "desc");
    }
    resetView();
  };
  const removedFromView = (count: number) => {
    if (view) {
      setPage(pageAfterRemoval(view.page, view.total, count, view.pageSize));
    }
    setSelected(new Set());
  };

  const duplicate = useMutation({
    mutationFn: (id: string) => client.sites.duplicate({ id }),
    onSuccess: async () => {
      await invalidate();
      setNotice(t("list.duplicated"));
    },
    onError: failWith,
  });
  const move = useMutation({
    mutationFn: ({ id, folderId }: { id: string; folderId: string | null }) =>
      client.sites.move({ id, folderId }),
    onSuccess: invalidate,
    onError: failWith,
  });
  const remove = useMutation({
    mutationFn: async (ids: string[]) => {
      const outcome = await runBulk(ids, (id) => client.sites.remove({ id }));
      return { ...outcome, requested: ids.length };
    },
    onSuccess: async (outcome) => {
      removedFromView(outcome.succeeded.length);
      await invalidate();
      if (outcome.failed.length > 0) {
        setPendingDelete(null);
        fail(
          t("list.bulkPartial", {
            done: outcome.succeeded.length,
            failed: outcome.failed.length,
          }),
        );
      } else {
        setPendingDelete(null);
        setNotice(t("list.deleted", { count: outcome.succeeded.length }));
      }
    },
    onError: failWith,
  });
  const bulkMove = useMutation({
    mutationFn: (target: string | null) =>
      runBulk([...activeSelected], (id) =>
        client.sites.move({ id, folderId: target }),
      ),
    onSuccess: async (outcome) => {
      setSelected(new Set());
      await invalidate();
      if (outcome.failed.length > 0) {
        fail(
          t("list.bulkPartial", {
            done: outcome.succeeded.length,
            failed: outcome.failed.length,
          }),
        );
      } else {
        setNotice(t("list.moved", { count: outcome.succeeded.length }));
      }
    },
    onError: failWith,
  });

  const busy =
    duplicate.isPending ||
    move.isPending ||
    remove.isPending ||
    bulkMove.isPending;
  const clearFilters = () => {
    setSearch("");
    setFolderId(null);
    setStatus("all");
    resetView();
  };

  return (
    <div
      className={
        chromeHidden
          ? "flex w-full flex-col gap-5"
          : "mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8"
      }
    >
      {!chromeHidden ? (
        <AreaHeader
          title={areaLabel}
          description={
            kind === "funnels"
              ? t("list.funnelsDescription")
              : t("list.areaDescription", { name: areaLabel })
          }
          icon={<AreaIcon kind={kind} className="size-5" />}
          actions={
            <Button onClick={() => setCreateOpen(true)}>
              <PlusIcon className="size-4" />{" "}
              {t("create.newItem", { name: areaSingular })}
            </Button>
          }
        />
      ) : null}

      {actionError ? (
        <p
          className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
          role="alert"
        >
          {actionError}
        </p>
      ) : null}
      <p
        className={cn("text-sm text-muted-foreground", !notice && "sr-only")}
        role="status"
      >
        {notice}
      </p>

      <Card className="py-0">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div
            className="flex gap-0.5 rounded-lg bg-muted/60 p-1"
            role="group"
            aria-label={t("list.layout")}
          >
            {(
              [
                ["table", t("list.listView"), ListIcon],
                ["grid", t("list.gridView"), LayoutGridIcon],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                onClick={() => setLayout(value)}
                aria-pressed={layout === value}
                aria-label={label}
                title={label}
                className={cn(
                  sitesPressClass,
                  "rounded-md px-2 py-1",
                  layout === value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </button>
            ))}
          </div>
          <Select
            value={folderId ?? "all"}
            onValueChange={(value) => {
              setFolderId(value === "all" ? null : value);
              resetView();
            }}
          >
            <SelectTrigger className="w-44" aria-label={t("common.folder")}>
              <SelectValue placeholder={t("common.allFolders")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("common.allFolders")}</SelectItem>
              {folders.map((folder) => (
                <SelectItem key={folder.id} value={folder.id}>
                  {folder.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {publishable ? (
            <Select
              value={status}
              onValueChange={(value) => {
                setStatus(value as SiteStatusFilter);
                resetView();
              }}
            >
              <SelectTrigger
                className="w-36"
                aria-label={t("list.statusFilter")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("list.statusAll")}</SelectItem>
                <SelectItem value="draft">{t("list.statusDraft")}</SelectItem>
                <SelectItem value="published">
                  {t("list.statusPublished")}
                </SelectItem>
              </SelectContent>
            </Select>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("folder.create")}
            title={t("folder.create")}
            onClick={() => setFolderOpen(true)}
          >
            <FolderPlusIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("folder.manage")}
            title={t("folder.manage")}
            onClick={() => setManageOpen(true)}
          >
            <FolderCogIcon className="size-4" />
          </Button>
          <div className="relative w-full sm:ms-auto sm:w-64">
            <SearchIcon
              className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              className="ps-8"
              type="search"
              data-site-search
              aria-label={t("list.searchLabel", { name: areaLabel })}
              placeholder={t("list.searchPlaceholder", { name: areaLabel })}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                resetView();
              }}
            />
          </div>
        </div>

        {activeSelected.size > 0 ? (
          <BulkBar
            count={activeSelected.size}
            folders={folders}
            busy={busy}
            onMove={(target) => bulkMove.mutate(target)}
            onDelete={() => requestDelete([...activeSelected], "")}
            onClear={() => setSelected(new Set())}
          />
        ) : null}

        {listError && !result ? (
          <EmptyState
            title={t("list.loadFailed")}
            description={listError.message}
            action={
              <Button
                className="mt-2"
                variant="outline"
                onClick={() => void refetch()}
              >
                {t("common.tryAgain")}
              </Button>
            }
          />
        ) : isPending || !view ? (
          <div
            className="space-y-2 p-4"
            role="status"
            aria-label={t("list.loading")}
          >
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : items.length === 0 ? (
          filtering ? (
            <EmptyState
              title={t("list.noMatchesTitle")}
              description={t("list.noMatchesDescription")}
              action={
                <Button
                  className="mt-2"
                  variant="outline"
                  onClick={clearFilters}
                >
                  {t("list.clearFilters")}
                </Button>
              }
            />
          ) : (
            <EmptyState
              title={t("list.emptyTitle")}
              description={t("list.emptyDescription", { name: areaSingular })}
              action={
                <Button className="mt-2" onClick={() => setCreateOpen(true)}>
                  <PlusIcon className="size-4" /> {t("common.create")}
                </Button>
              }
            />
          )
        ) : layout === "table" ? (
          <SiteTable
            kind={kind}
            items={items}
            selected={activeSelected}
            fetching={isFetching}
            sort={sort}
            direction={direction}
            onSort={onSort}
            onToggle={(id) => setSelected(toggleSelection(activeSelected, id))}
            onToggleAll={(checked) =>
              setSelected(
                setVisibleSelection(
                  activeSelected,
                  items.map((item) => item.id),
                  checked,
                ),
              )
            }
            folders={folders}
            busy={busy}
            onDuplicate={(item) => duplicate.mutate(item.id)}
            onDelete={(item) => requestDelete([item.id], item.name)}
            onMove={(item, target) =>
              move.mutate({ id: item.id, folderId: target })
            }
            onNotice={setNotice}
            onError={fail}
            onSaveAsTemplate={extensions?.onSaveAsTemplate}
          />
        ) : (
          <SiteGrid
            kind={kind}
            items={items}
            selected={activeSelected}
            fetching={isFetching}
            onToggle={(id) => setSelected(toggleSelection(activeSelected, id))}
            onToggleAll={(checked) =>
              setSelected(
                setVisibleSelection(
                  activeSelected,
                  items.map((item) => item.id),
                  checked,
                ),
              )
            }
            folders={folders}
            busy={busy}
            onDuplicate={(item) => duplicate.mutate(item.id)}
            onDelete={(item) => requestDelete([item.id], item.name)}
            onMove={(item, target) =>
              move.mutate({ id: item.id, folderId: target })
            }
            onNotice={setNotice}
            onError={fail}
            onSaveAsTemplate={extensions?.onSaveAsTemplate}
          />
        )}

        {view?.truncated ? (
          <p className="border-t px-3 py-2 text-xs text-muted-foreground">
            {t("list.statusLimited", { count: SITE_LIST_MAX_PAGE_SIZE })}
          </p>
        ) : null}
        <nav
          aria-label={t("list.pagination")}
          className="flex flex-wrap items-center justify-end gap-3 border-t p-3 text-xs text-muted-foreground"
        >
          {view && view.total > 0 ? (
            <>
              <span>{t("list.rowsPerPage", { count: view.pageSize })}</span>
              <span>
                {t("list.pageRange", {
                  from: (view.page - 1) * view.pageSize + 1,
                  to: Math.min(view.page * view.pageSize, view.total),
                  total: view.total,
                })}
              </span>
            </>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => {
              setPage((value) => value - 1);
              setSelected(new Set());
            }}
          >
            {t("common.previous")}
          </Button>
          <span aria-current="page">
            {view?.page ?? page} / {view?.totalPages ?? 1}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={!view || page >= view.totalPages}
            onClick={() => {
              setPage((value) => value + 1);
              setSelected(new Set());
            }}
          >
            {t("common.next")}
          </Button>
        </nav>
      </Card>

      <CreateDialog
        kind={kind}
        open={createOpen}
        onOpenChange={setCreateOpen}
        folderId={folderId}
        onCreateFrom={extensions?.onCreateFrom}
      />
      <CreateFolderDialog open={folderOpen} onOpenChange={setFolderOpen} />
      <ManageFoldersDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        folders={folders}
        onDeleted={(id) => {
          if (folderId === id) {
            setFolderId(null);
            resetView();
          }
        }}
      />
      <ConfirmDialog
        open={pendingDelete !== null}
        title={
          pendingDelete && pendingDelete.ids.length > 1
            ? t("list.bulkDeleteTitle", { count: pendingDelete.ids.length })
            : t("list.deleteTitle")
        }
        description={
          pendingDelete && pendingDelete.ids.length > 1
            ? t("list.bulkDeleteDescription", {
                count: pendingDelete.ids.length,
              })
            : t("list.deleteDescription", { name: pendingDelete?.name ?? "" })
        }
        confirmLabel={t("common.delete")}
        finalFocus={() => {
          // The row that opened the dialog is gone: land on its neighbour,
          // or on the search box when the list is now empty.
          const neighbour = focusAfterDelete.current
            ? document.querySelector<HTMLElement>(
                `[data-site-row="${CSS.escape(focusAfterDelete.current)}"] [data-site-focus]`,
              )
            : null;
          return (
            neighbour ??
            document.querySelector<HTMLElement>("[data-site-search]") ??
            true
          );
        }}
        pending={remove.isPending}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && remove.mutate(pendingDelete.ids)}
      />

      <AreaExtras kind={kind} />
    </div>
  );
}
