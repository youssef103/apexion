"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  ListFilterIcon,
  LockIcon,
  Maximize2Icon,
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import {
  WORKFLOW_ACTIONS_CATALOG,
  WORKFLOW_STEP_TIMEOUT,
  WORKFLOW_APPS,
  WORKFLOW_TRIGGERS,
  isWorkflowMergeField,
  workflowFieldSpecsForKind,
  type WorkflowCatalogItem,
  type WorkflowFieldSpec,
  type WorkflowNode,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { MergeInput, MergeTextarea } from "@/components/ui/merge-fields";
import { ConditionBuilder } from "./condition-builder";

type PanelMode = "trigger" | "action";

export type AddSelection = { kind: string; type: PanelMode } | null;

function groupByCategory(items: readonly WorkflowCatalogItem[]) {
  const groups = new Map<string, WorkflowCatalogItem[]>();
  for (const item of items) {
    const list = groups.get(item.category) ?? [];
    list.push(item);
    groups.set(item.category, list);
  }
  return [...groups.entries()].map(([category, entries]) => ({
    category,
    entries,
  }));
}

/** Add → menu with exactly two items. Opening either replaces any open panel. */
export function AddMenu({
  onChoose,
  label = "Add",
  open,
  onOpenChange,
}: {
  onChoose: (mode: PanelMode) => void;
  label?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const tA11y = useTranslations("a11y");
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm" aria-label={tA11y("add")} />
        }
      >
        <PlusIcon className="size-3.5" /> {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => onChoose("trigger")}>
          Add trigger
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onChoose("action")}>
          Add action
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The single side panel shared by both modes: header, search + category jump,
 * two tabs (list and Apps), and grouped accordion rows. Selecting a row opens
 * its configuration panel in the parent builder.
 */
export function AddPanel({
  mode,
  onSelect,
  onClose,
}: {
  mode: PanelMode;
  onSelect: (selection: NonNullable<AddSelection>) => void;
  onClose: () => void;
}) {
  const tA11y = useTranslations("a11y");
  const [tab, setTab] = useState("list");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [maximized, setMaximized] = useState(false);
  const groupRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const source =
    mode === "trigger" ? WORKFLOW_TRIGGERS : WORKFLOW_ACTIONS_CATALOG;
  const groups = useMemo(
    () =>
      groupByCategory(source)
        .map((group) => ({
          ...group,
          entries: group.entries.filter((item) =>
            search
              ? item.label.toLowerCase().includes(search.toLowerCase())
              : true,
          ),
        }))
        .filter((group) => group.entries.length > 0),
    [source, search],
  );
  const appGroups = useMemo(() => {
    const installed = WORKFLOW_APPS.filter(
      (app) => app.category === "Installed",
    );
    const discover = WORKFLOW_APPS.filter((app) => app.category === "Discover");
    return [
      { category: "Installed", entries: installed },
      { category: "Discover", entries: discover },
    ];
  }, []);

  const effectiveExpanded = search ? (groups[0]?.category ?? null) : expanded;

  const jumpTo = (category: string) => {
    setTab("list");
    setExpanded(category);
    window.setTimeout(() => {
      groupRefs.current[category]?.scrollIntoView({
        block: "start",
      });
    }, 30);
  };

  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col border-s bg-background shadow-sm",
        maximized ? "w-full max-w-3xl" : "w-[min(380px,80vw)]",
      )}
      aria-label={mode === "trigger" ? "Add trigger" : "Add action"}
    >
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <h2 className="flex-1 text-sm font-semibold">
          {mode === "trigger" ? "Add trigger" : "Add action"}
        </h2>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={maximized ? "Restore panel" : "Expand panel"}
          onClick={() => setMaximized((value) => !value)}
        >
          <Maximize2Icon className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={tA11y("closePanel")}
          onClick={onClose}
        >
          <XIcon className="size-4" />
        </Button>
      </div>

      <div className="flex items-center gap-2 border-b px-4 py-3">
        <div className="flex flex-1 items-center gap-2 rounded-md border px-2 py-1.5">
          <SearchIcon className="size-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={
              mode === "trigger" ? "Search triggers" : "Search actions"
            }
            aria-label={
              mode === "trigger" ? "Search triggers" : "Search actions"
            }
            className="h-6 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label={tA11y("jumpToCategory")}
              />
            }
          >
            <ListFilterIcon className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(tab === "list" ? groups : appGroups).map((group) => (
              <DropdownMenuItem
                key={group.category}
                onClick={() => jumpTo(group.category)}
              >
                {group.category}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Tabs
        value={tab}
        onValueChange={setTab}
        className="flex min-h-0 flex-1 flex-col"
      >
        <TabsList className="w-full justify-start rounded-none border-b px-4">
          <TabsTrigger value="list">
            {mode === "trigger" ? "Triggers" : "Actions"}
          </TabsTrigger>
          <TabsTrigger value="apps">Apps</TabsTrigger>
        </TabsList>

        <div
          className="min-h-0 flex-1 overflow-y-auto px-3 py-2"
          data-panel-scroll
        >
          {tab === "list" ? (
            <Accordion
              value={(effectiveExpanded ? [effectiveExpanded] : []) as never}
              onValueChange={(value) =>
                setExpanded((value as string[])[0] ?? null)
              }
            >
              {groups.map((group) => (
                <div
                  key={group.category}
                  ref={(node) => {
                    groupRefs.current[group.category] = node;
                  }}
                >
                  <AccordionItem value={group.category}>
                    <AccordionTrigger className="px-1">
                      {group.category}
                      <Badge variant="secondary" className="ml-2 text-[10px]">
                        {group.entries.length}
                      </Badge>
                    </AccordionTrigger>
                    <AccordionContent>
                      <ul className="flex flex-col gap-0.5">
                        {group.entries.map((item) => (
                          <li key={item.label}>
                            <button
                              type="button"
                              disabled={!item.functional}
                              onClick={() =>
                                onSelect({ kind: item.kind, type: mode })
                              }
                              className={cn(
                                "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors",
                                item.functional
                                  ? "hover:bg-muted"
                                  : "cursor-not-allowed text-muted-foreground",
                              )}
                              title={item.description}
                            >
                              {item.functional ? (
                                <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
                              ) : (
                                <LockIcon className="size-3.5 shrink-0" />
                              )}
                              <span className="flex-1">{item.label}</span>
                              {!item.functional ? (
                                <Badge
                                  variant="outline"
                                  className="text-[10px]"
                                >
                                  Planned
                                </Badge>
                              ) : null}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </AccordionContent>
                  </AccordionItem>
                </div>
              ))}
            </Accordion>
          ) : (
            <Accordion
              value={(effectiveExpanded ? [effectiveExpanded] : []) as never}
              onValueChange={(value) =>
                setExpanded((value as string[])[0] ?? null)
              }
            >
              {appGroups.map((group) => (
                <div
                  key={group.category}
                  ref={(node) => {
                    groupRefs.current[group.category] = node;
                  }}
                >
                  <AccordionItem value={group.category}>
                    <AccordionTrigger className="px-1">
                      {group.category}
                    </AccordionTrigger>
                    <AccordionContent>
                      <ul className="flex flex-col gap-0.5">
                        {group.entries.map((app) => {
                          const appTriggers = WORKFLOW_TRIGGERS.filter(
                            (item) => item.category === app.name,
                          );
                          const appActions = WORKFLOW_ACTIONS_CATALOG.filter(
                            (item) => item.category === app.name,
                          );
                          const hasEntries =
                            appTriggers.length > 0 || appActions.length > 0;
                          if (!hasEntries) {
                            return (
                              <li key={app.name}>
                                <div className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm text-muted-foreground">
                                  <LockIcon className="size-3.5" />
                                  <span className="flex-1">{app.name}</span>
                                  <Badge
                                    variant="outline"
                                    className="text-[10px]"
                                  >
                                    Planned
                                  </Badge>
                                </div>
                              </li>
                            );
                          }
                          return (
                            <li key={app.name}>
                              <Accordion
                                value={
                                  expanded === `app:${app.name}`
                                    ? [`app:${app.name}`]
                                    : []
                                }
                                onValueChange={(value) =>
                                  setExpanded((value as string[])[0] ?? null)
                                }
                              >
                                <AccordionItem
                                  value={`app:${app.name}`}
                                  className="not-last:border-b-0"
                                >
                                  <AccordionTrigger className="px-2 py-2">
                                    <span className="flex items-center gap-2 text-sm">
                                      <LockIcon className="size-3.5" />
                                      {app.name}
                                    </span>
                                  </AccordionTrigger>
                                  <AccordionContent>
                                    {appTriggers.length > 0 ? (
                                      <div className="mb-2">
                                        <p className="px-2 text-[10px] font-medium text-muted-foreground">
                                          Triggers
                                        </p>
                                        {appTriggers.map((item) => (
                                          <div
                                            key={item.kind}
                                            className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-muted-foreground"
                                          >
                                            <ChevronRightIcon className="size-3" />{" "}
                                            {item.label}
                                            <Badge
                                              variant="outline"
                                              className="ml-auto text-[10px]"
                                            >
                                              Planned
                                            </Badge>
                                          </div>
                                        ))}
                                      </div>
                                    ) : null}
                                    {appActions.length > 0 ? (
                                      <div>
                                        <p className="px-2 text-[10px] font-medium text-muted-foreground">
                                          Actions
                                        </p>
                                        {appActions.map((item) => (
                                          <div
                                            key={item.kind}
                                            className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-muted-foreground"
                                          >
                                            <ChevronRightIcon className="size-3" />{" "}
                                            {item.label}
                                            <Badge
                                              variant="outline"
                                              className="ml-auto text-[10px]"
                                            >
                                              Planned
                                            </Badge>
                                          </div>
                                        ))}
                                      </div>
                                    ) : null}
                                  </AccordionContent>
                                </AccordionItem>
                              </Accordion>
                            </li>
                          );
                        })}
                      </ul>
                    </AccordionContent>
                  </AccordionItem>
                </div>
              ))}
            </Accordion>
          )}
        </div>
      </Tabs>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Node configuration panels

type ConfigPanelProps = {
  node: WorkflowNode;
  webhookUrl?: string;
  onConfigChange: (patch: Record<string, unknown>) => void;
  onNameChange: (name: string) => void;
  onColorChange?: (color?: string) => void;
  onTimeoutChange: (timeoutMs: number | undefined) => void;
  onSave: () => void;
  onClose: () => void;
};

function ConfigShell({
  title,
  description,
  color,
  onColorChange,
  timeoutMs,
  onTimeoutChange,
  onSave,
  onClose,
  children,
}: {
  title: string;
  description: string;
  color?: string;
  onColorChange?: (color?: string) => void;
  timeoutMs?: number;
  onTimeoutChange?: (timeoutMs: number | undefined) => void;
  onSave: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const tA11y = useTranslations("a11y");
  const t = useTranslations("workflows.canvas");
  return (
    <aside
      className="flex h-full w-[min(380px,80vw)] shrink-0 flex-col border-l bg-background shadow-sm"
      aria-label={title}
    >
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={tA11y("back")}
          onClick={onClose}
        >
          <ArrowLeftIcon className="size-4" />
        </Button>
        <div className="flex-1">
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={tA11y("learnMore")}
          nativeButton={false}
          render={
            <a
              href="https://help.gohighlevel.com/"
              target="_blank"
              rel="noreferrer"
            />
          }
        >
          <SparklesIcon className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={tA11y("closeConfiguration")}
          onClick={onClose}
        >
          <XIcon className="size-4" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {onColorChange ? (
          <Field>
            <FieldLabel htmlFor="builderpanels-nodecolor">
              {t("nodeColor")}
            </FieldLabel>
            <div className="flex items-center gap-2">
              <input
                id="builderpanels-nodecolor"
                type="color"
                aria-label={t("nodeColor")}
                value={color ?? "#3b82f6"}
                onChange={(event) => onColorChange(event.target.value)}
                className="size-9 rounded-md border bg-background p-1"
              />
              <Input
                value={color ?? ""}
                placeholder="#3b82f6"
                aria-label={t("nodeColor")}
                onChange={(event) => {
                  const value = event.target.value;
                  onColorChange(
                    /^#[0-9a-fA-F]{6}$/.test(value) ? value : undefined,
                  );
                }}
                className="flex-1 font-mono text-xs"
              />
            </div>
          </Field>
        ) : null}
        {onTimeoutChange ? (
          <Field>
            <FieldLabel htmlFor="builderpanels-executiontimeout">
              {t("executionTimeout")}
            </FieldLabel>
            <Input
              id="builderpanels-executiontimeout"
              type="number"
              min={WORKFLOW_STEP_TIMEOUT.minimumMs / 1000}
              max={WORKFLOW_STEP_TIMEOUT.maximumMs / 1000}
              step={1}
              value={timeoutMs === undefined ? "" : String(timeoutMs / 1000)}
              placeholder={String(WORKFLOW_STEP_TIMEOUT.defaultMs / 1000)}
              aria-label={t("executionTimeout")}
              onChange={(event) => {
                const value = event.target.value;
                if (value === "") {
                  onTimeoutChange(undefined);
                  return;
                }
                const seconds = Number(value);
                if (
                  Number.isInteger(seconds) &&
                  seconds >= WORKFLOW_STEP_TIMEOUT.minimumMs / 1000 &&
                  seconds <= WORKFLOW_STEP_TIMEOUT.maximumMs / 1000
                ) {
                  onTimeoutChange(seconds * 1000);
                }
              }}
            />
            <p className="text-xs text-muted-foreground">
              {t("executionTimeoutHint", {
                defaultSeconds: String(WORKFLOW_STEP_TIMEOUT.defaultMs / 1000),
                maximumSeconds: String(WORKFLOW_STEP_TIMEOUT.maximumMs / 1000),
              })}
            </p>
          </Field>
        ) : null}
        {children}
      </div>
      <div className="flex justify-end gap-2 border-t px-4 py-3">
        <Button variant="outline" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button size="sm" onClick={onSave}>
          Save
        </Button>
      </div>
    </aside>
  );
}

function UpperLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold text-muted-foreground">{children}</p>
  );
}

function TagMultiselect({
  value,
  onChange,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
}) {
  const tA11y = useTranslations("a11y");
  const [draft, setDraft] = useState("");
  return (
    <div className="rounded-md border p-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((tag) => (
          <Badge key={tag} variant="secondary" className="gap-1">
            {tag}
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              onClick={() => onChange(value.filter((item) => item !== tag))}
            >
              <XIcon className="size-3" />
            </button>
          </Badge>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Add a tag"
          aria-label={tA11y("addTag")}
          className="h-8"
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            if (draft.trim()) {
              onChange([...new Set([...value, draft.trim()])]);
              setDraft("");
            }
          }}
        >
          Add
        </Button>
      </div>
    </div>
  );
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item));
  if (typeof value === "string" && value.trim())
    return value.split(",").map((item) => item.trim());
  return [];
}

