"use client";
import { useTranslations } from "next-intl";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@systemcraft/design-system/components";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import { Input } from "@systemcraft/design-system/ui/input";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/ui/sheet";
import { ChevronDownIcon, PlusIcon, Trash2Icon } from "lucide-react";
import type {
  TableFilterDescriptor,
  TableFieldKind,
  TableFieldOption,
  TableFilterCondition,
  TableFilterOperator,
  TableFilters,
} from "./types";

const OPERATORS_REQUIRING_VALUES = new Set<TableFilterOperator>([
  "is",
  "is_not",
  "is_any_of",
]);

const OPERATORS_BY_KIND: Record<
  TableFieldKind,
  readonly TableFilterOperator[]
> = {
  text: ["is", "is_not", "is_empty", "is_not_empty"],
  number: ["is", "is_not", "is_empty", "is_not_empty"],
  date: ["is", "is_not", "is_empty", "is_not_empty"],
  select: ["is", "is_not", "is_empty", "is_not_empty", "is_any_of"],
  tags: ["is", "is_not", "is_empty", "is_not_empty", "is_any_of"],
};

const OPERATOR_LABELS = (
  t: (key: string) => string,
): Record<TableFilterOperator, string> => ({
  is: t("is"),
  is_not: t("isNot"),
  is_empty: t("isEmpty"),
  is_not_empty: t("isNotEmpty"),
  is_any_of: t("isAnyOf"),
});

const EMPTY_CONDITION: TableFilterCondition = {
  field: "",
  operator: "is",
  values: [],
};

export type FilterDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The currently applied filters; re-seeds the draft each time the drawer opens. */
  filters: TableFilters;
  onApply: (filters: TableFilters) => void;
  fieldDescriptors: readonly TableFilterDescriptor[];
};

/**
 * Filter editor as a right-side sheet. Conditions inside a group are OR-ed
 * ("or" between rows); groups are AND-ed ("and" between group cards). Draft
 * edits are local; Apply reports the cleaned filters to the caller.
 */
