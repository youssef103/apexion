/**
 * Generic, presentational CRM table kit: data and config in props, no oRPC,
 * no contacts, no database. Page-level wiring lives in the tab components.
 */
export { CrmTable } from "./crm-table";
export { FilterDrawer } from "./filter-drawer";
export { SortPopover } from "./sort-popover";
export { ColumnsManager } from "./columns-manager";
export { TableToolbar } from "./toolbar";
export { BulkBar } from "./bulk-bar";
export { TablePagination } from "./pagination";
export type {
  TableFieldOption,
  TableFilters,
  TableSort,
  TableColumn,
  TableFilterDescriptor,
} from "./types";
