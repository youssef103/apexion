"use client";
import { useTranslations } from "next-intl";

import { Fragment, type ReactNode } from "react";
import { ChevronDownIcon, XIcon } from "lucide-react";
import { Button } from "@systemcraft/design-system/components";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type ContactsBulkAction = {
  id: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  /** Why the action can't run now; shown instead of hiding the action. */
  disabledReason?: string;
  destructive?: boolean;
};

export type ContactsBulkBarProps = {
  selectedCount: number;
  totalCount: number;
  onSelectAll: () => void;
  onClearSelection: () => void;
  /** Shown as buttons next to the counts. */
  primary: readonly ContactsBulkAction[];
  /** The "More" menu, in groups separated by a rule. */
  menuGroups: readonly (readonly ContactsBulkAction[])[];
};

/**
 * The selection bar above the contacts table: the counts, the main actions
 * and a "More" menu. Renders nothing while the selection is empty. An action
 * that can't run stays visible and says why.
 */
export function ContactsBulkBar({
  selectedCount,
  totalCount,
  onSelectAll,
  onClearSelection,
  primary,
  menuGroups,
}: ContactsBulkBarProps) {
  const t = useTranslations("crm");
  if (selectedCount === 0) return null;
  const canSelectAll = selectedCount < totalCount;

  return (
    <div
      role="toolbar"
      aria-label={t("bulkActionsForSelectedContacts")}
      className="flex flex-wrap items-center gap-1.5"
    >
      <span className="flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
        <span aria-live="polite">
          {t("selectedCount", { count: selectedCount })}
        </span>
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 ps-2 text-primary"
          disabled={!canSelectAll}
          onClick={onSelectAll}
        >
          {t("selectAllCount", { count: totalCount })}
        </Button>
      </span>
      {primary.map((action) => (
        <Button
          key={action.id}
          variant="ghost"
          size="sm"
          className={cn(action.destructive && "text-destructive")}
          disabled={action.disabledReason !== undefined}
          title={action.disabledReason}
          onClick={action.onSelect}
        >
          {action.icon}
          {action.label}
        </Button>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
          {t("more")}
          <ChevronDownIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          {menuGroups.map((group, index) => (
            <Fragment key={group[0]?.id ?? index}>
              {index > 0 && <DropdownMenuSeparator />}
              {group.map((action) => (
                <DropdownMenuItem
                  key={action.id}
                  disabled={action.disabledReason !== undefined}
                  variant={action.destructive ? "destructive" : "default"}
                  onClick={action.onSelect}
                >
                  {action.icon}
                  <span className="flex min-w-0 flex-col">
                    <span>{action.label}</span>
                    {action.disabledReason !== undefined && (
                      <span className="text-xs whitespace-normal text-muted-foreground">
                        {action.disabledReason}
                      </span>
                    )}
                  </span>
                </DropdownMenuItem>
              ))}
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button variant="ghost" size="sm" onClick={onClearSelection}>
        <XIcon aria-hidden />
        {t("clearSelection")}
      </Button>
    </div>
  );
}
