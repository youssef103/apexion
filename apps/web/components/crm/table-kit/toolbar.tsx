"use client";
import { useTranslations } from "next-intl";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@systemcraft/design-system/components";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/ui/dropdown-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@systemcraft/design-system/ui/input-group";
import { EllipsisIcon, ListFilterIcon, SearchIcon } from "lucide-react";
import type { VariantProps } from "class-variance-authority";

export type TableToolbarAction = {
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  variant?: VariantProps<typeof buttonVariants>["variant"];
};

export type TableToolbarProps = {
  /** Pass-through slot on the view row's left, e.g. view tabs. */
  view?: React.ReactNode;
  /** Number of active filter groups/conditions; shows a badge when non-zero. */
  activeFilterCount?: number;
  onOpenFilters: () => void;
  /** Slot for the sort trigger, typically the SortPopover. */
  sortTrigger?: React.ReactNode;
  /** Count pill text, e.g. "128 contacts"; sits right after the sort trigger. */
  countLabel: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  /** Pass-through slot right of the search input, e.g. a columns trigger. */
  columnsTrigger?: React.ReactNode;
  /** Primary actions rendered on the view row's right. */
  actions?: readonly TableToolbarAction[];
  /** Overflow actions rendered inside the kebab menu on the view row's right. */
  menuItems?: readonly TableToolbarAction[];
  className?: string;
};

/**
 * The table toolbar, as two rows like the reference layout: a view row with
 * the view slot on the left and the action buttons with a kebab menu on the
 * right, then a toolbar row with filters, sort, and the count pill on the
 * left and the column trigger with the search input on the right. Search is
 * fully controlled — the caller owns any debouncing.
 */
export function TableToolbar({
  view,
  activeFilterCount = 0,
  onOpenFilters,
  sortTrigger,
  countLabel,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  columnsTrigger,
  actions,
  menuItems,
  className,
}: TableToolbarProps) {
  const t = useTranslations("crm");
  const hasViewRow =
    (view !== undefined && view !== null) ||
    (actions !== undefined && actions.length > 0) ||
    (menuItems !== undefined && menuItems.length > 0);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {hasViewRow && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">{view}</div>
          <div className="flex items-center gap-2">
            {actions?.map((action) => (
              <Button
                key={action.label}
                variant={action.variant ?? "outline"}
                size="sm"
                disabled={action.disabled}
                onClick={action.onSelect}
              >
                {action.icon}
                {action.label}
              </Button>
            ))}
            {menuItems && menuItems.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("moreActions")}
                    />
                  }
                >
                  <EllipsisIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {menuItems.map((item) => (
                    <DropdownMenuItem
                      key={item.label}
                      disabled={item.disabled}
                      onClick={item.onSelect}
                    >
                      {item.icon}
                      {item.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="outline" size="sm" onClick={onOpenFilters}>
            <ListFilterIcon />

            {t("filters")}
            {activeFilterCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-none font-medium text-primary-foreground">
                {activeFilterCount}
              </span>
            )}
          </Button>
          {sortTrigger}
          <span className="rounded-full bg-muted px-2.5 py-1 text-sm whitespace-nowrap text-foreground">
            {countLabel}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {columnsTrigger}
          <InputGroup className="w-56 bg-background">
            <InputGroupAddon align="inline-start">
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={searchValue}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={searchPlaceholder ?? t("search")}
              aria-label={t("search")}
            />
          </InputGroup>
        </div>
      </div>
    </div>
  );
}
