"use client";

import { MoreHorizontalIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@systemcraft/design-system/components";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/ui/tooltip";

/** Tabs shown before the rest collapse into the "…" menu. */
const MAX_VISIBLE_TABS = 3;

export type ViewTabEntry = { id: string; label: string };

/**
 * Split lists into the tabs shown in the rail and the ones collapsed into
 * "…". The rail stays short while "All" and "+ Add" remain one click away,
 * and the list you are on is always a tab, even when it would otherwise sort
 * into the menu.
 */
export function splitViewTabs<T extends { id: string }>(
  lists: readonly T[],
  activeId: string | null,
): { visible: T[]; overflow: T[] } {
  const activeList = lists.find((list) => list.id === activeId) ?? null;
  const hiddenActive =
    activeList !== null && lists.indexOf(activeList) >= MAX_VISIBLE_TABS
      ? activeList
      : null;
  const visible = hiddenActive
    ? [
        hiddenActive,
        ...lists
          .filter((list) => list.id !== hiddenActive.id)
          .slice(0, MAX_VISIBLE_TABS - 1),
      ]
    : lists.slice(0, MAX_VISIBLE_TABS);
  const visibleIds = new Set(visible.map((list) => list.id));
  return {
    visible,
    overflow: lists.filter((list) => !visibleIds.has(list.id)),
  };
}

export function ViewTab({
  label,
  active,
  onSelect,
}: {
  label: string;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={active}
            // Selected matches the sidebar's active nav: the accent wash plus
            // medium weight, with the label staying full-contrast.
            className="h-8 max-w-56 rounded-lg px-3 text-sm text-muted-foreground aria-pressed:bg-background aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-foreground/10 fine-hover:bg-background/70 fine-hover:text-foreground"
            onClick={onSelect}
          />
        }
      >
        <span className="truncate">{label}</span>
      </TooltipTrigger>
      {/* The full name, since the label truncates. The dashboard's shared
          provider makes the first hover wait and later ones appear instantly. */}
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

/** The "…" button holding the tabs that did not fit in the rail. */
export function OverflowTabsMenu({
  entries,
  onSelect,
}: {
  entries: readonly ViewTabEntry[];
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("crm");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={t("moreSmartLists")}
            className="h-8 w-8 shrink-0 rounded-lg px-0 text-muted-foreground fine-hover:bg-background/70 fine-hover:text-foreground"
          />
        }
      >
        <MoreHorizontalIcon className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-w-64">
        {entries.map((entry) => (
          <DropdownMenuItem key={entry.id} onClick={() => onSelect(entry.id)}>
            <span className="truncate">{entry.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