export function FilterDrawer({
  open,
  onOpenChange,
  filters,
  onApply,
  fieldDescriptors,
}: FilterDrawerProps) {
  const t = useTranslations("crm");
  const [draft, setDraft] = React.useState<TableFilters>(() =>
    structuredClone(filters),
  );
  const wasOpen = React.useRef(false);

  React.useEffect(() => {
    if (open && !wasOpen.current) setDraft(structuredClone(filters));
    wasOpen.current = open;
  }, [open, filters]);

  const hasConditions = draft.groups.some(
    (group) => group.conditions.length > 0,
  );

  const addCondition = (groupIndex: number) => {
    setDraft((current) => ({
      groups: current.groups.map((group, index) =>
        index === groupIndex
          ? { conditions: [...group.conditions, { ...EMPTY_CONDITION }] }
          : group,
      ),
    }));
  };

  const addGroup = () => {
    setDraft((current) => ({
      groups: [...current.groups, { conditions: [{ ...EMPTY_CONDITION }] }],
    }));
  };

  const updateCondition = (
    groupIndex: number,
    conditionIndex: number,
    condition: TableFilterCondition,
  ) => {
    setDraft((current) => ({
      groups: current.groups.map((group, index) =>
        index === groupIndex
          ? {
              conditions: group.conditions.map((entry, entryIndex) =>
                entryIndex === conditionIndex ? condition : entry,
              ),
            }
          : group,
      ),
    }));
  };

  const removeCondition = (groupIndex: number, conditionIndex: number) => {
    setDraft((current) => ({
      groups: current.groups
        .map((group, index) =>
          index === groupIndex
            ? {
                conditions: group.conditions.filter(
                  (_, entryIndex) => entryIndex !== conditionIndex,
                ),
              }
            : group,
        )
        .filter((group) => group.conditions.length > 0),
    }));
  };

  const apply = () => {
    onApply({
      groups: draft.groups
        .map((group) => ({
          conditions: group.conditions.filter(
            (condition) => condition.field !== "",
          ),
        }))
        .filter((group) => group.conditions.length > 0),
    });
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b px-4 py-4">
          <SheetTitle>{t("filters")}</SheetTitle>
          <SheetDescription>
            {t("rowsMatchWhenAllConditionsInAGroupMatchConditionsAreOrEd")}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
          {draft.groups.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {t("noFiltersYetAddAFilterToNarrowTheTable")}
            </p>
          )}
          {draft.groups.map((group, groupIndex) => (
            <React.Fragment key={groupIndex}>
              {groupIndex > 0 && (
                <div aria-hidden="true" className="flex items-center gap-2">
                  <span className="h-px flex-1 bg-border" />
                  <span className="text-xs text-muted-foreground">and</span>
                  <span className="h-px flex-1 bg-border" />
                </div>
              )}
              <div className="flex flex-col gap-2 rounded-xl border p-2">
                {group.conditions.map((condition, conditionIndex) => (
                  <React.Fragment key={conditionIndex}>
                    {conditionIndex > 0 && (
                      <span
                        aria-hidden="true"
                        className="ps-1 text-xs text-muted-foreground"
                      >
                        or
                      </span>
                    )}
                    <FilterConditionRow
                      condition={condition}
                      descriptors={fieldDescriptors}
                      onChange={(next) =>
                        updateCondition(groupIndex, conditionIndex, next)
                      }
                      onRemove={() =>
                        removeCondition(groupIndex, conditionIndex)
                      }
                    />
                  </React.Fragment>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-start text-muted-foreground"
                  onClick={() => addCondition(groupIndex)}
                >
                  <PlusIcon />

                  {t("addNestedFilter")}
                </Button>
              </div>
            </React.Fragment>
          ))}
          <Button
            variant="outline"
            size="sm"
            className="justify-start"
            onClick={addGroup}
          >
            <PlusIcon />

            {t("addFilter")}
          </Button>
          {hasConditions && (
            <Button
              variant="ghost"
              size="sm"
              className="self-start text-muted-foreground"
              onClick={() => setDraft({ groups: [] })}
            >
              {t("clearAllFilters")}
            </Button>
          )}
        </div>
        <SheetFooter className="flex-row gap-2 border-t px-4 py-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button onClick={apply}>{t("applyFilters")}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

type FilterConditionRowProps = {
  condition: TableFilterCondition;
  descriptors: readonly TableFilterDescriptor[];
  onChange: (condition: TableFilterCondition) => void;
  onRemove: () => void;
};

function FilterConditionRow({
  condition,
  descriptors,
  onChange,
  onRemove,
}: FilterConditionRowProps) {
  const t = useTranslations("crm");
  const descriptor = descriptors.find(
    (entry) => entry.field === condition.field,
  );
  const kind = descriptor?.kind ?? null;
  const operators = kind ? OPERATORS_BY_KIND[kind] : [];

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border bg-muted/20 p-2">
      <div className="flex items-center justify-between gap-2">
        <FieldPicker
          descriptors={descriptors}
          value={condition.field}
          onSelect={(field) => onChange({ field, operator: "is", values: [] })}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("removeFilter")}
          onClick={onRemove}
        >
          <Trash2Icon />
        </Button>
      </div>
      {kind && (
        <div className="flex items-center gap-2">
          <Select
            value={condition.operator}
            onValueChange={(value) => {
              if (value === null || value === condition.operator) return;
              const nextOperator = value as TableFilterOperator;
              onChange({
                ...condition,
                operator: nextOperator,
                values: OPERATORS_REQUIRING_VALUES.has(nextOperator)
                  ? condition.values
                  : [],
              });
            }}
          >
            <SelectTrigger
              size="sm"
              className="shrink-0"
              aria-label={t("operator")}
            >
              <SelectValue>
                {(value: unknown) =>
                  OPERATOR_LABELS(t)[value as TableFilterOperator] ??
                  String(value ?? "")
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {operators.map((operator) => (
                <SelectItem key={operator} value={operator}>
                  {OPERATOR_LABELS(t)[operator]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {OPERATORS_REQUIRING_VALUES.has(condition.operator) && (
            <FilterValueEditor
              kind={kind}
              operator={condition.operator}
              values={condition.values}
              options={descriptor?.options}
              onChange={(values) => onChange({ ...condition, values })}
            />
          )}
        </div>
      )}
    </div>
  );
}

type FieldPickerProps = {
  descriptors: readonly TableFilterDescriptor[];
  value: string;
  onSelect: (field: string) => void;
};

/** Searchable field list grouped by the descriptors' group. */
function FieldPicker({ descriptors, value, onSelect }: FieldPickerProps) {
  const t = useTranslations("crm");
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const selected = descriptors.find((entry) => entry.field === value);

  const groups = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    const collected = new Map<string, TableFilterDescriptor[]>();
    for (const descriptor of descriptors) {
      if (query && !descriptor.label.toLowerCase().includes(query)) continue;
      const list = collected.get(descriptor.group) ?? [];
      list.push(descriptor);
      collected.set(descriptor.group, list);
    }
    return [...collected.entries()];
  }, [descriptors, search]);

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setSearch("");
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="max-w-44 justify-start font-normal"
          />
        }
      >
        <span className="truncate">
          {selected ? selected.label : t("selectAField")}
        </span>
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <div className="border-b p-1.5">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("searchFields")}
            className="h-7 text-sm"
          />
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {groups.map(([group, fields]) => (
            <div key={group}>
              <p className="px-2 py-1 text-xs text-muted-foreground">{group}</p>
              {fields.map((field) => (
                <button
                  key={field.field}
                  type="button"
                  className={cn(
                    "w-full rounded-md px-2 py-1.5 text-start text-sm outline-none",
                    "hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground",
                  )}
                  onClick={() => {
                    onSelect(field.field);
                    setOpen(false);
                    setSearch("");
                  }}
                >
                  {field.label}
                </button>
              ))}
            </div>
          ))}
          {groups.length === 0 && (
            <p className="px-2 py-4 text-center text-sm text-muted-foreground">
              {t("noFieldsMatchYourSearch")}
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

type FilterValueEditorProps = {
  kind: TableFieldKind;
  operator: TableFilterOperator;
  values: string[];
  options?: TableFieldOption[];
  onChange: (values: string[]) => void;
};

function FilterValueEditor({
  kind,
  operator,
  values,
  options,
  onChange,
}: FilterValueEditorProps) {
  const t = useTranslations("crm");
  if (kind === "text" || kind === "number" || kind === "date") {
    return (
      <Input
        type={kind === "number" ? "number" : kind === "date" ? "date" : "text"}
        value={values[0] ?? ""}
        onChange={(event) =>
          onChange(event.target.value ? [event.target.value] : [])
        }
        className="h-7 min-w-0 flex-1 text-sm"
        aria-label={t("filterValue")}
      />
    );
  }

  // Select and tags kinds pick from their option list; "is any of" allows several.
  const multiple = operator === "is_any_of";
  const toggle = (optionValue: string) => {
    if (values.includes(optionValue)) {
      onChange(values.filter((value) => value !== optionValue));
      return;
    }
    onChange(multiple ? [...values, optionValue] : [optionValue]);
  };

  return (
    <div className="max-h-40 min-w-0 flex-1 overflow-y-auto rounded-lg border p-1">
      {(options ?? []).map((option) => {
        const inputId = `filter-value-${option.value}`;
        return (
          <label
            key={option.value}
            htmlFor={inputId}
            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 hover:bg-muted/50"
          >
            <Checkbox
              id={inputId}
              checked={values.includes(option.value)}
              onCheckedChange={() => toggle(option.value)}
            />
            <span className="truncate text-sm">{option.label}</span>
          </label>
        );
      })}
      {(options ?? []).length === 0 && (
        <p className="px-2 py-2 text-sm text-muted-foreground">
          {t("noOptionsAvailableForThisField")}
        </p>
      )}
    </div>
  );
}
