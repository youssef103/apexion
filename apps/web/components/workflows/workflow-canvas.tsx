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
  Position,
  ReactFlow,
  ReactFlowProvider,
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
  ClockIcon,
  GitBranchIcon,
  Maximize2Icon,
  MinusIcon,
  MoreHorizontalIcon,
  MousePointer2Icon,
  PlusIcon,
  TagIcon,
  Trash2Icon,
  WorkflowIcon,
  ZapIcon,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/components";
import type { WorkflowEdge, WorkflowNode } from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { StickyNoteCard, StickyPalette } from "./sticky-notes";

type CanvasNodeData = {
  workflowNode: WorkflowNode;
  onOpen: (id: string) => void;
  onInsert: (id: string) => void;
  onDelete: (id: string) => void;
  onMenuAction: (action: NodeMenuAction, id: string) => void;
  isSelected?: boolean;
  collaborators?: { name: string; memberId: string }[];
  runStatus?: StepRunStatus;
  runError?: string;
  isActiveStep?: boolean;
};

export type StepRunStatus = "ran" | "skipped" | "failed" | "waiting";

export type NodeMenuAction =
  | "open"
  | "notes"
  | "selectBranch"
  | "selectFromHere"
  | "copy"
  | "copyFromHere"
  | "delete"
  | "deleteFromHere"
  | "formatFromHere";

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
};

function nodeIcon(kind: string) {
  if (kind === "ifElse" || kind === "router")
    return <GitBranchIcon className="size-4" />;
  if (kind === "wait") return <ClockIcon className="size-4" />;
  if (kind.includes("Tag")) return <TagIcon className="size-4" />;
  return <ZapIcon className="size-4" />;
}

function StepNode({ data, selected }: NodeProps<Node<CanvasNodeData, "step">>) {
  const t = useTranslations("workflows");
  const isTrigger = data.workflowNode.type === "trigger";
  const collaborators = data.collaborators ?? [];
  const active = Boolean(data.isSelected || selected);
  const status = data.runStatus;
  const isActiveStep = Boolean(data.isActiveStep && status === "waiting");
  const isFailed = status === "failed";
  const statusLabel = status ? t(`runStatus.${status}`) : null;
  return (
    <div className="relative flex flex-col items-center">
      <Handle
        type="target"
        position={Position.Left}
        className="!size-2 !border-muted-foreground/50 !bg-background"
      />
      <button
        type="button"
        onClick={() => data.onOpen(data.workflowNode.id)}
        aria-label={`${data.workflowNode.name}${statusLabel ? `, ${statusLabel}` : ""}`}
        title={data.runError ?? undefined}
        className={cn(
          "flex min-w-28 items-center gap-2 rounded-lg border bg-background px-3 py-2 shadow-sm transition-colors hover:border-primary",
          active && "border-primary ring-2 ring-primary/20",
          collaborators.length > 0 &&
            "border-amber-500 ring-2 ring-amber-500/25",
          isActiveStep && "border-primary ring-2 ring-primary/30",
          isFailed && "border-destructive ring-2 ring-destructive/25",
        )}
      >
        <span
          className={cn(
            "flex size-7 items-center justify-center rounded-md",
            isTrigger
              ? "bg-sky-500/10 text-sky-600"
              : "bg-violet-500/10 text-violet-600",
          )}
        >
          {nodeIcon(data.workflowNode.kind)}
        </span>
        <span className="max-w-36 truncate text-xs font-medium">
          {data.workflowNode.name}
        </span>
        {statusLabel ? (
          <span
            role={isFailed ? "alert" : "status"}
            className={cn(
              "animate-enter rounded-full px-1.5 py-0.5 text-[9px] font-medium motion-reduce:animate-none",
              status === "waiting" && "bg-primary/10 text-primary",
              status === "failed" && "bg-destructive/10 text-destructive",
              status === "ran" && "bg-muted text-muted-foreground",
              status === "skipped" && "bg-muted text-muted-foreground",
            )}
          >
            {statusLabel}
          </span>
        ) : null}
        {collaborators.length > 0 ? (
          <span className="absolute -top-5 left-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-medium text-white">
            {collaborators[0]!.name}
          </span>
        ) : null}
      </button>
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
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            aria-label={`Delete ${data.workflowNode.name}`}
            onClick={(event) => {
              event.stopPropagation();
              data.onDelete(data.workflowNode.id);
            }}
            className="flex h-5 w-5 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-colors hover:border-destructive hover:text-destructive"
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
  const isBranch = sourceHandleId === "branch" || sourceHandleId === "none";
  const [edgePath, labelX, labelY] = isBranch
    ? getSmoothStepPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
      })
    : getStraightPath({ sourceX, sourceY, targetX, targetY });

  const color = selected ? "var(--primary)" : "var(--muted-foreground)";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{ stroke: color, strokeWidth: selected ? 2.5 : 1.5 }}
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
          <div
            className="nodrag nopan absolute z-30 flex rounded-md border bg-background p-0.5 shadow-md"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: "all",
            }}
          >
            <button
              type="button"
              aria-label="Delete edge"
              onClick={(event) => {
                event.stopPropagation();
                data.onDelete(id);
              }}
              className="flex size-5 items-center justify-center rounded-sm bg-background text-muted-foreground transition-colors hover:border-destructive hover:text-destructive"
            >
              <Trash2Icon className="size-3" />
            </button>
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

