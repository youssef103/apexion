"use client";
import { useTranslations } from "next-intl";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@systemcraft/design-system/components";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import { Input } from "@systemcraft/design-system/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/ui/sheet";
import { ChevronRightIcon } from "lucide-react";

export type ColumnMeta = {
  id: string;
  label: string;
  group: string;
};

export type ColumnsManagerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Every column the table supports, in the order Apply reports visibility. */
  allColumns: readonly ColumnMeta[];
  visibleIds: readonly string[];
  onApply: (visibleIds: string[]) => void;
  /** Optional slot, e.g. an "add custom field" link. */
  addCustomField?: React.ReactNode;
};

/**
 * Column manager as a right-side sheet: toggles for the columns already in the
 * table, plus collapsible "add fields" groups for the hidden ones. One draft
 * set drives both sections, so removing and re-adding a column keeps its place.
 */
export function ColumnsManager({
  open,
  onOpenChange,
  allColumns,
  visibleIds,
  onApply,
  addCustomField,
}: ColumnsManagerProps) {
  const t = useTranslations("crm");
  const [draft, setDraft] = React.useState<ReadonlySet<string>>(new Set());
  const [search, setSearch] = React.useState("");
  const [collapsed, setCollapsed] = React.useState<ReadonlySet<string>>(
    new Set(),
  );
  const wasOpen = React.useRef(false);

  React.useEffect(() => {
    if (open && !wasOpen.current) {
      setDraft(new Set(visibleIds));
      setSearch("");
      setCollapsed(new Set());
    }
    wasOpen.current = open;
  }, [open, visibleIds]);

  const query = search.trim().toLowerCase();
  const matches = (column: ColumnMeta) =>
    !query ||
    column.label.toLowerCase().includes(query) ||
    column.group.toLowerCase().includes(query);

  const visibleColumns = allColumns.filter(
    (column) => draft.has(column.id) && matches(column),
  );

  const hiddenGroups: Array<[string, ColumnMeta[]]> = [];
  for (const column of allColumns) {
    if (draft.has(column.id) || !matches(column)) continue;
    const existing = hiddenGroups.find(([group]) => group === column.group);
    if (existing) {
      existing[1].push(column);
    } else {
      hiddenGroups.push([column.group, [column]]);
    }
  }

  const toggle = (id: string, checked: boolean) => {
    setDraft((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const toggleCollapsed = (group: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  };

  const apply = () => {
    onApply(
      allColumns
        .filter((column) => draft.has(column.id))
        .map((column) => column.id),
    );
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b px-4 py-4">
          <SheetTitle>{t("columns")}</SheetTitle>
          <SheetDescription>
            {t("chooseWhichFieldsTheTableShows")}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("searchFields")}
            className="text-sm"
          />
          <section className="flex flex-col gap-1">
            <p className="text-xs font-medium text-muted-foreground">
              {t("fieldsInTable")}
            </p>
            {visibleColumns.length === 0 ? (
              <p className="px-2 py-1 text-sm text-muted-foreground">
                {t("noFieldsMatchYourSearch")}
              </p>
            ) : (
              visibleColumns.map((column) => (
                <ColumnToggleRow
                  key={column.id}
                  id={`columns-in-table-${column.id}`}
                  label={column.label}
                  checked
                  onToggle={(checked) => toggle(column.id, checked)}
                />
              ))
            )}
          </section>
          {hiddenGroups.length > 0 && (
            <section className="flex flex-col gap-1">
              <p className="text-xs font-medium text-muted-foreground">
                {t("addFields")}
              </p>
              {hiddenGroups.map(([group, fields]) => {
                const isCollapsed = collapsed.has(group);
                return (
                  <div key={group}>
                    <button
                      type="button"
                      aria-expanded={!isCollapsed}
                      className="flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-start text-sm font-medium outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                      onClick={() => toggleCollapsed(group)}
                    >
                      <ChevronRightIcon
                        className={cn(
                          "size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none",
                          !isCollapsed && "rotate-90",
                        )}
                      />
                      {group}
                      <span className="ms-auto text-xs font-normal text-muted-foreground">
                        {fields.length}
                      </span>
                    </button>
                    {!isCollapsed && (
                      <div className="ps-3 pb-1">
                        {fields.map((column) => (
                          <ColumnToggleRow
                            key={column.id}
                            id={`columns-add-${column.id}`}
                            label={column.label}
                            checked={false}
                            onToggle={(checked) => toggle(column.id, checked)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}
          {addCustomField}
        </div>
        <SheetFooter className="flex-row items-center gap-2 border-t px-4 py-3">
          <span className="me-auto text-sm text-muted-foreground">
            {t("fieldsCount", { count: draft.size, total: allColumns.length })}
          </span>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button onClick={apply}>{t("apply")}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

type ColumnToggleRowProps = {
  id: string;
  label: string;
  checked: boolean;
  onToggle: (checked: boolean) => void;
};

function ColumnToggleRow({
  id,
  label,
  checked,
  onToggle,
}: ColumnToggleRowProps) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50"
    >
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(nextChecked) => onToggle(nextChecked === true)}
      />
      <span className="truncate text-sm">{label}</span>
    </label>
  );
}