/** Renders one descriptor as a labelled control. */
function SpecField({
  spec,
  value,
  onChange,
  merge = false,
}: {
  spec: WorkflowFieldSpec;
  value: unknown;
  onChange: (value: unknown) => void;
  /** The server fills merge fields in this text when the step runs. */
  merge?: boolean;
}) {
  if (spec.kind === "notice") {
    return (
      <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
        {String(value || spec.label)}
      </div>
    );
  }
  if (spec.kind === "toggle") {
    // A toggle with a default of "on" stays on in nodes saved before it existed.
    const checked =
      value === undefined ? (spec.defaultValue ?? false) : Boolean(value);
    return (
      <div className="flex flex-col gap-1 rounded-md border px-3 py-2">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">{spec.label}</span>
          <Switch
            checked={checked}
            onCheckedChange={onChange}
            aria-label={spec.label}
          />
        </div>
        {spec.description ? (
          <p className="text-xs text-muted-foreground">{spec.description}</p>
        ) : null}
      </div>
    );
  }
  if (spec.kind === "multiselect") {
    const tags = Array.isArray(value) ? value.map(String) : [];
    return (
      <Field>
        <FieldLabel>{spec.label}</FieldLabel>
        <TagMultiselect value={tags} onChange={(next) => onChange(next)} />
      </Field>
    );
  }
  if (spec.kind === "keyvalue") {
    const rows = Array.isArray(value)
      ? (value as Array<{ key: string; value: string }>)
      : [];
    return (
      <Field>
        <FieldLabel htmlFor={`builderpanels-${spec.key}-0`}>
          {spec.label}
        </FieldLabel>
        <div className="space-y-2">
          {rows.map((row, index) => (
            <div key={index} className="flex gap-2">
              <Input
                id={`builderpanels-${spec.key}-${index}`}
                value={row.key}
                aria-label={`${spec.label} key ${index + 1}`}
                onChange={(event) => {
                  const next = [...rows];
                  next[index] = { ...row, key: event.target.value };
                  onChange(next);
                }}
              />
              <Input
                value={row.value}
                aria-label={`${spec.label} value ${index + 1}`}
                onChange={(event) => {
                  const next = [...rows];
                  next[index] = { ...row, value: event.target.value };
                  onChange(next);
                }}
              />
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            onClick={() => onChange([...rows, { key: "", value: "" }])}
          >
            + Add row
          </Button>
        </div>
      </Field>
    );
  }
  if (spec.kind === "select") {
    return (
      <Field>
        <FieldLabel htmlFor={`builderpanels-${spec.key}`}>
          {spec.label}
        </FieldLabel>
        <Select
          value={String(value ?? spec.options?.[0] ?? "")}
          onValueChange={(next) => onChange(next ?? "")}
        >
          <SelectTrigger id={`builderpanels-${spec.key}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(spec.options ?? []).map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    );
  }
  if (merge && (spec.kind === "textarea" || spec.kind === "richtext")) {
    return (
      <Field>
        <FieldLabel htmlFor={`builderpanels-${spec.key}`}>
          {spec.label}
        </FieldLabel>
        <MergeTextarea
          id={`builderpanels-${spec.key}`}
          value={String(value ?? "")}
          rows={4}
          aria-label={spec.label}
          placeholder={spec.placeholder}
          onValueChange={(next) => onChange(next)}
        />
      </Field>
    );
  }
  if (merge && spec.kind === "text") {
    return (
      <Field>
        <FieldLabel htmlFor={`builderpanels-${spec.key}`}>
          {spec.label}
        </FieldLabel>
        <MergeInput
          id={`builderpanels-${spec.key}`}
          value={value === undefined || value === null ? "" : String(value)}
          aria-label={spec.label}
          placeholder={spec.placeholder}
          onValueChange={(next) => onChange(next)}
        />
      </Field>
    );
  }
  if (spec.kind === "textarea" || spec.kind === "richtext") {
    return (
      <Field>
        <FieldLabel htmlFor={`builderpanels-${spec.key}`}>
          {spec.label}
        </FieldLabel>
        <textarea
          id={`builderpanels-${spec.key}`}
          value={String(value ?? "")}
          rows={4}
          aria-label={spec.label}
          placeholder={spec.placeholder}
          onChange={(event) => onChange(event.target.value)}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm shadow-sm outline-none focus:ring-2 focus:ring-ring/30"
        />
      </Field>
    );
  }
  return (
    <Field>
      <FieldLabel htmlFor={`builderpanels-${spec.key}`}>
        {spec.label}
      </FieldLabel>
      <Input
        id={`builderpanels-${spec.key}`}
        type={
          spec.kind === "number"
            ? "number"
            : spec.kind === "time"
              ? "time"
              : spec.kind === "date"
                ? "date"
                : "text"
        }
        min={spec.min}
        max={spec.max}
        value={value === undefined || value === null ? "" : String(value)}
        aria-label={spec.label}
        placeholder={spec.placeholder}
        onChange={(event) =>
          onChange(
            spec.kind === "number"
              ? Number(event.target.value)
              : event.target.value,
          )
        }
      />
    </Field>
  );
}

const STANDARD_WORKFLOW_FIELDS = [
  { value: "standard:name", label: "Name", type: "text" },
  { value: "standard:email", label: "Email", type: "text" },
  { value: "standard:phone", label: "Phone", type: "text" },
  { value: "standard:company", label: "Company", type: "text" },
] as const;

/** Picks a real standard or workspace custom field and stores its id and type. */
function WorkflowFieldPicker({
  value,
  onSelect,
}: {
  value: string;
  onSelect: (field: string, fieldType: string) => void;
}) {
  const fields = useQuery(orpc.crm.listCustomFields.queryOptions());
  const custom = (fields.data?.customFields ?? [])
    .filter((field) => field.archivedAt === null)
    .map((field) => ({
      value: field.id,
      label: field.name,
      type: field.type,
    }));
  const options = [...STANDARD_WORKFLOW_FIELDS, ...custom];
  return (
    <Field>
      <FieldLabel>Field</FieldLabel>
      <Select
        value={value}
        onValueChange={(next) => {
          const selected = String(next ?? "");
          const option = options.find((item) => item.value === selected);
          onSelect(selected, option?.type ?? "text");
        }}
      >
        <SelectTrigger>
          <SelectValue placeholder="Choose a field">
            {options.find((item) => item.value === value)?.label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {fields.isError ? (
        <p className="text-xs text-destructive">
          Couldn&apos;t load custom fields.
        </p>
      ) : null}
    </Field>
  );
}

/** Picks a real appointment type; the id is stored, not a static label. */
function AppointmentTypePicker({
  value,
  onSelect,
}: {
  value: string;
  onSelect: (type: string) => void;
}) {
  const types = useQuery(orpc.appointments.listTypes.queryOptions());
  const active = (types.data?.types ?? []).filter(
    (type) => type.archivedAt === null,
  );
  return (
    <Field>
      <FieldLabel htmlFor="builderpanels-appointmenttype">
        Appointment type
      </FieldLabel>
      <Select
        value={value}
        onValueChange={(next) => onSelect(String(next ?? ""))}
      >
        <SelectTrigger id="builderpanels-appointmenttype">
          <SelectValue placeholder="Any type">
            {active.find((item) => item.id === value)?.title ??
              (value === "any" ? "Any type" : undefined)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="any">Any type</SelectItem>
          {active.map((type) => (
            <SelectItem key={type.id} value={type.id}>
              {type.title} ({type.durationMinutes} min)
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {types.isError ? (
        <p className="text-xs text-destructive">
          Couldn&apos;t load appointment types.
        </p>
      ) : null}
    </Field>
  );
}

function SchemaDrivenFields({
  kind,
  config,
  onConfigChange,
}: {
  kind: string;
  config: Record<string, unknown>;
  onConfigChange: (patch: Record<string, unknown>) => void;
}) {
  const specs = workflowFieldSpecsForKind(kind);
  return (
    <>
      {specs
        .filter(
          (spec) => !(kind === "updateCustomValue" && spec.key === "fieldType"),
        )
        .map((spec) =>
          kind === "updateCustomValue" && spec.key === "field" ? (
            <WorkflowFieldPicker
              key={spec.key}
              value={String(config[spec.key] ?? "")}
              onSelect={(field, fieldType) =>
                onConfigChange({ field, fieldType })
              }
            />
          ) : (kind === "bookingLink" || kind === "bookAppointment") &&
            spec.key === "type" ? (
            <AppointmentTypePicker
              key={spec.key}
              value={String(config[spec.key] ?? "any")}
              onSelect={(type) => onConfigChange({ type })}
            />
          ) : (
            <SpecField
              key={spec.key}
              spec={spec}
              value={config[spec.key]}
              merge={isWorkflowMergeField(kind, spec.key)}
              onChange={(value) => onConfigChange({ [spec.key]: value })}
            />
          ),
        )}
    </>
  );
}

export function NodeConfigPanel({
  node,
  webhookUrl,
  onConfigChange,
  onNameChange,
  onColorChange,
  onTimeoutChange,
  onSave,
  onClose,
}: ConfigPanelProps) {
  const tA11y = useTranslations("a11y");
  const colorProps = { color: node.color, onColorChange };
  const timeoutProps =
    node.type === "action"
      ? { timeoutMs: node.timeoutMs, onTimeoutChange }
      : {};
  const config = node.config;
  const set = (key: string, value: unknown) => onConfigChange({ [key]: value });

  const stepTest = useMutation({
    mutationFn: (input: Record<string, unknown>) =>
      client.workflows.testStep({ node, input }),
  });
  const [testInput, setTestInput] = useState("{}");
  const [testInputError, setTestInputError] = useState<string | null>(null);
  const runStepTest = () => {
    try {
      const parsed: unknown = JSON.parse(testInput);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Test input must be a JSON object.");
      }
      setTestInputError(null);
      stepTest.mutate(parsed as Record<string, unknown>);
    } catch (error) {
      setTestInputError(
        error instanceof Error ? error.message : "Invalid JSON input.",
      );
    }
  };

  if (node.kind === "contactTag") {
    return (
      <ConfigShell
        {...colorProps}
        {...timeoutProps}
        title="Contact tag"
        description="Runs when the specified tag is applied or cleared."
        onSave={onSave}
        onClose={onClose}
      >
        <Field>
          <UpperLabel>Choose a workflow trigger</UpperLabel>
          <Select
            value={String(config["trigger"] ?? "Contact tag")}
            onValueChange={(value) => set("trigger", value)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Contact tag">Contact tag</SelectItem>
              <SelectItem value="Contact created">Contact created</SelectItem>
              <SelectItem value="Contact changed">Contact changed</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <UpperLabel>Workflow trigger name</UpperLabel>
          <Input
            value={node.name}
            onChange={(event) => onNameChange(event.target.value)}
          />
        </Field>
        <Field>
          <UpperLabel>Filters</UpperLabel>
          <Select
            value={String(config["filter"] ?? "")}
            onValueChange={(value) => set("filter", value)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Tag added">Tag added</SelectItem>
              <SelectItem value="Tag removed">Tag removed</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        {config["filter"] ? (
          <Field>
            <UpperLabel>Tag added</UpperLabel>
            <TagMultiselect
              value={stringList(config["tags"])}
              onChange={(tags) => set("tags", tags)}
            />
          </Field>
        ) : null}
        <button
          type="button"
          className="text-sm text-primary hover:underline"
          onClick={() => set("filter", "Tag added")}
        >
          + Add filters
        </button>
      </ConfigShell>
    );
  }

  if (node.kind === "wait") {
    return (
      <ConfigShell
        {...colorProps}
        {...timeoutProps}
        title="Wait"
        description="Holds a contact for a specific time, until a condition exists, or until the contact replies."
        onSave={onSave}
        onClose={onClose}
      >
        <Field>
          <FieldLabel htmlFor="builderpanels-actionname">
            Action name
          </FieldLabel>
          <Input
            id="builderpanels-actionname"
            value={node.name}
            onChange={(event) => onNameChange(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel>Selected wait type</FieldLabel>
          <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
            <span>For a set period of time</span>
            <span className="text-xs text-primary">Change type</span>
          </div>
        </Field>
        <Field>
          <FieldLabel htmlFor="builderpanels-timeperiod">
            Time period
          </FieldLabel>
          <Input
            id="builderpanels-timeperiod"
            type="number"
            min={1}
            value={String(config["timePeriod"] ?? 1)}
            onChange={(event) => set("timePeriod", Number(event.target.value))}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="builderpanels-unit">Unit</FieldLabel>
          <Select
            value={String(config["unit"] ?? "days")}
            onValueChange={(value) => set("unit", value)}
          >
            <SelectTrigger id="builderpanels-unit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["seconds", "minutes", "hours", "days"].map((unit) => (
                <SelectItem key={unit} value={unit}>
                  {unit}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="flex items-center justify-between rounded-md border px-3 py-2">
          <span className="text-sm">Advance window</span>
          <Switch
            checked={Boolean(config["advanceWindow"])}
            onCheckedChange={(checked) => set("advanceWindow", checked)}
            aria-label={tA11y("advanceWindow")}
          />
        </div>
      </ConfigShell>
    );
  }

  if (node.kind === "ifElse") {
    return (
      <ConfigShell
        {...colorProps}
        {...timeoutProps}
        title="If/else"
        description="Splits the workflow based on the conditions you set."
        onSave={onSave}
        onClose={onClose}
      >
        <ConditionBuilder config={config} onChange={onConfigChange} />
      </ConfigShell>
    );
  }

  if (node.kind === "contactAddTag" || node.kind === "contactRemoveTag") {
    return (
      <ConfigShell
        {...colorProps}
        {...timeoutProps}
        title={
          node.kind === "contactAddTag"
            ? "Add contact tag"
            : "Remove contact tag"
        }
        description="Updates the tags on the enrolled contact."
        onSave={onSave}
        onClose={onClose}
      >
        <Field>
          <UpperLabel>Action name</UpperLabel>
          <Input
            value={node.name}
            onChange={(event) => onNameChange(event.target.value)}
          />
        </Field>
        <Field>
          <UpperLabel>Tags</UpperLabel>
          <TagMultiselect
            value={stringList(config["tags"])}
            onChange={(tags) => set("tags", tags)}
          />
        </Field>
      </ConfigShell>
    );
  }

  if (node.kind === "inboundWebhook") {
    return (
      <ConfigShell
        {...colorProps}
        {...timeoutProps}
        title="Inbound webhook"
        description="Runs when a signed webhook calls this workflow's URL."
        onSave={onSave}
        onClose={onClose}
      >
        <Field>
          <UpperLabel>Webhook URL</UpperLabel>
          <Input
            value={webhookUrl ?? ""}
            readOnly
            aria-label={tA11y("webhookUrl")}
            className="font-mono text-xs"
          />
        </Field>
        <p className="text-xs text-muted-foreground">
          Send a JSON POST to this URL. The signature is a capability: keep it
          private.
        </p>
      </ConfigShell>
    );
  }

  if (node.kind === "webhook" || node.kind === "customWebhook") {
    return (
      <ConfigShell
        {...colorProps}
        {...timeoutProps}
        title={node.name}
        description="Sends this configured REST request without running the workflow."
        onSave={onSave}
        onClose={onClose}
      >
        <Field>
          <FieldLabel htmlFor="builderpanels-stepname">Step name</FieldLabel>
          <Input
            id="builderpanels-stepname"
            value={node.name}
            onChange={(event) => onNameChange(event.target.value)}
          />
        </Field>
        <SchemaDrivenFields
          kind={node.kind}
          config={config}
          onConfigChange={onConfigChange}
        />
        <Field>
          <FieldLabel htmlFor="builderpanels-steptestinput">
            Test input JSON
          </FieldLabel>
          <textarea
            id="builderpanels-steptestinput"
            value={testInput}
            onChange={(event) => setTestInput(event.target.value)}
            className="min-h-24 w-full rounded-md border bg-background px-3 py-2 font-mono text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <p className="text-xs text-muted-foreground">
            Used only when the configured request body is empty.
          </p>
        </Field>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={stepTest.isPending}
          onClick={runStepTest}
        >
          {stepTest.isPending ? "Testing…" : "Test this step"}
        </Button>
        {stepTest.data ? (
          <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-xs">
            <p className="font-medium">Response {stepTest.data.status}</p>
            <pre className="max-h-32 overflow-auto rounded bg-background p-2 whitespace-pre-wrap">
              {JSON.stringify(stepTest.data.headers, null, 2)}
            </pre>
            <pre className="max-h-48 overflow-auto rounded bg-background p-2 whitespace-pre-wrap">
              {stepTest.data.body || "(empty response body)"}
            </pre>
          </div>
        ) : null}
        {stepTest.isError ? (
          <p className="text-xs text-destructive" role="alert">
            {stepTest.error instanceof Error
              ? stepTest.error.message
              : "The step test failed."}
          </p>
        ) : null}
        {testInputError ? (
          <p className="text-xs text-destructive" role="alert">
            {testInputError}
          </p>
        ) : null}
      </ConfigShell>
    );
  }

  return (
    <ConfigShell
      {...colorProps}
      {...timeoutProps}
      title={node.name}
      description={node.kind}
      onSave={onSave}
      onClose={onClose}
    >
      <Field>
        <FieldLabel htmlFor="builderpanels-stepname">Step name</FieldLabel>
        <Input
          id="builderpanels-stepname"
          value={node.name}
          onChange={(event) => onNameChange(event.target.value)}
        />
      </Field>
      <SchemaDrivenFields
        kind={node.kind}
        config={config}
        onConfigChange={onConfigChange}
      />
      {!workflowFieldSpecsForKind(node.kind).some(
        (spec) => spec.kind === "notice",
      ) ? (
        <p className="text-xs text-muted-foreground">
          {node.type === "trigger"
            ? "This trigger starts the workflow when its conditions are met."
            : "This step runs as part of the workflow when it is published."}
        </p>
      ) : null}
    </ConfigShell>
  );
}