const nodeTypes = { step: StepNode };
const edgeTypes = { action: ActionEdge };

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
): Node<CanvasNodeData, "step">[] {
  return nodes.map((node) => ({
    id: node.id,
    type: "step" as const,
    position: node.position,
    data: {
      workflowNode: node,
      onOpen,
      onInsert,
      onDelete,
      onMenuAction,
      isSelected: node.id === selectedNodeId,
      collaborators: collaboratorsByNode[node.id],
      runStatus: runStatusByStep[node.id],
      runError: runErrorByStep[node.id],
      isActiveStep: node.id === activeStepId,
    },
  }));
}

function toFlowEdges(
  edges: WorkflowEdge[],
  selectedId: string | null,
  onDelete: (id: string) => void,
): Edge<EdgeActionData, "action">[] {
  return edges.map((edge) => ({
    id: edge.id,
    type: "action" as const,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle,
    selected: edge.id === selectedId,
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 14,
      height: 14,
      color:
        edge.id === selectedId ? "var(--primary)" : "var(--muted-foreground)",
    },
    data: { onDelete },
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
  activeStepId?: string | null;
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
  activeStepId = null,
}: CanvasProps) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // The builder passes useCallback-stable handlers, so flowNodes only changes
  // when `nodes` changes. No position updates are applied during a drag.
  const deleteEdge = useCallback(
    (id: string) => onEdgesChange([{ type: "remove", id }]),
    [onEdgesChange],
  );

  const flowNodes = useMemo(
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
    ],
  );
  const flowEdges = useMemo(
    () => toFlowEdges(edges, selectedEdgeId, deleteEdge),
    [edges, selectedEdgeId, deleteEdge],
  );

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
      if (removed.length > 0) onNodesChange(removed);
    },
    [flowNodes, onNodesChange],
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
      const positions: NodePosition[] = (
        draggedNodes.length > 0 ? draggedNodes : [_node]
      ).map((node) => ({
        id: node.id,
        position: { x: node.position.x, y: node.position.y },
      }));
      onNodeDragStop(positions);
    },
    [onNodeDragStop],
  );

  return (
    <div className="relative h-full min-h-0 w-full">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        onNodesChange={handleNodesChange as unknown as OnNodesChange<Node>}
        onEdgesChange={handleEdgesChange as unknown as OnEdgesChange<Edge>}
        onConnect={handleConnect}
        onNodeDragStop={handleNodeDragStop}
        onEdgeClick={(_event, edge) => setSelectedEdgeId(edge.id)}
        onPaneClick={() => {
          setSelectedEdgeId(null);
          setSelectedNodeId(null);
        }}
        onNodeClick={(_event, node) => {
          setSelectedEdgeId(null);
          setSelectedNodeId(node.id);
        }}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        deleteKeyCode={["Backspace", "Delete"]}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1.4}
          color="var(--border)"
        />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          ariaLabel="Workflow minimap"
          className="!rounded-lg !border !shadow-sm"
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

      <div className="absolute bottom-3 left-3 z-10 flex items-center gap-0.5 rounded-lg border bg-background p-1 shadow-sm">
        <button
          type="button"
          aria-label="Select"
          title="Select"
          onClick={() => setSelectedEdgeId(null)}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <MousePointer2Icon className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="Fit view"
          title="Fit view"
          onClick={() => void fitView({ padding: 0.2, duration: 250 })}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Maximize2Icon className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => void zoomOut({ duration: 200 })}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <MinusIcon className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => void zoomIn({ duration: 200 })}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <PlusIcon className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="Auto layout"
          title="Auto layout"
          onClick={onAutoLayout}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <WorkflowIcon className="size-3.5" />
        </button>
      </div>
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
