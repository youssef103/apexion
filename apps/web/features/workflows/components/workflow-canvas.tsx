"use client";

import { useTranslations } from "next-intl";
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  EdgeLabelRenderer,
  EdgeText,
  Handle,
  MarkerType,
  MiniMap,
  NodeResizer,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type OnEdgesChange,
  type OnNodeDrag,
  type OnNodesChange,
} from "@xyflow/react";
import {
  AlertTriangleIcon,
  CheckIcon,
  CalendarIcon,
  ClockIcon,
  FrameIcon,
  GitBranchIcon,
  Loader2Icon,
  Maximize2Icon,
  MinusIcon,
  MailIcon,
  MoreHorizontalIcon,
  MousePointer2Icon,
  PhoneIcon,
  PlusIcon,
  RotateCcwIcon,
  SendIcon,
  SparklesIcon,
  TagIcon,
  TargetIcon,
  Trash2Icon,
  UserIcon,
  WorkflowIcon,
  ZapIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/components";
import {
  catalogItemForKind,
  type WorkflowNodeKind,
  type WorkflowEdge,
  type WorkflowArrowStyle,
  type WorkflowGroup,
  type WorkflowNode,
  type WorkflowNodeShape,
} from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { CanvasDock } from "./canvas-dock";
import { StickyNoteCard, StickyPalette } from "./sticky-notes";
import { workflowStepBadge } from "@/features/workflows/lib/workflow-run-status";
import type { StepInfo } from "@/features/workflows/lib/step-info";
import { StepInfoLine } from "./step-info-line";
import type { NodeMenuAction } from "@/features/workflows/lib/builder-types";

type CanvasNodeData = {
  workflowNode: WorkflowNode;
  onOpen: (id: string) => void;
  onFocus?: (id: string) => void;
  onInsert: (id: string) => void;
  onDelete: (id: string) => void;
  onMenuAction: (action: NodeMenuAction, id: string) => void;
  isSelected?: boolean;
  collaborators?: { name: string; memberId: string }[];
  runStatus?: StepRunStatus;
  runError?: string;
  /** Last-week run counts and publish checks for this step. */
  stepInfo?: StepInfo;
  isActiveStep?: boolean;
  isRunning?: boolean;
  isRetrying?: boolean;
  isRetryableFailure?: boolean;
  onRetry?: (id: string) => Promise<void>;
};

export type StepRunStatus = "ran" | "skipped" | "failed" | "waiting";

const NODE_MENU_ITEMS: {
  action: NodeMenuAction;
  label: string;
  shortcut?: string;
}[] = [
  { action: "open", label: "Open" },
  { action: "notes", label: "Notes" },
  { action: "selectBranch", label: "Select branch nodes", shortcut: "B" },
  {
    action: "selectFromHere",
    label: "Select all nodes from here",
    shortcut: "⇧→",
  },
  { action: "copy", label: "Copy action", shortcut: "⌘C" },
  {
    action: "copyFromHere",
    label: "Copy all actions from here",
    shortcut: "⌘⇧C",
  },
  { action: "delete", label: "Delete action", shortcut: "⌫" },
  {
    action: "deleteFromHere",
    label: "Delete all actions from here",
    shortcut: "⌘⌫",
  },
  { action: "formatFromHere", label: "Format all actions from here" },
];

type EdgeActionData = {
  onDelete: (id: string) => void;
  path?: WorkflowArrowStyle;
  /** How the run went along this edge: its source failed, or it was executed. */
  tone?: "success" | "error";
};

/** Semantic colors for run state; the design tokens have no success color. */
const SUCCESS_COLOR = "oklch(0.696 0.17 162.48)";
const ERROR_COLOR = "var(--destructive)";

const WORKFLOW_NODE_SHAPE_OPTIONS: readonly WorkflowNodeShape[] = [
  "rounded",
  "pill",
  "circle",
  "diamond",
];

const WORKFLOW_ARROW_STYLE_OPTIONS: readonly WorkflowArrowStyle[] = [
  "auto",
  "curved",
  "straight",
  "step",
];

const GROUP_COLORS = [
  "oklch(0.769 0.188 70.08)",
  "oklch(0.685 0.169 237.323)",
  "oklch(0.696 0.17 162.48)",
  "oklch(0.577 0.245 27.325)",
  "oklch(0.627 0.265 303.9)",
] as const;

export type GroupNodeData = {
  group: WorkflowGroup;
  onUpdate: (id: string, patch: Partial<WorkflowGroup>) => void;
  onDelete: (id: string) => void;
};

function nodeIcon(kind: string) {
  if (kind === "ifElse" || kind === "router")
    return <GitBranchIcon className="size-4" />;
  if (kind === "wait") return <ClockIcon className="size-4" />;
  if (kind.includes("Tag")) return <TagIcon className="size-4" />;
  if (kind === "aiMessage") return <SparklesIcon className="size-4" />;
  switch (catalogItemForKind(kind as WorkflowNodeKind)?.category) {
    case "Contact":
      return <UserIcon className="size-4" />;
    case "Appointments":
      return <CalendarIcon className="size-4" />;
    case "Voice AI":
      return <PhoneIcon className="size-4" />;
    case "Opportunities":
    case "Opportunity":
      return <TargetIcon className="size-4" />;
    case "Communication":
      return <MailIcon className="size-4" />;
    case "Send data":
      return <SendIcon className="size-4" />;
    case "AI":
      return <SparklesIcon className="size-4" />;
    default:
      return <ZapIcon className="size-4" />;
  }
}

function GroupNode({
  id,
  data,
  selected,
}: NodeProps<Node<GroupNodeData, "group">>) {
  const t = useTranslations("workflows.canvas");
  const { group } = data;
  const color = group.color || GROUP_COLORS[0];
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(group.label);

  const startEditing = () => {
    setDraft(group.label);
    setEditing(true);
  };
  const finishEditing = (save: boolean) => {
    setEditing(false);
    if (save && draft !== group.label) {
      data.onUpdate(group.id, { label: draft.trim().slice(0, 80) });
    }
  };

  const nextColor = () => {
    const index = GROUP_COLORS.indexOf(color as (typeof GROUP_COLORS)[number]);
    const next = GROUP_COLORS[(index + 1) % GROUP_COLORS.length] ?? color;
    data.onUpdate(group.id, { color: next });
  };

  return (
    <div
      className="group relative h-full w-full rounded-xl"
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 14%, var(--background))`,
      }}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={120}
        minHeight={80}
        onResizeEnd={(_event, params) =>
          data.onUpdate(id.replace(/^group:/, ""), {
            position: { x: params.x, y: params.y },
            size: { width: params.width, height: params.height },
          })
        }
      />
      <div className="nodrag flex items-center gap-2 p-2">
        {editing ? (
          <input
            autoFocus
            aria-label={t("groupLabel")}
            value={draft}
            placeholder={t("groupLabelPlaceholder")}
            onChange={(event) => setDraft(event.target.value.slice(0, 80))}
            onBlur={() => finishEditing(true)}
            onKeyDown={(event) => {
              if (event.key === "Enter") finishEditing(true);
              if (event.key === "Escape") finishEditing(false);
            }}
            className="min-w-0 flex-1 rounded-md bg-background px-2 py-1 text-xs font-semibold ring-offset-background outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        ) : (
          <span
            onDoubleClick={startEditing}
            title={t("groupEditHint")}
            className={cn(
              "min-w-0 flex-1 truncate px-2 py-1 text-xs font-semibold",
              !group.label && "text-muted-foreground",
            )}
          >
            {group.label || t("groupLabelPlaceholder")}
          </span>
        )}
        {editing ? (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => finishEditing(true)}
            className="rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/15"
          >
            {t("groupDone")}
          </button>
        ) : null}
        <div className="flex items-center gap-2 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {editing ? null : (
            <button
              type="button"
              onClick={startEditing}
              aria-label={t("groupRename")}
              className="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {t("groupRename")}
            </button>
          )}
          <button
            type="button"
            onClick={nextColor}
            aria-label={t("groupColor")}
            className="size-4 rounded-full border"
            style={{ backgroundColor: color }}
          />
          <button
            type="button"
            onClick={() => data.onDelete(group.id)}
            aria-label={t("groupDelete")}
            className="flex size-5 items-center justify-center rounded-md text-muted-foreground hover:text-destructive"
          >
            <Trash2Icon className="size-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

function StepNode({ data, selected }: NodeProps<Node<CanvasNodeData, "step">>) {
  const t = useTranslations("workflows");
  const isTrigger = data.workflowNode.type === "trigger";
  const collaborators = data.collaborators ?? [];
  const active = Boolean(data.isSelected || selected);
  const status = data.runStatus;
  const isActiveStep = Boolean(data.isActiveStep);
  const stepBadge = workflowStepBadge(
    status,
    isActiveStep,
    Boolean(data.isRetrying),
  );
  const isFailed = stepBadge === "failed";
  const [retryError, setRetryError] = useState(false);
  const statusLabel =
    data.isRetrying || (isActiveStep && status === "failed")
      ? t("stepBadge.running")
      : status
        ? t(`runStatus.${status}`)
        : null;
  const isDone = status === "ran" || status === "skipped";
  const deletionDisabled = Boolean(data.isRunning && data.isActiveStep);
  const shape = data.workflowNode.shape ?? "rounded";
  return (
    <div className="relative flex flex-col items-center">
      <Handle
        type="target"
        position={Position.Left}
        className="!size-2 !border-muted-foreground/50 !bg-background"
      />
      <button
        type="button"
        onClick={() =>
          isFailed && data.onFocus
            ? data.onFocus(data.workflowNode.id)
            : data.onOpen(data.workflowNode.id)
        }
        aria-label={`${data.workflowNode.name}${statusLabel ? `, ${statusLabel}` : ""}`}
        title={isFailed ? (data.runError ?? undefined) : undefined}
        style={
          data.workflowNode.color
            ? {
                backgroundColor: `color-mix(in srgb, ${data.workflowNode.color} 14%, var(--background))`,
              }
            : undefined
        }
        className={cn(
          "flex items-center justify-center border bg-background transition-colors hover:border-primary",
          shape === "rounded" && "min-w-28 rounded-lg px-3 py-2",
          shape === "pill" && "min-w-28 rounded-full px-5 py-2",
          shape === "circle" && "size-16 rounded-full p-0",
          shape === "diamond" && "size-20 rotate-45 rounded-md p-0",
          !isDone && "shadow-sm",
          active && "border-primary ring-2 ring-primary/20",
          collaborators.length > 0 &&
            "border-amber-500 ring-2 ring-amber-500/25",
          isActiveStep &&
            "border-primary ring-2 ring-primary/30 motion-safe:animate-pulse",
          isFailed && "border-destructive ring-2 ring-destructive/25",
        )}
      >
        <span
          className={cn(
            "flex items-center gap-2",
            shape === "diamond" && "-rotate-45",
          )}
        >
          <span
            style={
              data.workflowNode.color
                ? { color: data.workflowNode.color }
                : undefined
            }
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-md",
              data.workflowNode.color
                ? "bg-current/10"
                : isTrigger
                  ? "bg-sky-500/10 text-sky-600"
                  : "bg-violet-500/10 text-violet-600",
            )}
          >
            {nodeIcon(data.workflowNode.kind)}
          </span>
          <span className="flex min-w-0 flex-col items-start gap-0.5">
            <span
              className={cn(
                "max-w-36 truncate text-xs font-medium",
                shape === "circle" && "sr-only",
              )}
            >
              {data.workflowNode.name}
            </span>
            {shape === "rounded" || shape === "pill" ? (
              <StepInfoLine info={data.stepInfo} />
            ) : null}
          </span>
          {statusLabel && !isDone ? (
            <span
              role={isFailed ? "alert" : "status"}
              className={cn(
                "animate-enter rounded-full px-1.5 py-0.5 text-[10px] font-medium motion-reduce:animate-none",
                status === "waiting" && "bg-primary/10 text-primary",
                stepBadge === "running" && "bg-primary/10 text-primary",
                isFailed && "bg-destructive/10 text-destructive",
              )}
            >
              {statusLabel}
            </span>
          ) : null}
        </span>
      </button>
      {shape === "circle" ? (
        <span className="mt-1 max-w-28 truncate text-xs font-medium">
          {data.workflowNode.name}
        </span>
      ) : null}
      {stepBadge ? (
        <>
          <span className="absolute -top-2 -right-2 flex items-center gap-1">
            {isFailed && data.isRetryableFailure && data.onRetry ? (
              <button
                type="button"
                aria-label={t("runFailure.retry")}
                title={t("runFailure.retry")}
                disabled={data.isRunning || data.isRetrying}
                onClick={(event) => {
                  event.stopPropagation();
                  if (data.isRunning || data.isRetrying) return;
                  setRetryError(false);
                  data.onFocus?.(data.workflowNode.id);
                  void data
                    .onRetry?.(data.workflowNode.id)
                    .catch(() => setRetryError(true));
                }}
                className="nodrag nopan flex size-5 items-center justify-center rounded-full border border-destructive/50 bg-background text-destructive shadow-sm transition-colors hover:border-destructive disabled:cursor-not-allowed disabled:opacity-60"
              >
                {data.isRetrying ? (
                  <Loader2Icon className="size-3 motion-safe:animate-spin" />
                ) : (
                  <RotateCcwIcon className="size-3" />
                )}
              </button>
            ) : null}
            <span
              role="img"
              aria-label={t(`stepBadge.${stepBadge}`)}
              className={cn(
                "flex size-5 items-center justify-center rounded-full border bg-background shadow-sm",
                stepBadge === "done" && "border-emerald-500 text-emerald-600",
                stepBadge === "failed" && "border-destructive text-destructive",
                stepBadge === "running" && "border-primary text-primary",
              )}
            >
              {stepBadge === "done" ? <CheckIcon className="size-3" /> : null}
              {stepBadge === "failed" ? (
                <AlertTriangleIcon className="size-3" />
              ) : null}
              {stepBadge === "running" ? (
                <Loader2Icon className="size-3 motion-safe:animate-spin" />
              ) : null}
            </span>
            {retryError ? (
              <span
                role="status"
                className="absolute top-full right-0 z-10 mt-1 rounded-md border bg-background px-2 py-1 text-[10px] whitespace-nowrap text-destructive shadow-sm"
              >
                {t("runFailure.retryFailed")}
              </span>
            ) : null}
          </span>
        </>
      ) : null}
      {collaborators.length > 0 ? (
        <span className="absolute -top-8 left-0 rounded-full bg-warning px-1.5 py-0.5 text-[10px] font-medium text-black">
          {collaborators[0]!.name}
        </span>
      ) : null}
      {active ? (
        <div className="nodrag nopan absolute -top-3 left-1/2 flex -translate-x-1/2 items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label={`More options for ${data.workflowNode.name}`}
                  className="flex h-5 w-9 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm hover:border-primary hover:text-primary"
                />
              }
            >
              <MoreHorizontalIcon className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="center"
              side="bottom"
              sideOffset={8}
              className="min-w-56"
            >
              {NODE_MENU_ITEMS.map((item) => (
                <DropdownMenuItem
                  key={item.action}
                  disabled={
                    deletionDisabled &&
                    (item.action === "delete" ||
                      item.action === "deleteFromHere")
                  }
                  onClick={() =>
                    data.onMenuAction(item.action, data.workflowNode.id)
                  }
                >
                  <span className="flex-1">{item.label}</span>
                  {item.shortcut ? (
                    <span className="ml-3 text-[10px] text-muted-foreground">
                      {item.shortcut}
                    </span>
                  ) : null}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              {WORKFLOW_NODE_SHAPE_OPTIONS.map((option) => (
                <DropdownMenuItem
                  key={option}
                  onClick={() =>
                    data.onMenuAction(`shape:${option}`, data.workflowNode.id)
                  }
                >
                  <span className="flex-1">{t(`shapes.${option}`)}</span>
                  {shape === option ? (
                    <CheckIcon
                      className="size-3.5 text-primary"
                      aria-hidden="true"
                    />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            aria-label={`Delete ${data.workflowNode.name}`}
            disabled={deletionDisabled}
            onClick={(event) => {
              event.stopPropagation();
              data.onDelete(data.workflowNode.id);
            }}
            className="flex h-5 w-5 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-colors hover:border-destructive hover:text-destructive disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:text-muted-foreground"
          >
            <Trash2Icon className="size-3" />
          </button>
        </div>
      ) : null}
      <Handle
        type="source"
        position={Position.Right}
        id="branch"
        className="!size-2 !border-muted-foreground/50 !bg-background"
        style={{ top: "30%" }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="none"
        className="!size-2 !border-muted-foreground/50 !bg-background"
        style={{ top: "70%" }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="out"
        className="!size-2 !border-primary/60 !bg-primary"
      />
    </div>
  );
}

function ActionEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  sourceHandleId,
  markerEnd,
  selected,
  label,
  labelStyle,
  labelBgStyle,
  data,
}: EdgeProps<Edge<EdgeActionData>>) {
  const tA11y = useTranslations("a11y");
  const isBranch = sourceHandleId === "branch" || sourceHandleId === "none";
  const pathMode = data?.path ?? "auto";
  const [edgePath, labelX, labelY] =
    pathMode === "curved"
      ? getBezierPath({
          sourceX,
          sourceY,
          sourcePosition,
          targetX,
          targetY,
          targetPosition,
        })
      : pathMode === "step"
        ? getSmoothStepPath({
            sourceX,
            sourceY,
            sourcePosition,
            targetX,
            targetY,
            targetPosition,
            borderRadius: 0,
          })
        : pathMode === "straight" || (pathMode === "auto" && !isBranch)
          ? getStraightPath({ sourceX, sourceY, targetX, targetY })
          : getSmoothStepPath({
              sourceX,
              sourceY,
              sourcePosition,
              targetX,
              targetY,
              targetPosition,
            });

  const tone = data?.tone;
  const color = selected
    ? "var(--primary)"
    : tone === "error"
      ? ERROR_COLOR
      : tone === "success"
        ? SUCCESS_COLOR
        : "var(--muted-foreground)";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          stroke: color,
          strokeWidth: selected || tone ? 2.25 : 1.5,
        }}
      />
      {label ? (
        <EdgeText
          x={labelX}
          y={labelY}
          label={label}
          labelStyle={labelStyle}
          labelShowBg
          labelBgStyle={labelBgStyle}
        />
      ) : null}
      {selected && data ? (
        <EdgeLabelRenderer>
          <button
            type="button"
            aria-label={tA11y("deleteEdge")}
            onClick={(event) => {
              event.stopPropagation();
              data.onDelete(id);
            }}
            className="nodrag nopan absolute z-[9999] flex size-7 items-center justify-center rounded-md border bg-background text-muted-foreground shadow-md transition-colors hover:border-destructive hover:text-destructive"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: "all",
            }}
          >
            <Trash2Icon className="size-3" />
          </button>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

const nodeTypes = { step: StepNode, group: GroupNode };
const edgeTypes = { action: ActionEdge };

const NO_STEP_INFO: Record<string, StepInfo> = {};

function toFlowNodes(
  nodes: WorkflowNode[],
  onOpen: (id: string) => void,
  onInsert: (id: string) => void,
  onDelete: (id: string) => void,
  onMenuAction: (action: NodeMenuAction, id: string) => void,
  collaboratorsByNode: Record<string, { name: string; memberId: string }[]>,
  selectedNodeId: string | null,
  runStatusByStep: Record<string, StepRunStatus> = {},
  runErrorByStep: Record<string, string> = {},
  activeStepId: string | null = null,
  retryableStepId: string | null = null,
  onFocus: (id: string) => void = () => undefined,
  isRunning = false,
  isRetrying = false,
  onRetry?: (id: string) => Promise<void>,
  stepInfoByNode: Record<string, StepInfo> = NO_STEP_INFO,
): Node<CanvasNodeData, "step">[] {
  return nodes.map((node) => ({
    id: node.id,
    type: "step" as const,
    position: node.position,
    // Steps, triggers and actions always render above the group tint.
    zIndex: 1,
    data: {
      workflowNode: node,
      onOpen,
      onFocus,
      onInsert,
      onDelete,
      onMenuAction,
      isSelected: node.id === selectedNodeId,
      collaborators: collaboratorsByNode[node.id],
      runStatus: runStatusByStep[node.id],
      runError: runErrorByStep[node.id],
      stepInfo: stepInfoByNode[node.id],
      isActiveStep: node.id === activeStepId,
      isRetryableFailure: node.id === retryableStepId,
      isRunning,
      isRetrying: isRetrying && node.id === retryableStepId,
      onRetry,
    },
  }));
}

/** The run's outcome along an edge: a failed source is red; an executed one is green. */
function edgeTone(
  sourceStatus: StepRunStatus | undefined,
  targetStatus: StepRunStatus | undefined,
): "success" | "error" | undefined {
  if (sourceStatus === "failed") return "error";
  if (
    (sourceStatus === "ran" || sourceStatus === "skipped") &&
    targetStatus !== undefined
  ) {
    return "success";
  }
  return undefined;
}

function toFlowEdges(
  edges: WorkflowEdge[],
  selectedId: string | null,
  onDelete: (id: string) => void,
  activeStepId: string | null,
  runStatusByStep: Record<string, StepRunStatus> = {},
  arrowStyle: WorkflowArrowStyle = "curved",
): Edge<EdgeActionData, "action">[] {
  return edges.map((edge) => {
    const tone = edgeTone(
      runStatusByStep[edge.source],
      runStatusByStep[edge.target],
    );
    const markerColor =
      edge.id === selectedId
        ? "var(--primary)"
        : tone === "error"
          ? ERROR_COLOR
          : tone === "success"
            ? SUCCESS_COLOR
            : "var(--muted-foreground)";
    return {
      id: edge.id,
      type: "action" as const,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle,
      selected: edge.id === selectedId,
      // The selected arrow and its toolbar stay above steps and groups.
      zIndex: edge.id === selectedId ? 9998 : 0,
      // The arrow into the step the active run is on flows; reduced motion is handled in CSS.
      animated: activeStepId !== null && edge.target === activeStepId,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 14,
        height: 14,
        color: markerColor,
      },
      data: {
        onDelete,
        path: arrowStyle,
        ...(tone ? { tone } : {}),
      },
    };
  });
}

/** Groups render beneath the steps. Their ids are prefixed so change handling can tell them apart. */
export const GROUP_NODE_PREFIX = "group:";

function toFlowGroups(
  groups: WorkflowGroup[],
  onUpdate: (id: string, patch: Partial<WorkflowGroup>) => void,
  onDelete: (id: string) => void,
  selectedGroupId: string | null,
): Node<GroupNodeData, "group">[] {
  return groups.map((group) => ({
    id: `${GROUP_NODE_PREFIX}${group.id}`,
    type: "group" as const,
    position: group.position,
    width: group.size.width,
    height: group.size.height,
    zIndex: -1,
    selectable: true,
    // Controlled nodes ignore React Flow's internal selection unless it is
    // written back; the resize handles depend on this flag.
    selected: group.id === selectedGroupId,
    data: { group, onUpdate, onDelete },
  }));
}

export type NodePosition = { id: string; position: { x: number; y: number } };

export type CanvasProps = {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  /** Only `remove` changes are forwarded; positions are committed on drag stop. */
  onNodesChange: (changes: Array<{ type: string; id: string }>) => void;
  onEdgesChange: (changes: Array<{ type: string; id: string }>) => void;
  onConnect: (connection: Connection) => void;
  onNodeDragStop: (positions: NodePosition[]) => void;
  onOpenNode: (id: string) => void;
  onInsertAfter: (id: string) => void;
  onDeleteNode: (id: string) => void;
  onMenuAction: (action: NodeMenuAction, id: string) => void;
  collaboratorsByNode?: Record<string, { name: string; memberId: string }[]>;
  onAutoLayout: () => void;
  onAddFirst: () => void;
  stickyNotes?: Array<{
    id: string;
    color: string;
    text: string;
    position: { x: number; y: number };
  }>;
  stickyVisible?: boolean;
  onAddSticky?: (color: string) => void;
  onUpdateSticky?: (id: string, patch: Record<string, unknown>) => void;
  onDeleteSticky?: (id: string) => void;
  onToggleSticky?: () => void;
  runStatusByStep?: Record<string, StepRunStatus>;
  runErrorByStep?: Record<string, string>;
  stepInfoByNode?: Record<string, StepInfo>;
  activeStepId?: string | null;
  retryableStepId?: string | null;
  isRunRunning?: boolean;
  isRetrying?: boolean;
  onRetryStep?: (id: string) => Promise<void>;
  groups?: WorkflowGroup[];
  onAddGroup?: (center: { x: number; y: number }) => void;
  onUpdateGroup?: (id: string, patch: Partial<WorkflowGroup>) => void;
  onDeleteGroup?: (id: string) => void;
  onGroupDragStop?: (id: string, position: { x: number; y: number }) => void;
  /** Opens the run's error and stack for a failed step. */
  onFocusStep?: (id: string) => void;
  arrowStyle?: WorkflowArrowStyle;
  onArrowStyleChange?: (style: WorkflowArrowStyle) => void;
};

function CanvasInner({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onNodeDragStop,
  onOpenNode,
  onInsertAfter,
  onDeleteNode,
  onMenuAction,
  collaboratorsByNode = {},
  onAutoLayout,
  onAddFirst,
  stickyNotes = [],
  stickyVisible = false,
  onAddSticky,
  onUpdateSticky,
  onDeleteSticky,
  onToggleSticky,
  runStatusByStep = {},
  runErrorByStep = {},
  stepInfoByNode = NO_STEP_INFO,
  activeStepId = null,
  retryableStepId = null,
  isRunRunning = false,
  isRetrying = false,
  onRetryStep,
  groups = [],
  onAddGroup,
  onUpdateGroup,
  onDeleteGroup,
  onGroupDragStop,
  onFocusStep,
  arrowStyle = "curved",
  onArrowStyleChange,
}: CanvasProps) {
  const tA11y = useTranslations("a11y");
  const t = useTranslations("workflows.canvas");
  const containerRef = useRef<HTMLDivElement>(null);
  const { zoomIn, zoomOut, fitView, screenToFlowPosition } = useReactFlow();
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  // The builder passes useCallback-stable handlers, so flowNodes only changes
  // when `nodes` changes. No position updates are applied during a drag.
  const deleteEdge = useCallback(
    (id: string) => onEdgesChange([{ type: "remove", id }]),
    [onEdgesChange],
  );

  const updateGroup = useCallback(
    (id: string, patch: Partial<WorkflowGroup>) => onUpdateGroup?.(id, patch),
    [onUpdateGroup],
  );
  const deleteGroup = useCallback(
    (id: string) => onDeleteGroup?.(id),
    [onDeleteGroup],
  );

  // Fit the whole flow once the first steps arrive, so nothing opens cut off.
  const fittedOnce = useRef(false);
  const stepFlowNodes = useMemo(
    () =>
      toFlowNodes(
        nodes,
        onOpenNode,
        onInsertAfter,
        onDeleteNode,
        onMenuAction,
        collaboratorsByNode,
        selectedNodeId,
        runStatusByStep,
        runErrorByStep,
        activeStepId,
        retryableStepId,
        onFocusStep,
        isRunRunning,
        isRetrying,
        onRetryStep,
        stepInfoByNode,
      ),
    [
      nodes,
      onOpenNode,
      onInsertAfter,
      onDeleteNode,
      onMenuAction,
      collaboratorsByNode,
      selectedNodeId,
      runStatusByStep,
      runErrorByStep,
      activeStepId,
      retryableStepId,
      onFocusStep,
      isRunRunning,
      isRetrying,
      onRetryStep,
      stepInfoByNode,
    ],
  );
  const stepCount = stepFlowNodes.length;
  useEffect(() => {
    if (fittedOnce.current || stepCount === 0) return;
    const frame = window.requestAnimationFrame(() => {
      fittedOnce.current = true;
      void fitView({ padding: 0.2 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [stepCount, fitView]);
  const groupFlowNodes = useMemo(
    () => toFlowGroups(groups, updateGroup, deleteGroup, selectedGroupId),
    [groups, updateGroup, deleteGroup, selectedGroupId],
  );
  const flowNodes = useMemo(
    () => [...groupFlowNodes, ...stepFlowNodes],
    [groupFlowNodes, stepFlowNodes],
  );
  const flowEdges = useMemo(
    () =>
      toFlowEdges(
        edges,
        selectedEdgeId,
        deleteEdge,
        activeStepId,
        runStatusByStep,
        arrowStyle,
      ),
    [
      edges,
      selectedEdgeId,
      deleteEdge,
      activeStepId,
      runStatusByStep,
      arrowStyle,
    ],
  );

  const addGroupAtCenter = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || !onAddGroup) return;
    onAddGroup(
      screenToFlowPosition({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      }),
    );
  }, [onAddGroup, screenToFlowPosition]);

  const handleConnect = useCallback(
    (connection: Connection) => onConnect(connection),
    [onConnect],
  );

  // React Flow 13 emits a changeset object with `applyTo`, not an array. We
  // diff ids to detect removals only; position changes are never forwarded.
  const handleNodesChange = useCallback(
    (changes: unknown) => {
      let removed: Array<{ type: string; id: string }> = [];
      if (Array.isArray(changes)) {
        removed = changes
          .filter(
            (change) =>
              change?.type === "remove" && typeof change.id === "string",
          )
          .map((change) => ({ type: "remove", id: change.id as string }));
      } else {
        const changeset = changes as { applyTo?: (nodes: Node[]) => Node[] };
        if (!changeset.applyTo) return;
        const beforeIds = new Set(flowNodes.map((node) => node.id));
        const afterIds = new Set(
          changeset.applyTo(flowNodes).map((node) => node.id),
        );
        removed = [...beforeIds]
          .filter((id) => !afterIds.has(id))
          .map((id) => ({ type: "remove", id }));
      }
      const removedGroups = removed.filter((change) =>
        change.id.startsWith(GROUP_NODE_PREFIX),
      );
      for (const change of removedGroups) {
        deleteGroup(change.id.slice(GROUP_NODE_PREFIX.length));
      }
      const removedSteps = removed.filter(
        (change) => !change.id.startsWith(GROUP_NODE_PREFIX),
      );
      if (removedSteps.length > 0) onNodesChange(removedSteps);
    },
    [flowNodes, onNodesChange, deleteGroup],
  );

  const handleEdgesChange = useCallback(
    (changes: unknown) => {
      let removed: Array<{ type: string; id: string }> = [];
      if (Array.isArray(changes)) {
        removed = changes
          .filter(
            (change) =>
              change?.type === "remove" && typeof change.id === "string",
          )
          .map((change) => ({ type: "remove", id: change.id as string }));
      } else {
        const changeset = changes as { applyTo?: (edges: Edge[]) => Edge[] };
        if (!changeset.applyTo) return;
        const beforeIds = new Set(flowEdges.map((edge) => edge.id));
        const afterIds = new Set(
          changeset.applyTo(flowEdges).map((edge) => edge.id),
        );
        removed = [...beforeIds]
          .filter((id) => !afterIds.has(id))
          .map((id) => ({ type: "remove", id }));
      }
      if (removed.length > 0) onEdgesChange(removed);
    },
    [flowEdges, onEdgesChange],
  );

  const handleNodeDragStop = useCallback<OnNodeDrag>(
    (_event, _node, draggedNodes) => {
      if (_node.type === "group") {
        onGroupDragStop?.(_node.id.slice(GROUP_NODE_PREFIX.length), {
          x: _node.position.x,
          y: _node.position.y,
        });
        return;
      }
      const positions: NodePosition[] = (
        draggedNodes.length > 0 ? draggedNodes : [_node]
      ).map((node) => ({
        id: node.id,
        position: { x: node.position.x, y: node.position.y },
      }));
      onNodeDragStop(positions);
    },
    [onNodeDragStop, onGroupDragStop],
  );

  return (
    <div ref={containerRef} className="relative h-full min-h-0 w-full">
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
        {onAddGroup ? (
          <button
            type="button"
            onClick={addGroupAtCenter}
            className="flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium shadow-sm transition-colors hover:border-primary hover:text-primary"
          >
            <FrameIcon className="size-3.5" aria-hidden="true" />
            {t("addGroup")}
          </button>
        ) : null}
        {onArrowStyleChange ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label={t("arrowStyle")}
                  title={t("arrowStyle")}
                  className="flex size-7 items-center justify-center rounded-md border bg-background text-muted-foreground shadow-sm transition-colors hover:border-primary hover:text-primary"
                />
              }
            >
              <MoreHorizontalIcon className="size-3.5" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="bottom" sideOffset={6}>
              <div className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
                {t("arrowStyle")}
              </div>
              {WORKFLOW_ARROW_STYLE_OPTIONS.map((style) => (
                <DropdownMenuItem
                  key={style}
                  aria-pressed={arrowStyle === style}
                  onClick={() => onArrowStyleChange(style)}
                >
                  <span className="flex-1">{t(`arrowStyles.${style}`)}</span>
                  {arrowStyle === style ? (
                    <CheckIcon
                      className="size-3.5 text-primary"
                      aria-hidden="true"
                    />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        elevateNodesOnSelect={false}
        elevateEdgesOnSelect={false}
        onNodesChange={handleNodesChange as unknown as OnNodesChange<Node>}
        onEdgesChange={handleEdgesChange as unknown as OnEdgesChange<Edge>}
        onConnect={handleConnect}
        onNodeDragStop={handleNodeDragStop}
        onEdgeClick={(_event, edge) => setSelectedEdgeId(edge.id)}
        onPaneClick={() => {
          setSelectedEdgeId(null);
          setSelectedNodeId(null);
          setSelectedGroupId(null);
        }}
        onNodeClick={(_event, node) => {
          setSelectedEdgeId(null);
          setSelectedNodeId(node.id);
          setSelectedGroupId(
            node.type === "group"
              ? node.id.slice(GROUP_NODE_PREFIX.length)
              : null,
          );
        }}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        proOptions={{ hideAttribution: true }}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        deleteKeyCode={["Backspace", "Delete"]}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1.4}
          color="var(--border)"
        />
        <CanvasDock label={t("minimapDock")} anchorClassName="bottom-3 right-3">
          <div className="relative" style={{ width: 148, height: 96 }}>
            <MiniMap
              position="top-left"
              pannable
              zoomable
              ariaLabel="Workflow minimap"
              style={{
                width: 148,
                height: 96,
                backgroundColor: "var(--background)",
              }}
              nodeColor={(node) => {
                const data = node.data as CanvasNodeData | undefined;
                return data?.workflowNode?.type === "trigger"
                  ? "var(--primary)"
                  : "var(--muted-foreground)";
              }}
              nodeStrokeColor="var(--border)"
              nodeBorderRadius={4}
              maskColor="color-mix(in srgb, var(--background) 72%, transparent)"
            />
          </div>
          <div className="flex items-center gap-3 border-t px-2 py-1 text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-sm bg-primary" />
              {t("legendTrigger")}
            </span>
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-sm bg-muted-foreground" />
              {t("legendStep")}
            </span>
          </div>
        </CanvasDock>
        <CanvasDock label={t("toolsDock")} anchorClassName="bottom-3 left-3">
          <div className="flex items-center gap-0.5 p-1">
            <button
              type="button"
              aria-label={tA11y("select")}
              title="Select"
              onClick={() => setSelectedEdgeId(null)}
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <MousePointer2Icon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={tA11y("fitView")}
              title="Fit view"
              onClick={() => void fitView({ padding: 0.2, duration: 250 })}
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Maximize2Icon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={tA11y("zoomOut")}
              title="Zoom out"
              onClick={() => void zoomOut({ duration: 200 })}
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <MinusIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={tA11y("zoomIn")}
              title="Zoom in"
              onClick={() => void zoomIn({ duration: 200 })}
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <PlusIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={tA11y("autoLayout")}
              title="Auto layout"
              onClick={onAutoLayout}
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <WorkflowIcon className="size-3.5" />
            </button>
          </div>
        </CanvasDock>
      </ReactFlow>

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

      {nodes.length === 0 ? (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3">
          <button
            type="button"
            onClick={onAddFirst}
            className="pointer-events-auto flex size-16 flex-col items-center justify-center rounded-lg border-2 border-dashed text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            <span className="text-2xl leading-none">+</span>
          </button>
          <span className="text-xs font-medium text-foreground">
            Add first step
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function WorkflowCanvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  );
}

export type { NodeMenuAction };
