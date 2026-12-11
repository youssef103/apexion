"use client";

import {
  Badge,
  Checkbox,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  isPublishableSiteKind,
  type SiteFolder,
  type SiteKind,
  type SiteObjectSummary,
} from "@systemcraft/shared";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { sitesObjectRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";
import {
  formatSiteDate,
  selectionState,
  siteRowStatus,
} from "../sites-area-logic";
import { AreaIcon, sitesPressClass } from "../sites-ui";
import { areaFor } from "./area-meta";
import { RowActions } from "./row-actions";

export type SortKey = "name" | "dateUpdated" | "steps";

export type RowHandlers = {
  folders: Pick<SiteFolder, "id" | "name">[];
  busy: boolean;
  onDuplicate: (item: SiteObjectSummary) => void;
  onDelete: (item: SiteObjectSummary) => void;
  onMove: (item: SiteObjectSummary, folderId: string | null) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
  onSaveAsTemplate?: (item: SiteObjectSummary) => void;
};

type ListViewProps = RowHandlers & {
  kind: SiteKind;
  items: SiteObjectSummary[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onToggleAll: (checked: boolean) => void;
};

export function StatusBadge({ item }: { item: SiteObjectSummary }) {
  const t = useTranslations("sites");
  if (!isPublishableSiteKind(item.kind)) return null;
  const status = siteRowStatus(item);
  return (
    <Badge variant={status === "published" ? "secondary" : "outline"}>
      {status === "draft"
        ? t("list.statusDraft")
        : status === "published"
          ? t("list.statusPublished")
          : t("list.statusChanged")}
    </Badge>
  );
}

function SortHead({
  label,
  column,
  sort,
  direction,
  onSort,
  className,
}: {
  label: string;
  column: SortKey;
  sort: SortKey;
  direction: "asc" | "desc";
  onSort: (column: SortKey) => void;
  className?: string;
}) {
  const active = sort === column;
  const Icon = !active
    ? ArrowUpDownIcon
    : direction === "asc"
      ? ArrowUpIcon
      : ArrowDownIcon;
  return (
    <TableHead
      className={cn("text-start", className)}
      aria-sort={
        active ? (direction === "asc" ? "ascending" : "descending") : "none"
      }
    >
      <button
        type="button"
        className={cn(
          sitesPressClass,
          "inline-flex items-center gap-1 rounded-sm",
          active ? "text-foreground" : "text-muted-foreground",
        )}
        onClick={() => onSort(column)}
      >
        {label}
        <Icon className="size-3" aria-hidden="true" />
      </button>
    </TableHead>
  );
}

export function SiteTable({
  sort,
  direction,
  onSort,
  fetching,
  ...props
}: ListViewProps & {
  sort: SortKey;
  direction: "asc" | "desc";
  onSort: (column: SortKey) => void;
  fetching: boolean;
}) {
  const t = useTranslations("sites");
  const locale = useLocale();
  const { kind, items, selected } = props;
  const slug = areaFor(kind).slug;
  const ids = items.map((item) => item.id);
  const state = selectionState(ids, selected);
  const publishable = isPublishableSiteKind(kind);
  const cols = useTableColumns(`site-list-${kind}`, [
    { id: "name", label: t("common.name"), locked: true },
    ...(publishable ? [{ id: "status", label: t("common.status") }] : []),
    { id: "lastUpdated", label: t("common.lastUpdated") },
    {
      id: "steps",
      label: kind === "funnels" ? t("list.funnelSteps") : t("list.pagesItems"),
    },
    { id: "actions", label: t("list.rowActions"), locked: true },
  ]);

  return (
    <>
      <div className="flex justify-end border-b px-3 py-2">
        <ManageFieldsButton manager={cols.managerProps} />
      </div>
      <Table
        aria-busy={fetching}
        className={cn(
          "transition-opacity duration-150 motion-reduce:transition-none",
          fetching && "opacity-60",
        )}
      >
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">
              <Checkbox
                checked={state === "all"}
                indeterminate={state === "some"}
                onCheckedChange={(checked) => props.onToggleAll(checked)}
                aria-label={t("list.selectAll")}
              />
            </TableHead>
            <SortHead
              label={t("common.name")}
              column="name"
              sort={sort}
              direction={direction}
              onSort={onSort}
            />
            {publishable && cols.isVisible("status") ? (
              <TableHead className="text-start">{t("common.status")}</TableHead>
            ) : null}
            {cols.isVisible("lastUpdated") ? (
              <SortHead
                label={t("common.lastUpdated")}
                column="dateUpdated"
                sort={sort}
                direction={direction}
                onSort={onSort}
                className="hidden sm:table-cell"
              />
            ) : null}
            {cols.isVisible("steps") ? (
              <SortHead
                label={
                  kind === "funnels"
                    ? t("list.funnelSteps")
                    : t("list.pagesItems")
                }
                column="steps"
                sort={sort}
                direction={direction}
                onSort={onSort}
                className="hidden md:table-cell"
              />
            ) : null}
            <TableHead className="w-12">
              <span className="sr-only">{t("list.rowActions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow
              key={item.id}
              data-site-row={item.id}
              data-state={selected.has(item.id) ? "selected" : undefined}
            >
              <TableCell>
                <Checkbox
                  checked={selected.has(item.id)}
                  onCheckedChange={() => props.onToggle(item.id)}
                  aria-label={t("list.selectItem", { name: item.name })}
                />
              </TableCell>
              <TableCell className="max-w-[16rem] sm:max-w-sm">
                <Link
                  href={sitesObjectRoute(slug, item.id)}
                  data-site-focus
                  className="block truncate rounded-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {item.name}
                </Link>
                <span className="text-xs text-muted-foreground sm:hidden">
                  {formatSiteDate(item.updatedAt, locale)}
                </span>
              </TableCell>
              {publishable && cols.isVisible("status") ? (
                <TableCell>
                  <StatusBadge item={item} />
                </TableCell>
              ) : null}
              {cols.isVisible("lastUpdated") ? (
                <TableCell className="hidden text-muted-foreground sm:table-cell">
                  {formatSiteDate(item.updatedAt, locale)}
                </TableCell>
              ) : null}
              {cols.isVisible("steps") ? (
                <TableCell className="hidden text-muted-foreground tabular-nums md:table-cell">
                  {item.stepCount}
                </TableCell>
              ) : null}
              <TableCell>
                <RowActions
                  item={item}
                  folders={props.folders}
                  disabled={props.busy}
                  onDuplicate={() => props.onDuplicate(item)}
                  onDelete={() => props.onDelete(item)}
                  onMove={(folderId) => props.onMove(item, folderId)}
                  onNotice={props.onNotice}
                  onError={props.onError}
                  onSaveAsTemplate={props.onSaveAsTemplate}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

export function SiteGrid({
  fetching,
  ...props
}: ListViewProps & { fetching: boolean }) {
  const t = useTranslations("sites");
  const locale = useLocale();
  const { kind, items, selected } = props;
  const slug = areaFor(kind).slug;
  const state = selectionState(
    items.map((item) => item.id),
    selected,
  );
  return (
    <div
      aria-busy={fetching}
      className={cn(
        "transition-opacity duration-150 motion-reduce:transition-none",
        fetching && "opacity-60",
      )}
    >
      <label className="flex w-fit items-center gap-2 px-3 pt-3 text-xs text-muted-foreground">
        <Checkbox
          checked={state === "all"}
          indeterminate={state === "some"}
          onCheckedChange={(checked) => props.onToggleAll(checked)}
        />
        {t("list.selectAll")}
      </label>
      <ul className="grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <li
            key={item.id}
            data-site-row={item.id}
            className={cn(
              "flex flex-col gap-3 rounded-lg border bg-background p-3",
              selected.has(item.id) && "border-primary bg-muted/40",
            )}
          >
            <div className="flex items-center gap-2">
              <Checkbox
                checked={selected.has(item.id)}
                onCheckedChange={() => props.onToggle(item.id)}
                aria-label={t("list.selectItem", { name: item.name })}
              />
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                <AreaIcon kind={kind} />
              </span>
              <div className="ms-auto">
                <RowActions
                  item={item}
                  folders={props.folders}
                  disabled={props.busy}
                  onDuplicate={() => props.onDuplicate(item)}
                  onDelete={() => props.onDelete(item)}
                  onMove={(folderId) => props.onMove(item, folderId)}
                  onNotice={props.onNotice}
                  onError={props.onError}
                  onSaveAsTemplate={props.onSaveAsTemplate}
                />
              </div>
            </div>
            <Link
              href={sitesObjectRoute(slug, item.id)}
              data-site-focus
              className="rounded-sm font-medium break-words outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {item.name}
            </Link>
            <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <StatusBadge item={item} />
              <span>{formatSiteDate(item.updatedAt, locale)}</span>
              <span className="tabular-nums">
                {t("list.itemCount", { count: item.stepCount })}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
