"use client";

import { useTranslations } from "next-intl";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";
import {
  BarChart3Icon,
  CopyIcon,
  HandIcon,
  Maximize2Icon,
  MinusIcon,
  MoreHorizontalIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  WORKFLOW_ACTIONS_CATALOG,
  WORKFLOW_TRIGGERS,
  type WorkflowEdge,
  type WorkflowNode,
} from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import type { StepInfo } from "@/features/workflows/lib/step-info";
import { StepInfoLine } from "./step-info-line";
import {
  StickyNoteCard,
  StickyPalette,
  type StickyNoteData,
} from "./sticky-notes";

export type StandardBuilderProps = {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  onOpenNode: (id: string) => void;
  onDeleteNode: (id: string) => void;
  onDuplicateNode: (id: string) => void;
  onInsertAfter: (id: string) => void;
  onAddFirst: () => void;
  stickyNotes?: StickyNoteData[];
  runStatusByStep?: Record<string, "ran" | "skipped" | "failed" | "waiting">;
  stepInfoByNode?: Record<string, StepInfo>;
  activeStepId?: string | null;
  stickyVisible?: boolean;
  onToggleSticky?: () => void;
  onAddSticky?: (color: string) => void;
  onUpdateSticky?: (id: string, patch: Record<string, unknown>) => void;
  onDeleteSticky?: (id: string) => void;
};

function labelFor(kind: string): string {
  return (
    WORKFLOW_TRIGGERS.find((item) => item.kind === kind)?.label ??
    WORKFLOW_ACTIONS_CATALOG.find((item) => item.kind === kind)?.label ??
    kind
  );
}

function summaryFor(node: WorkflowNode): string {
  const config = node.config;
  if (node.kind === "contactTag") {
    const tags = Array.isArray(config["tags"])
      ? (config["tags"] as string[])
      : [];
    return `Tag ${String(config["filter"] ?? "added").toLowerCase()}${tags.length ? ` includes "${tags.join(", ")}"` : ""}`;
  }
  if (node.kind === "ifElse") {
    const branches = Array.isArray(config["branches"])
      ? config["branches"]
      : [];
    return branches.length
      ? `${branches.length} branch${branches.length === 1 ? "" : "es"}`
      : "No conditions set";
  }
  if (node.kind === "wait") {
    return `${String(config["timePeriod"] ?? 1)} ${String(config["unit"] ?? "days")}`;
  }
  return labelFor(node.kind);
}

/** Orders nodes as a top-to-bottom flow following the graph's edges. */
function orderNodes(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
): WorkflowNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const incoming = new Set(edges.map((edge) => edge.target));
  const result: WorkflowNode[] = [];
  const seen = new Set<string>();
  const visit = (node: WorkflowNode) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    result.push(node);
    for (const edge of edges.filter((item) => item.source === node.id)) {
      const target = byId.get(edge.target);
      if (target) visit(target);
    }
  };
  for (const node of nodes.filter((item) => !incoming.has(item.id)))
    visit(node);
  for (const node of nodes) visit(node);
  return result;
}

