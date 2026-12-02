"use client";
import { useTranslations } from "next-intl";

import { Button } from "@systemcraft/design-system/components";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@systemcraft/design-system/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/ui/select";
import { ArrowDownIcon, ArrowUpIcon, ArrowUpDownIcon } from "lucide-react";
import type { TableFieldKind, TableFilterDescriptor, TableSort } from "./types";

/** Field kinds that can drive sorting by default. */
const SORTABLE_KINDS: readonly TableFieldKind[] = [
  "text",
  "number",
  "date",
  "select",
];

export type SortPopoverProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sort: TableSort;
  /** Applies immediately on every change; there is no draft. */
  onApply: (sort: TableSort) => void;
  fieldDescriptors: readonly TableFilterDescriptor[];
};

/**
 * Sort editor as a popover with its own trigger button. Picking a field or a
 * direction applies it right away; "Clear sort" removes the sort and closes.
 */
export function SortPopover({
  open,
  onOpenChange,
  sort,
  onApply,
  fieldDescriptors,
}: SortPopoverProps) {
  const t = useTranslations("crm");
  const sortableFields = fieldDescriptors.filter((descriptor) =>
    SORTABLE_KINDS.includes(descriptor.kind),
  );
  const activeField = sort
    ? fieldDescriptors.find((descriptor) => descriptor.field === sort.field)
    : undefined;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={<Button variant="outline" size="sm" className="shrink-0" />}
      >
        {sort?.direction === "asc" ? (
          <ArrowUpIcon className="size-3.5" />
        ) : sort?.direction === "desc" ? (
          <ArrowDownIcon className="size-3.5" />
        ) : (
          <ArrowUpDownIcon className="size-3.5 text-muted-foreground" />
        )}
        {activeField && sort
          ? t("sortBy", { label: activeField.label })
          : t("sort")}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <Select
          value={sort?.field ?? null}
          onValueChange={(value) => {
            if (value === null) return;
            onApply({ field: value, direction: "asc" });
          }}
        >
          <SelectTrigger
            size="sm"
            className="w-full"
            aria-label={t("sortField")}
          >
            <SelectValue placeholder={t("pickAField")}>
              {(value: unknown) =>
                sortableFields.find((descriptor) => descriptor.field === value)
                  ?.label ?? ""
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {sortableFields.map((descriptor) => (
              <SelectItem key={descriptor.field} value={descriptor.field}>
                {descriptor.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div
          className="flex gap-1.5"
          role="group"
          aria-label={t("sortDirection")}
        >
          <Button
            variant="outline"
            size="sm"
            className="flex-1 aria-pressed:bg-muted aria-pressed:text-foreground"
            disabled={!sort}
            aria-pressed={sort?.direction === "asc"}
            onClick={() =>
              sort && onApply({ field: sort.field, direction: "asc" })
            }
          >
            <ArrowUpIcon />

            {t("ascending")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1 aria-pressed:bg-muted aria-pressed:text-foreground"
            disabled={!sort}
            aria-pressed={sort?.direction === "desc"}
            onClick={() =>
              sort && onApply({ field: sort.field, direction: "desc" })
            }
          >
            <ArrowDownIcon />

            {t("descending")}
          </Button>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="justify-center text-muted-foreground"
          disabled={!sort}
          onClick={() => {
            onApply(null);
            onOpenChange(false);
          }}
        >
          {t("clearSort")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
