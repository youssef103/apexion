"use client";
import { useTranslations } from "next-intl";

import * as React from "react";
import { Button, buttonVariants } from "@systemcraft/design-system/components";
import { XIcon } from "lucide-react";
import type { VariantProps } from "class-variance-authority";

export type BulkBarAction = {
  label: string;
  icon?: React.ReactNode;
  /** Receives the current selection ids when triggered. */
  onSelect: (selectedIds: string[]) => void;
  disabled?: boolean;
  variant?: VariantProps<typeof buttonVariants>["variant"];
};

export type BulkBarProps = {
  selectedIds: readonly string[];
  /** Total matching rows across pages; enables "select all" when provided. */
  totalCount?: number;
  /** Whether "select all" means every filtered id is up to the caller. */
  onSelectAll?: () => void;
  onClearSelection: () => void;
  actions: readonly BulkBarAction[];
};

/**
 * Fixed bottom bar for the current selection. Renders nothing while the
 * selection is empty.
 */
export function BulkBar({
  selectedIds,
  totalCount,
  onSelectAll,
  onClearSelection,
  actions,
}: BulkBarProps) {
  const t = useTranslations("crm");
  const selectedCount = selectedIds.length;
  const canSelectAll =
    onSelectAll !== undefined &&
    totalCount !== undefined &&
    selectedCount < totalCount;

  if (selectedCount === 0) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-4 py-2.5 shadow-soft backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2">
        <span aria-live="polite" className="text-sm font-medium">
          {t("selectedCount", { count: selectedCount })}
        </span>
        {canSelectAll && (
          <Button variant="ghost" size="sm" onClick={onSelectAll}>
            {t("selectAllCount", { count: totalCount })}
          </Button>
        )}
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          {actions.map((action) => (
            <Button
              key={action.label}
              variant={action.variant ?? "outline"}
              size="sm"
              disabled={action.disabled}
              onClick={() => action.onSelect([...selectedIds])}
            >
              {action.icon}
              {action.label}
            </Button>
          ))}
          <Button variant="ghost" size="sm" onClick={onClearSelection}>
            <XIcon />

            {t("clearSelection")}
          </Button>
        </div>
      </div>
    </div>
  );
}