export function StandardBuilder({
  nodes,
  edges,
  onOpenNode,
  onDeleteNode,
  onDuplicateNode,
  onInsertAfter,
  onAddFirst,
  stickyNotes = [],
  stickyVisible = false,
  onToggleSticky,
  onAddSticky,
  onUpdateSticky,
  onDeleteSticky,
  runStatusByStep = {},
  stepInfoByNode = {},
  activeStepId = null,
}: StandardBuilderProps) {
  const tA11y = useTranslations("a11y");
  const t = useTranslations("workflows");
  const [zoom, setZoom] = useState(95);
  const [panMode, setPanMode] = useState(false);
  const ordered = useMemo(() => orderNodes(nodes, edges), [nodes, edges]);
  const hasTrigger = nodes.some((node) => node.type === "trigger");

  const changeZoom = (delta: number) => {
    setZoom((current) => Math.max(40, Math.min(160, current + delta)));
  };

  return (
    <div
      className="relative h-full w-full overflow-auto bg-muted/20"
      style={{
        backgroundImage:
          "radial-gradient(circle, var(--border) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
      }}
    >
      {stickyVisible && onAddSticky && onToggleSticky ? (
        <StickyPalette onAdd={onAddSticky} onToggle={onToggleSticky} />
      ) : null}
      {stickyVisible
        ? stickyNotes.map((note) => (
            <StickyNoteCard
              key={note.id}
              note={note}
              onUpdate={(id, patch) => onUpdateSticky?.(id, patch)}
              onDelete={(id) => onDeleteSticky?.(id)}
            />
          ))
        : null}
      <div className="pointer-events-none sticky top-3 left-3 z-20 float-left mt-3 ml-3 flex flex-col items-center gap-0.5 rounded-lg border bg-background p-1 shadow-sm">
        <button
          type="button"
          aria-label={tA11y("panMode")}
          title="Pan mode"
          onClick={() => setPanMode((value) => !value)}
          className={cn(
            "pointer-events-auto flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted",
            panMode && "bg-primary/10 text-primary",
          )}
        >
          <HandIcon className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label={tA11y("zoomIn")}
          title="Zoom in"
          onClick={() => changeZoom(10)}
          className="pointer-events-auto flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <PlusIcon className="size-3.5" />
        </button>
        <span className="pointer-events-auto py-0.5 text-[10px] text-muted-foreground tabular-nums">
          {zoom}%
        </span>
        <button
          type="button"
          aria-label={tA11y("zoomOut")}
          title="Zoom out"
          onClick={() => changeZoom(-10)}
          className="pointer-events-auto flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <MinusIcon className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label={tA11y("fitView")}
          title="Fit view"
          onClick={() => setZoom(95)}
          className="pointer-events-auto flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Maximize2Icon className="size-3.5" />
        </button>
      </div>

      <div
        className="mx-auto flex w-full max-w-2xl flex-col items-center gap-0 px-16 py-10"
        style={{ zoom: `${zoom}%` }}
      >
        {ordered.length === 0 ? (
          <button
            type="button"
            onClick={onAddFirst}
            className="flex w-72 flex-col items-center gap-2 rounded-xl border-2 border-dashed py-10 text-sm text-muted-foreground hover:border-primary hover:text-primary"
          >
            <PlusIcon className="size-5" /> Add first step
          </button>
        ) : null}

        {ordered.map((node, index) => {
          const isTrigger = node.type === "trigger";
          const status = runStatusByStep[node.id];
          const isActive = node.id === activeStepId && status === "waiting";
          return (
            <div key={node.id} className="flex w-full flex-col items-center">
              <div
                className={cn(
                  "group relative w-full max-w-lg rounded-xl border bg-background p-4 shadow-sm transition-colors hover:border-primary/50",
                  isActive && "border-primary ring-2 ring-primary/20",
                  status === "failed" &&
                    "border-destructive ring-2 ring-destructive/20",
                )}
              >
                <button
                  type="button"
                  onClick={() => onOpenNode(node.id)}
                  className="flex w-full items-start gap-3 text-left"
                >
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg",
                      isTrigger
                        ? "bg-sky-500/10 text-sky-600"
                        : "bg-violet-500/10 text-violet-600",
                    )}
                  >
                    <PlusIcon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      {node.name}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {summaryFor(node)}
                    </span>
                    <StepInfoLine
                      info={stepInfoByNode[node.id]}
                      className="mt-1 text-xs"
                    />
                    {status ? (
                      <span
                        role={status === "failed" ? "alert" : "status"}
                        className={cn(
                          "mt-1.5 inline-block animate-enter rounded-full px-2 py-0.5 text-[10px] font-medium motion-reduce:animate-none",
                          status === "waiting" && "bg-primary/10 text-primary",
                          status === "failed" &&
                            "bg-destructive/10 text-destructive",
                          (status === "ran" || status === "skipped") &&
                            "bg-muted text-muted-foreground",
                        )}
                      >
                        {t(`runStatus.${status}`)}
                      </span>
                    ) : null}
                  </span>
                </button>
                <div className="mt-3 flex items-center gap-2 border-t pt-2">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label={`Duplicate ${node.name}`}
                        />
                      }
                      onClick={() => onDuplicateNode(node.id)}
                    >
                      <CopyIcon className="size-3.5" />
                    </TooltipTrigger>
                    <TooltipContent>Duplicate</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label={`Delete ${node.name}`}
                        />
                      }
                      onClick={() => onDeleteNode(node.id)}
                    >
                      <Trash2Icon className="size-3.5" />
                    </TooltipTrigger>
                    <TooltipContent>{t("common.delete")}</TooltipContent>
                  </Tooltip>
                  <span className="ml-auto flex items-center gap-1 text-xs text-primary">
                    <BarChart3Icon className="size-3.5" /> Stats
                  </span>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <button
                          type="button"
                          aria-label={`More options for ${node.name}`}
                          className="absolute -top-3 left-1/2 flex h-5 w-9 -translate-x-1/2 items-center justify-center rounded-full border bg-background text-muted-foreground opacity-0 shadow-sm transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:border-primary hover:text-primary"
                        />
                      }
                    >
                      <MoreHorizontalIcon className="size-3.5" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="center"
                      side="bottom"
                      sideOffset={8}
                    >
                      <DropdownMenuItem onClick={() => onOpenNode(node.id)}>
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onInsertAfter(node.id)}>
                        Insert after
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => onDuplicateNode(node.id)}
                      >
                        Duplicate
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => onDeleteNode(node.id)}
                        className="text-destructive"
                      >
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              {isTrigger ? (
                <button
                  type="button"
                  onClick={onAddFirst}
                  className="mt-2 flex w-full max-w-lg items-center justify-center gap-2 rounded-xl border-2 border-dashed py-5 text-xs text-muted-foreground hover:border-primary hover:text-primary"
                >
                  <PlusIcon className="size-4" /> Add new trigger
                </button>
              ) : null}

              {index < ordered.length - 1 ? (
                <div className="relative flex h-12 w-full items-center justify-center">
                  <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border" />
                  <button
                    type="button"
                    aria-label={`Insert a step after ${node.name}`}
                    onClick={() => onInsertAfter(node.id)}
                    className="relative z-10 flex size-6 items-center justify-center rounded-full border bg-background text-muted-foreground hover:border-primary hover:text-primary"
                  >
                    <PlusIcon className="size-3" />
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}

        {!hasTrigger ? null : (
          <button
            type="button"
            onClick={onAddFirst}
            className="mt-4 flex w-full max-w-lg items-center justify-center gap-2 rounded-xl border-2 border-dashed py-5 text-xs text-muted-foreground hover:border-primary hover:text-primary"
          >
            <PlusIcon className="size-4" /> Add new action
          </button>
        )}
      </div>
    </div>
  );
}
