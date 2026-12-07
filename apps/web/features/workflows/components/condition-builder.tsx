"use client";

import { useTranslations } from "next-intl";

import {
  Button,
  Field,
  Input,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  GripVerticalIcon,
  MoreHorizontalIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import {
  CONDITION_FIELDS,
  CONDITION_FIELD_GROUPS,
  defaultConditionConfig,
  fieldByValue,
  operatorsForFieldKind,
  valueHelpFor,
  type ConditionBranch,
  type ConditionConfig,
  type ConditionFieldKind,
  type ConditionSegment,
} from "@systemcraft/shared";
import { cn } from "@/lib/utils";

function newSegment(): ConditionSegment {
  return { field: "tags", operator: "Includes", value: [], join: "AND" };
}

function segmentValue(
  segment: ConditionSegment,
  onChange: (value: string | string[]) => void,
  tA11y: (key: "addTagValue" | "conditionValue") => string,
) {
  const field = fieldByValue(segment.field);
  const kind: ConditionFieldKind = field?.kind ?? "text";
  const help = field ? valueHelpFor(field) : "";
  if (kind === "tags") {
    const tags = Array.isArray(segment.value)
      ? segment.value
      : [String(segment.value)];
    return (
      <div>
        <div className="flex flex-wrap gap-1 rounded-md border p-2">
          {tags.filter(Boolean).map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-primary/10 px-2 py-0.5 text-xs"
            >
              {tag}
              <button
                type="button"
                aria-label={`Remove ${tag}`}
                onClick={() => onChange(tags.filter((item) => item !== tag))}
                className="ml-1 text-muted-foreground hover:text-foreground"
              >
                ×
              </button>
            </span>
          ))}
          <input
            aria-label={tA11y("addTagValue")}
            placeholder="Add a tag"
            className="min-w-24 flex-1 rounded-sm bg-transparent text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.currentTarget.value.trim()) {
                event.preventDefault();
                onChange([
                  ...tags.filter(Boolean),
                  event.currentTarget.value.trim(),
                ]);
                event.currentTarget.value = "";
              }
            }}
          />
        </div>
        {help ? (
          <p className="mt-1 text-[10px] text-muted-foreground">{help}</p>
        ) : null}
      </div>
    );
  }
  const asText = Array.isArray(segment.value)
    ? segment.value.join(",")
    : segment.value;
  return (
    <div>
      {field?.options ? (
        <Select
          value={String(asText)}
          onValueChange={(value) => onChange(value ?? "")}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select a value" />
          </SelectTrigger>
          <SelectContent>
            {field.options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          type={
            kind === "date" ? "date" : kind === "number" ? "number" : "text"
          }
          value={String(asText ?? "")}
          placeholder="Value"
          aria-label={tA11y("conditionValue")}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {help ? (
        <p className="mt-1 text-[10px] text-muted-foreground">{help}</p>
      ) : null}
    </div>
  );
}

/** GHL-style If/else condition builder. */
export function ConditionBuilder({
  config,
  onChange,
}: {
  config: Record<string, unknown>;
  onChange: (config: Record<string, unknown>) => void;
}) {
  const tA11y = useTranslations("a11y");
  const parsed = defaultConditionConfig();
  const current: ConditionConfig = {
    ...parsed,
    actionName:
      typeof config["actionName"] === "string"
        ? config["actionName"]
        : parsed.actionName,
    recipe:
      typeof config["recipe"] === "string" ? config["recipe"] : parsed.recipe,
    branches: Array.isArray(config["branches"])
      ? (config["branches"] as ConditionBranch[])
      : parsed.branches,
    noneBranch:
      config["noneBranch"] && typeof config["noneBranch"] === "object"
        ? (config["noneBranch"] as ConditionConfig["noneBranch"])
        : parsed.noneBranch,
  };
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const update = (patch: Partial<ConditionConfig>) =>
    onChange({ ...current, ...patch });
  const updateBranch = (index: number, next: ConditionBranch) => {
    const branches = [...current.branches];
    branches[index] = next;
    update({ branches });
  };
  const updateSegment = (
    branchIndex: number,
    segmentIndex: number,
    patch: Partial<ConditionSegment>,
  ) => {
    const branch = current.branches[branchIndex]!;
    const segments = [...(branch.segments ?? [])];
    segments[segmentIndex] = { ...segments[segmentIndex]!, ...patch };
    updateBranch(branchIndex, { ...branch, segments });
  };

  return (
    <div className="space-y-4">
      <Field>
        <p className="text-xs font-semibold text-muted-foreground">
          Action name
        </p>
        <Input
          value={current.actionName}
          aria-label={tA11y("actionName")}
          onChange={(event) => update({ actionName: event.target.value })}
        />
      </Field>
      <Field>
        <p className="text-xs font-semibold text-muted-foreground">
          Scenario recipe
        </p>
        <Select
          value={current.recipe}
          onValueChange={(value) =>
            update({ recipe: value ?? "Build your own" })
          }
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Build your own">Build your own</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      <div>
        <p className="text-xs font-semibold text-muted-foreground">Branches</p>
        <div className="mt-2 space-y-3">
          {current.branches.map((branch, branchIndex) => {
            const isCollapsed = collapsed[branch.id] ?? false;
            return (
              <div key={branch.id} className="rounded-lg border p-3">
                <div className="flex items-center gap-2">
                  <GripVerticalIcon
                    className="size-3.5 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    value={branch.name}
                    aria-label={`Branch ${branchIndex + 1} name`}
                    className="h-8"
                    onChange={(event) =>
                      updateBranch(branchIndex, {
                        ...branch,
                        name: event.target.value,
                      })
                    }
                  />
                  <button
                    type="button"
                    aria-label={
                      isCollapsed ? "Expand branch" : "Collapse branch"
                    }
                    onClick={() =>
                      setCollapsed((value) => ({
                        ...value,
                        [branch.id]: !isCollapsed,
                      }))
                    }
                    className="rounded p-1 text-muted-foreground hover:bg-muted"
                  >
                    {isCollapsed ? (
                      <ChevronDownIcon className="size-3.5" />
                    ) : (
                      <ChevronUpIcon className="size-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={tA11y("branchOptions")}
                    className="rounded p-1 text-muted-foreground hover:bg-muted"
                  >
                    <MoreHorizontalIcon className="size-3.5" />
                  </button>
                </div>
                {!isCollapsed ? (
                  <>
                    {(branch.segments ?? []).map((segment, segmentIndex) => {
                      const field = fieldByValue(segment.field);
                      return (
                        <div
                          key={segmentIndex}
                          className="mt-2 rounded-md bg-muted/40 p-2"
                        >
                          <div className="grid grid-cols-2 gap-2">
                            <Select
                              value={segment.field}
                              onValueChange={(value) => {
                                const nextField = fieldByValue(value ?? "");
                                updateSegment(branchIndex, segmentIndex, {
                                  field: value ?? "",
                                  operator: nextField
                                    ? operatorsForFieldKind(nextField.kind)[0]
                                    : "Is",
                                  value: nextField?.kind === "tags" ? [] : "",
                                });
                              }}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Field" />
                              </SelectTrigger>
                              <SelectContent>
                                {CONDITION_FIELD_GROUPS.map((group) => (
                                  <SelectGroup key={group}>
                                    <SelectLabel>{group}</SelectLabel>
                                    {CONDITION_FIELDS.filter(
                                      (item) => item.group === group,
                                    ).map((item) => (
                                      <SelectItem
                                        key={item.value}
                                        value={item.value}
                                      >
                                        {item.label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                ))}
                              </SelectContent>
                            </Select>
                            <Select
                              value={segment.operator}
                              onValueChange={(value) =>
                                updateSegment(branchIndex, segmentIndex, {
                                  operator: value ?? "Is",
                                })
                              }
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Operator" />
                              </SelectTrigger>
                              <SelectContent>
                                {operatorsForFieldKind(
                                  field?.kind ?? "text",
                                ).map((operator) => (
                                  <SelectItem key={operator} value={operator}>
                                    {operator}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="mt-2">
                            {segmentValue(
                              segment,
                              (value) =>
                                updateSegment(branchIndex, segmentIndex, {
                                  value,
                                }),
                              tA11y,
                            )}
                          </div>
                          <div className="mt-2 flex items-center gap-1">
                            {(["AND", "OR"] as const).map((join) => (
                              <button
                                key={join}
                                type="button"
                                onClick={() =>
                                  updateSegment(branchIndex, segmentIndex, {
                                    join,
                                  })
                                }
                                className={cn(
                                  "rounded border px-2 py-0.5 text-xs",
                                  segment.join === join
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-background",
                                )}
                              >
                                {join}
                              </button>
                            ))}
                            <button
                              type="button"
                              aria-label={tA11y("removeSegment")}
                              onClick={() =>
                                updateBranch(branchIndex, {
                                  ...branch,
                                  segments: (branch.segments ?? []).filter(
                                    (_, index) => index !== segmentIndex,
                                  ),
                                })
                              }
                              className="ml-auto rounded p-1 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2Icon className="size-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      className="mt-2 text-sm text-primary hover:underline"
                      onClick={() =>
                        updateBranch(branchIndex, {
                          ...branch,
                          segments: [...(branch.segments ?? []), newSegment()],
                        })
                      }
                    >
                      + Add segment
                    </button>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              update({
                branches: [
                  ...current.branches,
                  {
                    id: crypto.randomUUID(),
                    name: "Branch",
                    segments: [newSegment()],
                  },
                ],
              })
            }
          >
            + Add branch
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              update({ branches: [...current.branches].reverse() })
            }
          >
            Reorder branches
          </Button>
        </div>
      </div>

      <div className="rounded-lg border p-3">
        <p className="text-xs font-semibold text-muted-foreground">
          None branch
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {current.noneBranch.condition}
        </p>
      </div>
    </div>
  );
}
