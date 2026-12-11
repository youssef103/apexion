"use client";

import { useTranslations } from "next-intl";

import { Button } from "@systemcraft/design-system/components";
import { Columns3Icon } from "lucide-react";

import { ColumnsManager } from "./columns-manager";
import type { TableColumnsManagerProps } from "./use-table-columns";

type ManageFieldsButtonProps = {
  /** `useTableColumns(...).managerProps`. */
  manager: TableColumnsManagerProps;
  /** Overrides the translated "Manage fields". */
  label?: string;
  className?: string;
};

/**
 * Trigger plus its drawer. Shows "Manage fields" and a "7/35 columns" count,
 * so it can sit in any page header or toolbar.
 */
export function ManageFieldsButton({
  manager,
  label,
  className,
}: ManageFieldsButtonProps) {
  const t = useTranslations("common");
  const total = manager.allColumns.length;
  const visible = manager.visibleIds.length;
  return (
    <>
      <Button
        variant="outline"
        className={className}
        aria-haspopup="dialog"
        onClick={() => manager.onOpenChange(true)}
      >
        <Columns3Icon aria-hidden />
        {label ?? t("manageFields")}
        <span className="text-xs font-normal text-muted-foreground">
          {t("manageFieldsColumnsCount", { visible, total })}
        </span>
      </Button>
      <ColumnsManager
        {...manager}
        labels={{
          title: label ?? t("manageFields"),
          ...manager.labels,
        }}
      />
    </>
  );
}
