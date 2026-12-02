import type { ReactNode } from "react";

/** The kind of data a column holds. It drives the filter editor and default sortability. */
export type TableFieldKind = "text" | "number" | "date" | "select" | "tags";

export type TableFieldOption = { value: string; label: string };

export type TableFilterOperator =
  "is" | "is_not" | "is_empty" | "is_not_empty" | "is_any_of";

/**
 * One condition. `values` holds the option values (or free text) to compare
 * against; empty/has-value operators ignore it.
 */
export type TableFilterCondition = {
  field: string;
  operator: TableFilterOperator;
  values: string[];
};

/**
 * Conditions inside one group are OR-ed together; groups are AND-ed with each
 * other. An empty `field` marks a condition the drawer still needs a field for.
 */
export type TableFilterGroup = { conditions: TableFilterCondition[] };

export type TableFilters = { groups: TableFilterGroup[] };

export type TableSort = { field: string; direction: "asc" | "desc" } | null;

export type TableColumn<Row> = {
  id: string;
  label: string;
  kind: TableFieldKind;
  /** Tailwind width class, e.g. "w-48"; leave unset for a flexible column. */
  width?: string;
  /** Header and cell alignment; numbers read best end-aligned. Default: start. */
  align?: "start" | "end";
  /** Renders the cell for one row. */
  cell: (row: Row) => ReactNode;
  /** Default: true for text, number, date, and select kinds (tags default off). */
  sortable?: boolean;
  /** Default: true. */
  filterable?: boolean;
  /** Option list for select and tags kinds; drives the filter value editor. */
  filterOptions?: TableFieldOption[];
  /** Column-manager grouping, e.g. "contact" or "company". */
  group: string;
};

/** Describes one field to the filter and sort editors. */
export type TableFilterDescriptor = {
  field: string;
  label: string;
  kind: TableFieldKind;
  options?: TableFieldOption[];
  group: string;
};
