"use client";
import { useTranslations } from "next-intl";

import * as React from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@systemcraft/design-system/ui/empty";
import { Skeleton } from "@systemcraft/design-system/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/ui/table";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  InboxIcon,
} from "lucide-react";
import type { TableColumn, TableSort } from "./types";

const SKELETON_ROW_COUNT = 10;

export type CrmTableProps<Row> = {
  rows: Row[];
  /** Visible columns, in display order. Hidden columns are the columns manager's concern. */
  columns: TableColumn<Row>[];
  /** Stable row identity; selection keys off it. */
  getRowId: (row: Row) => string;
  selectedIds?: readonly string[];
  onSelectedIdsChange?: (ids: string[]) => void;
  sort?: TableSort;
  onSortChange?: (sort: TableSort) => void;
  onRowClick?: (row: Row) => void;
  /** Renders skeleton rows instead of `rows`. */
  loading?: boolean;
  /** Keeps the header row visible while the page scrolls. */
  stickyHeader?: boolean;
  /** Empty-state slot; defaults to a generic "no results" panel. */
  empty?: ReactNode;
  /** A failed fetch renders this instead of the rows or the empty state. */
  error?: ReactNode;
  /** Footer slot, typically the pagination. */
  footer?: ReactNode;
  className?: string;
};

/**
 * Presentational data table: rows, selection, single-column sorting, and
 * empty/loading/footer slots. It knows nothing about where the data came from.
 */
export function CrmTable<Row>({
  rows,
  columns,
  getRowId,
  selectedIds,
  onSelectedIdsChange,
  sort,
  onSortChange,
  onRowClick,
  loading = false,
  stickyHeader = false,
  empty,
  error,
  footer,
  className,
}: CrmTableProps<Row>) {
  const t = useTranslations("crm");
  const selectable = onSelectedIdsChange !== undefined;
  const selected = new Set(selectedIds ?? []);
  const pageIds = rows.map(getRowId);
  const allPageSelected =
    selectable && pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const somePageSelected = selectable && pageIds.some((id) => selected.has(id));
  const columnCount = columns.length + (selectable ? 1 : 0);

  const togglePage = (checked: boolean) => {
    if (!onSelectedIdsChange) return;
    // Only the rows on the current page follow the header checkbox; selections
    // on other pages are left alone.
    const withoutPage = (selectedIds ?? []).filter(
      (id) => !pageIds.includes(id),
    );
    onSelectedIdsChange(checked ? [...withoutPage, ...pageIds] : withoutPage);
  };

  const toggleRow = (id: string, checked: boolean) => {
    if (!onSelectedIdsChange) return;
    const current = selectedIds ?? [];
    onSelectedIdsChange(
      checked ? [...current, id] : current.filter((value) => value !== id),
    );
  };

  const cycleSort = (columnId: string) => {
    if (!onSortChange) return;
    if (sort?.field !== columnId) {
      onSortChange({ field: columnId, direction: "asc" });
      return;
    }
    onSortChange(
      sort.direction === "asc" ? { field: columnId, direction: "desc" } : null,
    );
  };

  const emptyContent = empty ?? (
    <Empty className="py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <InboxIcon />
        </EmptyMedia>
        <EmptyTitle>{t("noResults")}</EmptyTitle>
        <EmptyDescription>{t("noRowsMatchTheCurrentView")}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );

  return (
    <div className={cn("flex w-full min-w-0 flex-col", className)}>
      <div className="overflow-hidden rounded-xl border bg-background">
        <Table>
          <TableHeader
            className={cn(
              stickyHeader &&
                "[&>tr>th]:sticky [&>tr>th]:top-0 [&>tr>th]:z-10 [&>tr>th]:bg-background",
            )}
          >
            <TableRow className="hover:bg-transparent">
              {selectable && (
                <TableHead className="w-10 ps-3 pe-0">
                  <Checkbox
                    aria-label={t("selectAllRowsOnThisPage")}
                    checked={allPageSelected}
                    indeterminate={somePageSelected && !allPageSelected}
                    onCheckedChange={(checked) => togglePage(checked === true)}
                  />
                </TableHead>
              )}
              {columns.map((column) => {
                const direction =
                  sort?.field === column.id ? sort.direction : null;
                const end = column.align === "end";
                const sortable =
                  onSortChange !== undefined &&
                  (column.sortable ?? column.kind !== "tags");
                return (
                  <TableHead
                    key={column.id}
                    aria-sort={
                      direction === null
                        ? undefined
                        : direction === "asc"
                          ? "ascending"
                          : "descending"
                    }
                    className={cn(column.width, end && "text-end")}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => cycleSort(column.id)}
                        className={cn(
                          "group flex items-center gap-1 rounded-md py-0.5 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                          end ? "-me-1 justify-end ps-1" : "-ms-1 pe-1",
                        )}
                      >
                        {column.label}
                        {direction === "asc" ? (
                          <ArrowUpIcon className="size-3.5" />
                        ) : direction === "desc" ? (
                          <ArrowDownIcon className="size-3.5" />
                        ) : (
                          // Quiet until pointed at, so an unsorted header
                          // doesn't shout sort on all ten columns.
                          <ArrowUpDownIcon className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                        )}
                      </button>
                    ) : (
                      column.label
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {error ? (
              <tr>
                <td colSpan={columnCount} className="p-0">
                  {error}
                </td>
              </tr>
            ) : loading ? (
              Array.from({ length: SKELETON_ROW_COUNT }, (_, index) => (
                <TableRow key={index}>
                  {selectable && (
                    <TableCell className="ps-3 pe-0">
                      <Skeleton className="size-4 rounded-[4px]" />
                    </TableCell>
                  )}
                  {columns.map((column) => (
                    <TableCell key={column.id} className={column.width}>
                      <Skeleton className="h-4 w-full max-w-32" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columnCount} className="p-0">
                  {emptyContent}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const rowId = getRowId(row);
                const rowSelected = selected.has(rowId);
                return (
                  <TableRow
                    key={rowId}
                    data-state={rowSelected ? "selected" : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    className={onRowClick ? "cursor-pointer" : undefined}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onKeyDown={
                      onRowClick
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              onRowClick(row);
                            }
                          }
                        : undefined
                    }
                  >
                    {selectable && (
                      <TableCell
                        className="ps-3 pe-0"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Checkbox
                          aria-label={t("selectRow")}
                          checked={rowSelected}
                          onCheckedChange={(checked) =>
                            toggleRow(rowId, checked === true)
                          }
                        />
                      </TableCell>
                    )}
                    {columns.map((column) => (
                      <TableCell
                        key={column.id}
                        className={cn(
                          column.width,
                          column.align === "end" && "text-end",
                        )}
                      >
                        {column.cell(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        {footer ? <div className="border-t px-4 py-2.5">{footer}</div> : null}
      </div>
    </div>
  );
}
