"use client";

import { useLocale } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Field,
  FieldLabel,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  SidebarProvider,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleCheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  FileTextIcon,
  HistoryIcon,
  Redo2Icon,
  Undo2Icon,
  MessageSquareIcon,
  PanelLeftIcon,
  PieChartIcon,
  SaveIcon,
  SearchIcon,
  SparklesIcon,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  WORKFLOW_ACTIONS_CATALOG,
  WORKFLOW_TRIGGERS,
  defaultConfigForKind,
  defaultConditionConfig,
  workflowPreflightIssues,
  type WorkflowDocument,
  type WorkflowArrowStyle,
  type WorkflowGroup,
  type WorkflowNodeShape,
  type WorkflowEdge,
  type WorkflowNode,
  type WorkflowNodeKind,
} from "@systemcraft/shared";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { client, orpc } from "@/lib/orpc/client";
import { useCollaboration } from "@/lib/workflows/use-collaboration";
import {
  createWorkflowBaseline,
  isWorkflowDirty,
} from "@/lib/workflows/dirty-state";
import { useHistory } from "@/lib/workflows/use-history";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { localizedHref } from "@/i18n/links";
import { AddMenu, AddPanel, NodeConfigPanel } from "./builder-panels";
import { StandardBuilder } from "./standard-builder";
import { useWorkflowStepStatus } from "./use-workflow-step-status";
import { shouldGuardWorkflowNavigation } from "./workflow-navigation-guard";
import { RailPanel, type RailPanelId } from "./rail-panels";
import { RecentChangesPanel } from "./recent-changes";
import { RunLogPanel } from "./run-log-panel";
import {
  EnrollmentHistoryTab,
  ExecutionLogsTab,
  TestWorkflowDialog,
  WorkflowSettingsTab,
} from "./builder-tabs";
import { WorkflowCanvas, type NodeMenuAction } from "./workflow-canvas";

type PanelMode = "trigger" | "action";

function nodeLabel(kind: string): string {
  const item =
    WORKFLOW_TRIGGERS.find((entry) => entry.kind === kind) ??
    WORKFLOW_ACTIONS_CATALOG.find((entry) => entry.kind === kind);
  return item?.label ?? kind;
}

const RAIL_ITEMS = [
  {
    label: "Comments",
    hint: "workflow-builder-tab-workflow-comments",
    icon: MessageSquareIcon,
    panel: "comments",
  },
  {
    label: "Error highlight",
    hint: "workflow-builder-tab-error-highlight",
    icon: CircleCheckIcon,
    panel: "error",
  },
  {
    label: "Stats",
    hint: "workflow-builder-tab-stats-view",
    icon: PieChartIcon,
    panel: "stats",
  },
  {
    label: "Sticky notes",
    hint: "workflow-builder-tab-sticky-notes",
    icon: FileTextIcon,
    panel: "sticky",
  },
  {
    label: "Workflow switcher",
    hint: "workflow-builder-tab-workflow-switcher",
    icon: ExternalLinkIcon,
    panel: "switcher",
  },
  {
    label: "Search and replace",
    hint: "workflow-builder-tab-search-and-replace",
    icon: SearchIcon,
    panel: "search",
  },
  {
    label: "Version history",
    hint: "workflow-builder-tab-version-history",
    icon: ClockIcon,
    panel: "history",
  },
  {
    label: "AI chat",
    hint: "workflow-builder-tab-ai-chat",
    icon: SparklesIcon,
    panel: "ai",
  },
] as const;

function defaultConfig(kind: string): Record<string, unknown> {
  const config = defaultConfigForKind(kind);
  if (kind === "ifElse") {
    return defaultConditionConfig() as unknown as Record<string, unknown>;
  }
  if (kind === "contactTag") config["filter"] = "Tag added";
  return config;
}

export function WorkflowBuilder({ id }: { id: string }) {
  const tA11y = useTranslations("a11y");
  const locale = useLocale();
  const t = useTranslations("workflows");
  const queryClient = useQueryClient();
  const query = orpc.workflows.get.queryOptions({ input: { id } });
  const { data: detail } = useSuspenseQuery(query);
  const { data: globalWorkflowSettings } = useSuspenseQuery(
    orpc.workflows.globalSettingsGet.queryOptions(),
  );
  const [tab, setTab] = useState("builder");
  const [logOpen, setLogOpen] = useState(false);
  const stepStatus = useWorkflowStepStatus(id, logOpen && tab === "builder");
  const retryRun = useMutation({
    mutationFn: (runId: string) => client.workflows.retryRun({ runId }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: orpc.workflows.logs.key(),
        }),
        queryClient.invalidateQueries({
          queryKey: orpc.workflows.enrollments.key(),
        }),
        queryClient.invalidateQueries({
          queryKey: orpc.workflows.runStatus.key(),
        }),
      ]);
    },
  });
  const stopRun = useMutation({
    mutationFn: (runId: string) => client.workflows.stopRun({ runId }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.workflows.logs.key() }),
        queryClient.invalidateQueries({
          queryKey: orpc.workflows.enrollments.key(),
        }),
        queryClient.invalidateQueries({
          queryKey: orpc.workflows.runStatus.key(),
        }),
      ]);
    },
  });
  const retryRunAsync = retryRun.mutateAsync;
  const onRetryRun = useCallback(
    async (runId: string) => {
      await retryRunAsync(runId);
    },
    [retryRunAsync],
  );
  const stopRunAsync = stopRun.mutateAsync;
  const onStopRun = useCallback(
    async (runId: string) => {
      await stopRunAsync(runId);
    },
    [stopRunAsync],
  );
  const onRetryFailedStep = useCallback(
    async (stepId: string) => {
      const failure = stepStatus.latestFailure;
      if (!failure || failure.stepId !== stepId) return;
      await onRetryRun(failure.runId);
    },
    [onRetryRun, stepStatus.latestFailure],
  );

  const [document, setDocument] = useState<WorkflowDocument>(detail.document);
  const [revision, setRevision] = useState(detail.revision);
  const [workflowVersion, setWorkflowVersion] = useState(detail.version);
  const [name, setName] = useState(detail.name);
  const [workflowStatus, setWorkflowStatus] = useState(detail.status);
  const [needsReview, setNeedsReview] = useState(detail.needsReview);
  const [baseline, setBaseline] = useState(() =>
    createWorkflowBaseline(detail.document, detail.name),
  );
  const dirty = useMemo(
    () => isWorkflowDirty(baseline, document, name),
    [baseline, document, name],
  );
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const [panel, setPanel] = useState<PanelMode | null>(null);
  const [configNodeId, setConfigNodeId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [insertOpen, setInsertOpen] = useState(false);
  const [pendingInsertAfter, setPendingInsertAfter] = useState<string | null>(
    null,
  );
  const [pendingInsertPosition, setPendingInsertPosition] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [builderMode, setBuilderMode] = useState<"advanced" | "standard">(
    globalWorkflowSettings.defaultBuilder,
  );
  const [railPanel, setRailPanel] = useState<RailPanelId | null>(null);
  const [stickyVisible, setStickyVisible] = useState(false);
  const [logFocusStepId, setLogFocusStepId] = useState<string | null>(null);
  const [nodeClipboard, setNodeClipboard] = useState<WorkflowNode[]>([]);
  const [mainMenuOpen, setMainMenuOpen] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadError, setReloadError] = useState<string | null>(null);
  const [showTest, setShowTest] = useState(false);
  const [showAutosave, setShowAutosave] = useState(() => {
    try {
      return window.sessionStorage.getItem("workflow-autosave-intro") !== "1";
    } catch {
      return true;
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [recentOpen, setRecentOpen] = useState(false);
  const history = useHistory({ document, name });
  const preflightIssues = useMemo(
    () => workflowPreflightIssues(document),
    [document],
  );
  const publishErrors = useMemo(
    () => preflightIssues.filter((issue) => issue.severity === "error"),
    [preflightIssues],
  );
  const documentRef = useRef(document);
  const nameRef = useRef(name);
  const conflictRef = useRef(false);
  useEffect(() => {
    documentRef.current = document;
    nameRef.current = name;
  }, [document, name]);

  const applyHistoryEntry = useCallback(
    (target: number) => {
      if (conflictRef.current) {
        setError("Resolve the remote update before undoing local changes.");
        return;
      }
      const entry = history.entries[target];
      if (!entry) return;
      history.jumpTo(target);
      documentRef.current = entry.document;
      setDocument(entry.document);
      setName(entry.name);
      nameRef.current = entry.name;
      setStatus("idle");
    },
    [history],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key !== "z") return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA)$/.test(target.tagName)) return;
      event.preventDefault();
      if (event.shiftKey) {
        if (history.canRedo) applyHistoryEntry(history.index + 1);
      } else if (history.canUndo) {
        applyHistoryEntry(history.index - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [applyHistoryEntry, history.canRedo, history.canUndo, history.index]);

  useEffect(() => {
    if (!mainMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMainMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mainMenuOpen]);

  const selectedNode = configNodeId
    ? (document.nodes.find((node) => node.id === configNodeId) ?? null)
    : null;
  const focusedNode = selectedNode
    ? {
        nodeId: selectedNode.id,
        kind: selectedNode.kind,
        name: selectedNode.name,
      }
    : null;
  const collaboration = useCollaboration({
    workflowId: id,
    revision,
    focusedNode,
  });
  useEffect(() => {
    conflictRef.current = collaboration.conflict;
  }, [collaboration.conflict]);

  // Discards local unsaved edits, but keeps the builder mounted: tab, mode,
  // open panel, zoom/viewport and selected node are all left untouched.
  const reloadRemote = useCallback(async () => {
    if (
      dirty &&
      !window.confirm(
        "Discard your unsaved changes and load the latest version?",
      )
    ) {
      return;
    }
    setReloading(true);
    setReloadError(null);
    try {
      const getKey = orpc.workflows.get.queryKey({ input: { id } });
      const remote = await queryClient.fetchQuery(
        orpc.workflows.get.queryOptions({ input: { id } }),
      );
      queryClient.setQueryData(getKey, remote);
      setDocument(remote.document);
      setName(remote.name);
      setRevision(remote.revision);
      setWorkflowVersion(remote.version);
      setWorkflowStatus(remote.status);
      setBaseline(createWorkflowBaseline(remote.document, remote.name));
      setStatus("saved");
      setError(null);
      collaboration.clearConflict();
      collaboration.clearStale();
    } catch (cause) {
      setReloadError(
        cause instanceof Error
          ? cause.message
          : "Couldn't load the latest version.",
      );
    } finally {
      setReloading(false);
    }
  }, [collaboration, dirty, id, queryClient]);

  const save = useCallback(
    async (nextDocument?: WorkflowDocument, nextName?: string) => {
      setStatus("saving");
      setError(null);
      const [err, saved] = await safe(
        client.workflows.update({
          id,
          document: nextDocument ?? document,
          name: nextName ?? name,
          expectedVersion: revision,
        }),
      );
      if (err || !saved) {
        setStatus("error");
        const code = (err as { code?: string } | null)?.code;
        if (code === "WORKFLOW_VERSION_CONFLICT" || code === "CONFLICT") {
          collaboration.setConflict(true);
          setError("This workflow was updated elsewhere.");
        } else {
          setError(
            err instanceof Error ? err.message : "Couldn't save the workflow.",
          );
        }
        return false;
      }
      collaboration.clearConflict();
      collaboration.clearStale();
      setRevision(saved.revision);
      setWorkflowVersion(saved.version);
      setDocument(saved.document);
      setName(saved.name);
      setBaseline(createWorkflowBaseline(saved.document, saved.name));
      setStatus("saved");
      await queryClient.invalidateQueries({ queryKey: orpc.workflows.key() });
      return true;
    },
    [document, id, name, queryClient, revision, collaboration],
  );

  useEffect(() => {
    if (!document.settings.autoSave || !dirty || panel || configNodeId) return;
    const timer = window.setTimeout(() => {
      void save();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [document, dirty, panel, configNodeId, save]);

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link) return;
      shouldGuardWorkflowNavigation({
        event,
        anchor: {
          href: link.href,
          target: link.target,
          download: link.hasAttribute("download"),
        },
        currentHref: window.location.href,
        dirty,
        message: t("builder.unsavedNavigation"),
        confirm: (message) => window.confirm(message),
      });
    };
    window.document.addEventListener("click", onClick, true);
    return () => window.document.removeEventListener("click", onClick, true);
  }, [dirty, t]);

  const publish = useMutation({
    mutationFn: async (expectedVersion: number) => {
      const [err, saved] = await safe(
        client.workflows.publish({ id, expectedVersion }),
      );
      if (err) throw err;
      return saved;
    },
    onSuccess: async (saved) => {
      setWorkflowStatus(saved.status);
      setRevision(saved.revision);
      setWorkflowVersion(saved.version);
      await queryClient.invalidateQueries({ queryKey: orpc.workflows.key() });
      setStatus("saved");
    },
    onError: (err: Error) =>
      setError(err.message || "Couldn't publish the workflow."),
  });

  const unpublish = useMutation({
    mutationFn: async (expectedVersion: number) => {
      const [err, saved] = await safe(
        client.workflows.unpublish({ id, expectedVersion }),
      );
      if (err) throw err;
      return saved;
    },
    onSuccess: async (saved) => {
      setWorkflowStatus(saved.status);
      setRevision(saved.revision);
      setWorkflowVersion(saved.version);
      await queryClient.invalidateQueries({ queryKey: orpc.workflows.key() });
      setStatus("saved");
    },
    onError: (err: Error) =>
      setError(err.message || "Couldn't move the workflow to draft."),
  });

  const submitForReview = useMutation({
    mutationFn: () => client.workflows.submitForReview({ id }),
    onSuccess: async (saved) => {
      setNeedsReview(saved.needsReview);
      setRevision(saved.revision);
      await queryClient.invalidateQueries({ queryKey: orpc.workflows.key() });
      setStatus("saved");
    },
    onError: (err: Error) => setError(err.message || "Couldn't send for review."),
  });

  const setPublished = (checked: boolean) => {
    if (checked) {
      if (dirty) {
        void save().then((saved) => {
          if (saved) publish.mutate(workflowVersion);
        });
      } else {
        publish.mutate(workflowVersion);
      }
    } else {
      unpublish.mutate(workflowVersion);
    }
  };

  const mutateDocument = useCallback(
    (
      update: (current: WorkflowDocument) => WorkflowDocument,
      label = "Workflow edited",
    ) => {
      const next = update(documentRef.current);
      documentRef.current = next;
      setDocument(next);
      setStatus("idle");
      history.push(label, next, nameRef.current);
    },
    [history],
  );

  const openPanel = (mode: PanelMode) => {
    setPanel(mode);
    setConfigNodeId(null);
    setAddOpen(false);
    setInsertOpen(false);
  };

  const addNode = (kind: string, type: "trigger" | "action") => {
    const nodeId = crypto.randomUUID();
    const anchor = pendingInsertAfter
      ? document.nodes.find((node) => node.id === pendingInsertAfter)
      : undefined;
    const node: WorkflowNode = {
      id: nodeId,
      type,
      kind: kind as WorkflowNodeKind,
      name: nodeLabel(kind),
      position:
        pendingInsertPosition ??
        (anchor
          ? { x: anchor.position.x + 260, y: anchor.position.y }
          : { x: 160 + document.nodes.length * 260, y: 240 }),
      config: defaultConfig(kind),
    };
    mutateDocument((current) => {
      const edges: WorkflowEdge[] = anchor
        ? [
            ...current.edges,
            {
              id: crypto.randomUUID(),
              source: anchor.id,
              target: nodeId,
              sourceHandle: "out",
              label: "",
            },
          ]
        : current.edges;
      return { ...current, nodes: [...current.nodes, node], edges };
    });
    setPanel(null);
    setPendingInsertAfter(null);
    setPendingInsertPosition(null);
    setConfigNodeId(nodeId);
  };

  // Deleting a node must also drop every connected edge, in ONE write.
  const deleteNodes = useCallback(
    (ids: string[]) => {
      const protectedStepId = stepStatus.isRunning
        ? stepStatus.activeStepId
        : null;
      const deletableIds = ids.filter((nodeId) => nodeId !== protectedStepId);
      if (deletableIds.length === 0) return;
      const removed = new Set(deletableIds);
      mutateDocument((current) => ({
        ...current,
        nodes: current.nodes.filter((node) => !removed.has(node.id)),
        edges: current.edges.filter(
          (edge) => !removed.has(edge.source) && !removed.has(edge.target),
        ),
      }));
      setConfigNodeId((current) =>
        current && removed.has(current) ? null : current,
      );
    },
    [mutateDocument, stepStatus.activeStepId, stepStatus.isRunning],
  );

  const onDeleteNode = useCallback(
    (id: string) => deleteNodes([id]),
    [deleteNodes],
  );

  // Only removals reach here; positions are committed once in onNodeDragStop.
  const onNodesChange = useCallback(
    (changes: Array<{ type: string; id: string }>) => {
      deleteNodes(
        changes
          .filter((change) => change.type === "remove")
          .map((change) => change.id),
      );
    },
    [deleteNodes],
  );

  const onNodeDragStop = useCallback(
    (positions: Array<{ id: string; position: { x: number; y: number } }>) => {
      if (positions.length === 0) return;
      const byId = new Map(positions.map((item) => [item.id, item.position]));
      mutateDocument((current) => ({
        ...current,
        nodes: current.nodes.map((node) => {
          const position = byId.get(node.id);
          return position ? { ...node, position } : node;
        }),
      }));
    },
    [mutateDocument],
  );

  const onAutoLayout = useCallback(() => {
    mutateDocument((current) => {
      const incoming = new Set(current.edges.map((edge) => edge.target));
      const roots = current.nodes.filter((node) => !incoming.has(node.id));
      const queue = [
        ...roots,
        ...current.nodes.filter((node) => incoming.has(node.id)),
      ];
      const depths = new Map<string, number>();
      for (const node of queue) depths.set(node.id, 0);
      for (const edge of current.edges) {
        depths.set(
          edge.target,
          Math.max(
            depths.get(edge.target) ?? 0,
            (depths.get(edge.source) ?? 0) + 1,
          ),
        );
      }
      const rows = new Map<number, number>();
      return {
        ...current,
        nodes: current.nodes.map((node) => {
          const depth = depths.get(node.id) ?? 0;
          const row = rows.get(depth) ?? 0;
          rows.set(depth, row + 1);
          return {
            ...node,
            position: { x: 120 + depth * 280, y: 160 + row * 150 },
          };
        }),
      };
    });
  }, [mutateDocument]);

  const onDuplicateNode = useCallback(
    (nodeId: string) => {
      const source = document.nodes.find((node) => node.id === nodeId);
      if (!source) return;
      const copy: WorkflowNode = {
        ...source,
        id: crypto.randomUUID(),
        name: `${source.name} copy`,
        position: { x: source.position.x + 60, y: source.position.y + 160 },
        config: { ...source.config },
      };
      mutateDocument((current) => ({
        ...current,
        nodes: [...current.nodes, copy],
      }));
      setConfigNodeId(copy.id);
    },
    [document.nodes, mutateDocument],
  );

  const descendantsOf = useCallback(
    (nodeId: string, branchOnly = false) => {
      const result = new Set<string>([nodeId]);
      const queue = [nodeId];
      while (queue.length > 0) {
        const current = queue.shift()!;
        for (const edge of document.edges.filter((e) => e.source === current)) {
          if (branchOnly && edge.sourceHandle === "out") continue;
          if (!result.has(edge.target)) {
            result.add(edge.target);
            queue.push(edge.target);
          }
        }
      }
      return result;
    },
    [document.edges],
  );

  const onMenuAction = useCallback(
    (action: NodeMenuAction, nodeId: string) => {
      const node = document.nodes.find((n) => n.id === nodeId);
      if (!node) return;
      if (action.startsWith("shape:")) {
        const shape = action.slice("shape:".length) as WorkflowNodeShape;
        mutateDocument(
          (current) => ({
            ...current,
            nodes: current.nodes.map((n) =>
              n.id === nodeId ? { ...n, shape } : n,
            ),
          }),
          "Step shape changed",
        );
        return;
      }
      switch (action) {
        case "open":
          setPanel(null);
          setConfigNodeId(nodeId);
          return;
        case "notes":
          setConfigNodeId(nodeId);
          setRailPanel("comments");
          return;
        case "selectBranch":
        case "selectFromHere": {
          const ids = descendantsOf(nodeId, action === "selectBranch");
          mutateDocument((current) => ({
            ...current,
            nodes: current.nodes.map((n) => ({
              ...n,
              selected: ids.has(n.id),
            })),
          }));
          return;
        }
        case "copy":
          setNodeClipboard([{ ...node, config: { ...node.config } }]);
          return;
        case "copyFromHere": {
          const ids = descendantsOf(nodeId);
          setNodeClipboard(
            document.nodes
              .filter((n) => ids.has(n.id))
              .map((n) => ({ ...n, config: { ...n.config } })),
          );
          return;
        }
        case "delete":
          if (stepStatus.isRunning && stepStatus.activeStepId === nodeId) return;
          deleteNodes([nodeId]);
          return;
        case "deleteFromHere":
          {
            const ids = descendantsOf(nodeId);
            if (stepStatus.isRunning && stepStatus.activeStepId && ids.has(stepStatus.activeStepId)) return;
            deleteNodes([...ids]);
          }
          return;
        case "formatFromHere":
          onAutoLayout();
          return;
      }
    },
    [
      deleteNodes,
      descendantsOf,
      document.nodes,
      mutateDocument,
      onAutoLayout,
      stepStatus.activeStepId,
      stepStatus.isRunning,
    ],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA)$/.test(target.tagName)) return;
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "v" &&
        nodeClipboard.length > 0
      ) {
        event.preventDefault();
        const idMap = new Map(
          nodeClipboard.map((node) => [node.id, crypto.randomUUID()]),
        );
        const copies = nodeClipboard.map((node) => ({
          ...node,
          id: idMap.get(node.id)!,
          name: `${node.name} copy`,
          position: { x: node.position.x + 40, y: node.position.y + 160 },
          config: { ...node.config },
        }));
        mutateDocument((current) => ({
          ...current,
          nodes: [...current.nodes, ...copies],
        }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mutateDocument, nodeClipboard]);

  const onOpenNode = useCallback((nodeId: string) => {
    setPanel(null);
    setConfigNodeId(nodeId);
  }, []);

  const onFocusStep = useCallback((nodeId: string) => {
    setLogFocusStepId(nodeId);
    setLogOpen(true);
  }, []);

  const onAddGroup = useCallback(
    (center: { x: number; y: number }) => {
      const size = { width: 360, height: 220 };
      mutateDocument(
        (current) => ({
          ...current,
          groups: [
            ...(current.groups ?? []),
            {
              id: crypto.randomUUID(),
              label: "",
              color: "oklch(0.769 0.188 70.08)",
              position: {
                x: Math.round(center.x - size.width / 2),
                y: Math.round(center.y - size.height / 2),
              },
              size,
            },
          ],
        }),
        "Group added",
      );
    },
    [mutateDocument],
  );

  const onUpdateGroup = useCallback(
    (groupId: string, patch: Partial<WorkflowGroup>) => {
      mutateDocument(
        (current) => ({
          ...current,
          groups: (current.groups ?? []).map((group) =>
            group.id === groupId ? { ...group, ...patch } : group,
          ),
        }),
        "Group edited",
      );
    },
    [mutateDocument],
  );

  const onDeleteGroup = useCallback(
    (groupId: string) => {
      mutateDocument(
        (current) => ({
          ...current,
          groups: (current.groups ?? []).filter(
            (group) => group.id !== groupId,
          ),
        }),
        "Group removed",
      );
    },
    [mutateDocument],
  );

  const onArrowStyleChange = useCallback(
    (style: WorkflowArrowStyle) => {
      mutateDocument(
        (current) => ({ ...current, arrowStyle: style }),
        "Arrow style changed",
      );
    },
    [mutateDocument],
  );

  const onGroupDragStop = useCallback(
    (groupId: string, position: { x: number; y: number }) => {
      mutateDocument(
        (current) => ({
          ...current,
          groups: (current.groups ?? []).map((group) =>
            group.id === groupId ? { ...group, position } : group,
          ),
        }),
        "Group moved",
      );
    },
    [mutateDocument],
  );

  const onInsertAfter = useCallback((nodeId: string) => {
    setPendingInsertAfter(nodeId);
    setPendingInsertPosition(null);
    setInsertOpen(true);
  }, []);

  const onAddFirst = useCallback(() => {
    setPendingInsertAfter(documentRef.current.nodes.at(-1)?.id ?? null);
    setPendingInsertPosition(null);
    setAddOpen(true);
  }, []);

  const onEdgesChange = useCallback(
    (changes: Array<{ type: string; id: string }>) => {
      const removals = changes.filter((change) => change.type === "remove");
      if (removals.length === 0) return;
      const ids = new Set(removals.map((change) => change.id));
      mutateDocument((current) => ({
        ...current,
        edges: current.edges.filter((edge) => !ids.has(edge.id)),
      }));
    },
    [mutateDocument],
  );

  const onConnect = useCallback(
    (connection: {
      source: string | null;
      target: string | null;
      sourceHandle: string | null;
    }) => {
      if (!connection.source || !connection.target) return;
      mutateDocument((current) => ({
        ...current,
        edges: [
          ...current.edges,
          {
            id: crypto.randomUUID(),
            source: connection.source!,
            target: connection.target!,
            sourceHandle: (connection.sourceHandle === "branch" ||
            connection.sourceHandle === "none"
              ? connection.sourceHandle
              : "out") as WorkflowEdge["sourceHandle"],
            label: "",
          },
        ],
      }));
    },
    [mutateDocument],
  );

  const updateNode = (nodeId: string, patch: Partial<WorkflowNode>) => {
    mutateDocument((current) => ({
      ...current,
      nodes: current.nodes.map((node) =>
        node.id === nodeId ? { ...node, ...patch } : node,
      ),
    }));
  };

  const globalSettings = document.settings;

  return (
    <div className="flex h-dvh min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b bg-background px-4 py-2.5">
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href={localizedHref(routes.workflows, locale)} />}
        >
          <ArrowLeftIcon className="size-4" /> Workflows list
        </Button>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label={tA11y("openMainMenu")}
                aria-expanded={mainMenuOpen}
              />
            }
            onClick={() => setMainMenuOpen((value) => !value)}
          >
            <PanelLeftIcon className="size-4" />
          </TooltipTrigger>
          <TooltipContent>Open main menu</TooltipContent>
        </Tooltip>
        <div className="mx-1 h-5 w-px bg-border" />
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setStatus("idle");
            }}
            aria-label={tA11y("workflowName")}
            className="max-w-md min-w-0 rounded-md border border-transparent bg-transparent px-2 py-1 text-center text-sm font-medium hover:border-border focus:border-ring focus:outline-none"
          />
          <span className="text-xs text-muted-foreground">✎</span>
        </div>
        {collaboration.collaborators.length > 0 ? (
          <div
            className="flex items-center gap-1"
            aria-label={tA11y("otherPeopleEditing")}
          >
            {collaboration.collaborators.map((person) => (
              <span
                key={person.memberId}
                title={`${person.name}${person.focused ? ` editing ${person.focused.name}` : " viewing"}`}
                className="rounded-full border bg-primary/5 px-2 py-0.5 text-[10px] font-medium text-primary"
              >
                {person.name}
              </span>
            ))}
          </div>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
            {builderMode === "advanced"
              ? "Advanced builder"
              : "Standard builder"}
            <ChevronDownIcon className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setBuilderMode("advanced")}>
              Advanced builder
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setBuilderMode("standard")}>
              Standard builder
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setShowAutosave(true)}>
              Auto save options
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label={tA11y("recentChanges")}
                onClick={() => setRecentOpen((value) => !value)}
              />
            }
          >
            <HistoryIcon className="size-4" />
          </TooltipTrigger>
          <TooltipContent>Recent changes</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label={tA11y("undo")}
                disabled={!history.canUndo}
                onClick={() => applyHistoryEntry(history.index - 1)}
              />
            }
          >
            <Undo2Icon className="size-4" />
          </TooltipTrigger>
          <TooltipContent>Undo ⌘Z</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label={tA11y("redo")}
                disabled={!history.canRedo}
                onClick={() => applyHistoryEntry(history.index + 1)}
              />
            }
          >
            <Redo2Icon className="size-4" />
          </TooltipTrigger>
          <TooltipContent>Redo ⌘⇧Z</TooltipContent>
        </Tooltip>
        <Button variant="outline" size="sm" onClick={() => setShowTest(true)}>
          Test workflow
        </Button>
        {workflowStatus === "draft" && !needsReview ? (
          <Button
            variant="outline"
            size="sm"
            disabled={submitForReview.isPending}
            onClick={() => {
              if (dirty) {
                void save().then((saved) => {
                  if (saved) submitForReview.mutate();
                });
              } else {
                submitForReview.mutate();
              }
            }}
          >
            {submitForReview.isPending ? "Sending…" : "Send to review"}
          </Button>
        ) : null}
        {workflowStatus === "draft" && needsReview ? (
          <span className="rounded-md border bg-amber-500/10 px-2 py-1 text-xs text-warning-text">
            Needs review
          </span>
        ) : null}
        <div className="flex items-center gap-2 rounded-md border px-2 py-1 text-xs">
          <span
            className={cn(
              workflowStatus === "published"
                ? "text-muted-foreground"
                : "font-medium",
            )}
          >
            Draft
          </span>
          <Switch
            checked={workflowStatus === "published"}
            disabled={
              publish.isPending ||
              unpublish.isPending ||
              (workflowStatus !== "published" && publishErrors.length > 0)
            }
            onCheckedChange={(checked) => setPublished(checked === true)}
            aria-label={tA11y("workflowPublishState")}
          />
          <span
            className={cn(
              workflowStatus === "published"
                ? "font-medium"
                : "text-muted-foreground",
            )}
          >
            Publish
          </span>
        </div>
        <Button
          size="sm"
          disabled={!dirty || status === "saving"}
          aria-live="polite"
          onClick={() => void save()}
        >
          {status === "saving" ? (
            t("builder.saveState.saving")
          ) : status === "saved" ? (
            <>
              <CheckIcon className="size-4" /> {t("builder.saveState.saved")}
            </>
          ) : status === "error" ? (
            t("builder.saveState.failed")
          ) : (
            <>
              <SaveIcon className="size-4" />
              {dirty
                ? t("builder.saveState.unsaved")
                : t("builder.saveState.save")}
            </>
          )}
        </Button>
      </div>

      {preflightIssues.length > 0 ? (
        <section
          aria-label={t("builder.preflight.title")}
          className="max-h-36 shrink-0 overflow-y-auto border-b bg-muted/30 px-4 py-2"
        >
          <p className="mb-1 text-sm font-medium">
            {t("builder.preflight.summary", {
              errors: publishErrors.length,
              warnings: preflightIssues.length - publishErrors.length,
            })}
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {preflightIssues.map((issue, index) => {
              const label = [issue.nodeName, issue.field]
                .filter(Boolean)
                .join(" · ");
              const message = t(`builder.preflight.issue.${issue.code}`);
              return (
                <li key={`${issue.code}-${issue.nodeId ?? "graph"}-${index}`}>
                  {issue.nodeId ? (
                    <button
                      type="button"
                      className="underline-offset-2 hover:text-foreground hover:underline"
                      onClick={() => {
                        setPanel(null);
                        setConfigNodeId(issue.nodeId);
                      }}
                    >
                      {label ? `${label}: ` : ""}
                      {message}
                    </button>
                  ) : (
                    <span>{message}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div className="flex shrink-0 border-b bg-background px-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="rounded-none">
            <TabsTrigger value="builder">Builder</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
            <TabsTrigger value="enrollments">Enrollment history</TabsTrigger>
            <TabsTrigger value="logs">Execution logs</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="ml-auto flex items-center gap-3 self-center">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground"
                />
              }
            >
              Workflow settings
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 p-3">
              <p className="mb-2 text-xs font-semibold text-muted-foreground">
                Global settings
              </p>
              <GlobalSwitch
                label="Email notification"
                checked={globalSettings.emailNotification}
                onChange={(value) =>
                  mutateDocument((current) => ({
                    ...current,
                    settings: { ...current.settings, emailNotification: value },
                  }))
                }
              />
              <GlobalSwitch
                label="Auto save"
                checked={globalSettings.autoSave}
                onChange={(value) =>
                  mutateDocument((current) => ({
                    ...current,
                    settings: { ...current.settings, autoSave: value },
                  }))
                }
              />
              <GlobalSwitch
                label="Pause workflow"
                checked={globalWorkflowSettings.pauseWorkflow}
                onChange={(value) =>
                  mutateDocument((current) => ({
                    ...current,
                    settings: { ...current.settings, paused: value },
                  }))
                }
              />
              <GlobalSwitch
                label="Workflow AI"
                checked={globalSettings.workflowAi}
                onChange={(value) =>
                  mutateDocument((current) => ({
                    ...current,
                    settings: { ...current.settings, workflowAi: value },
                  }))
                }
              />
            </DropdownMenuContent>
          </DropdownMenu>
          {error ? (
            <span className="text-xs text-destructive" role="alert">
              {error}
            </span>
          ) : null}
        </div>
      </div>

      {collaboration.conflict || collaboration.stale ? (
        <div
          className="flex flex-wrap items-center gap-3 border-b bg-amber-500/10 px-4 py-2 text-xs"
          role="status"
        >
          <span className="font-medium text-warning-text">
            {collaboration.conflict
              ? "This workflow was updated elsewhere. Your local changes were not overwritten."
              : "Updated elsewhere — refresh to see the latest version."}
          </span>
          <div className="ml-auto flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={reloading}
              onClick={() => void reloadRemote()}
            >
              {reloading ? "Reloading…" : "Reload remote"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                collaboration.clearConflict();
                collaboration.clearStale();
              }}
            >
              Keep editing locally
            </Button>
          </div>
          {reloadError ? (
            <p className="w-full text-xs text-destructive" role="alert">
              {reloadError}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex h-full min-h-0 w-full flex-1">
        {tab === "builder" ? (
          <>
            <div className="flex w-12 shrink-0 flex-col items-center gap-1 border-r bg-background py-2">
              {RAIL_ITEMS.map((item) => (
                <Tooltip key={item.hint}>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={item.label}
                        data-hint={item.hint}
                        className={cn(
                          "size-9",
                          railPanel === item.panel &&
                            "bg-primary/10 text-primary",
                        )}
                      />
                    }
                    onClick={() => {
                      if (item.panel === "sticky") {
                        setStickyVisible((value) => !value);
                        setRailPanel(null);
                        return;
                      }
                      setRailPanel((current) =>
                        current === item.panel ? null : item.panel,
                      );
                    }}
                  >
                    <item.icon className="size-4" />
                  </TooltipTrigger>
                  <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
              ))}
            </div>
            <div className="relative h-full min-h-0 w-full min-w-0 flex-1">
              <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
                <AddMenu
                  onChoose={openPanel}
                  open={addOpen}
                  onOpenChange={setAddOpen}
                />
              </div>

              {builderMode === "advanced" ? (
                <div
                  className="absolute inset-x-0 top-0"
                  style={{
                    bottom: logOpen ? "22rem" : "2.75rem",
                  }}
                >
                  <WorkflowCanvas
                    nodes={document.nodes}
                    edges={document.edges}
                    onNodesChange={onNodesChange}
                    onEdgesChange={onEdgesChange}
                    onConnect={onConnect}
                    onNodeDragStop={onNodeDragStop}
                    onOpenNode={onOpenNode}
                    onInsertAfter={onInsertAfter}
                    onDeleteNode={onDeleteNode}
                    onMenuAction={onMenuAction}
                    collaboratorsByNode={collaboration.collaboratorsByNode}
                    runStatusByStep={stepStatus.statusByStep}
                    runErrorByStep={stepStatus.errorByStep}
                    activeStepId={stepStatus.activeStepId}
                    retryableStepId={stepStatus.latestFailure?.stepId}
                    isRunRunning={stepStatus.isRunning}
                    isRetrying={retryRun.isPending}
                    onRetryStep={onRetryFailedStep}
                    groups={document.groups ?? []}
                    onAddGroup={onAddGroup}
                    onUpdateGroup={onUpdateGroup}
                    onDeleteGroup={onDeleteGroup}
                    onGroupDragStop={onGroupDragStop}
                    onFocusStep={onFocusStep}
                    arrowStyle={document.arrowStyle ?? "curved"}
                    onArrowStyleChange={onArrowStyleChange}
                    onAutoLayout={onAutoLayout}
                    onAddFirst={onAddFirst}
                    stickyNotes={document.stickyNotes}
                    stickyVisible={stickyVisible}
                    onToggleSticky={() => setStickyVisible((value) => !value)}
                    onAddSticky={(color) => {
                      mutateDocument((current) => ({
                        ...current,
                        stickyNotes: [
                          ...current.stickyNotes,
                          {
                            id: crypto.randomUUID(),
                            color,
                            text: "",
                            position: {
                              x: 280 + current.stickyNotes.length * 40,
                              y: 140 + current.stickyNotes.length * 40,
                            },
                          },
                        ],
                      }));
                      setStickyVisible(true);
                    }}
                    onUpdateSticky={(noteId, patch) =>
                      mutateDocument((current) => ({
                        ...current,
                        stickyNotes: current.stickyNotes.map((note) =>
                          note.id === noteId
                            ? ({ ...note, ...patch } as typeof note)
                            : note,
                        ),
                      }))
                    }
                    onDeleteSticky={(noteId) =>
                      mutateDocument((current) => ({
                        ...current,
                        stickyNotes: current.stickyNotes.filter(
                          (note) => note.id !== noteId,
                        ),
                      }))
                    }
                  />
                </div>
              ) : (
                <StandardBuilder
                  nodes={document.nodes}
                  edges={document.edges}
                  runStatusByStep={stepStatus.statusByStep}
                  activeStepId={stepStatus.activeStepId}
                  onOpenNode={onOpenNode}
                  onDeleteNode={onDeleteNode}
                  onDuplicateNode={onDuplicateNode}
                  onInsertAfter={onInsertAfter}
                  onAddFirst={onAddFirst}
                  stickyNotes={document.stickyNotes}
                  stickyVisible={stickyVisible}
                  onToggleSticky={() => setStickyVisible((value) => !value)}
                  onAddSticky={(color) => {
                    mutateDocument((current) => ({
                      ...current,
                      stickyNotes: [
                        ...current.stickyNotes,
                        {
                          id: crypto.randomUUID(),
                          color,
                          text: "",
                          position: {
                            x: 160 + current.stickyNotes.length * 40,
                            y: 120 + current.stickyNotes.length * 40,
                          },
                        },
                      ],
                    }));
                    setStickyVisible(true);
                  }}
                  onUpdateSticky={(noteId, patch) =>
                    mutateDocument((current) => ({
                      ...current,
                      stickyNotes: current.stickyNotes.map((note) =>
                        note.id === noteId
                          ? ({ ...note, ...patch } as typeof note)
                          : note,
                      ),
                    }))
                  }
                  onDeleteSticky={(noteId) =>
                    mutateDocument((current) => ({
                      ...current,
                      stickyNotes: current.stickyNotes.filter(
                        (note) => note.id !== noteId,
                      ),
                    }))
                  }
                />
              )}
              {builderMode === "advanced" ? (
                <div className="absolute inset-x-0 bottom-0 z-20">
                  <RunLogPanel
                    runId={stepStatus.latestRunId}
                    entries={stepStatus.latestRunLogs}
                  isRunning={stepStatus.isRunning}
                  onStop={onStopRun}
                  isRetrying={retryRun.isPending}
                  isStopping={stopRun.isPending}
                    focusedStepId={logFocusStepId}
                    onFocusStep={setLogFocusStepId}
                    onOpenStep={onOpenNode}
                    onRetry={onRetryRun}
                    open={logOpen}
                    onOpenChange={setLogOpen}
                  />
                </div>
              ) : null}
              {insertOpen ? (
                <div className="absolute top-14 right-3 z-20">
                  <AddMenu
                    label="Insert step"
                    open={insertOpen}
                    onOpenChange={setInsertOpen}
                    onChoose={openPanel}
                  />
                </div>
              ) : null}
            </div>
            {recentOpen ? (
              <RecentChangesPanel
                entries={history.entries}
                index={history.index}
                onClose={() => setRecentOpen(false)}
                onJump={applyHistoryEntry}
              />
            ) : null}
            {railPanel ? (
              <RailPanel
                panel={railPanel}
                workflowId={id}
                workflowName={name}
                document={document}
                revision={revision}
                dirty={dirty}
                onClose={() => setRailPanel(null)}
                onDocumentChange={(next) => {
                  setDocument(next);
                  setStatus("idle");
                }}
                onSelectNode={(nodeId) => {
                  setRailPanel(null);
                  setConfigNodeId(nodeId);
                }}
                runtimeErrors={stepStatus.runtimeErrors}
                onOpenLogs={() => {
                  setRailPanel(null);
                  setTab("logs");
                }}
              />
            ) : null}
            {panel ? (
              <AddPanel
                mode={panel}
                onSelect={(selection) =>
                  addNode(selection.kind, selection.type)
                }
                onClose={() => setPanel(null)}
              />
            ) : null}
            {selectedNode ? (
              <NodeConfigPanel
                node={selectedNode}
                webhookUrl={detail.webhookUrl}
                onConfigChange={(patch) =>
                  updateNode(selectedNode.id, {
                    config: { ...selectedNode.config, ...patch },
                  })
                }
                onNameChange={(nodeName) =>
                  updateNode(selectedNode.id, { name: nodeName })
                }
                onColorChange={(color) =>
                  updateNode(selectedNode.id, { color })
                }
                onTimeoutChange={(timeoutMs) =>
                  updateNode(selectedNode.id, { timeoutMs })
                }
                onSave={() => setConfigNodeId(null)}
                onClose={() => setConfigNodeId(null)}
              />
            ) : null}
          </>
        ) : null}

        {tab === "settings" ? (
          <div className="min-w-0 flex-1 overflow-y-auto">
            <WorkflowSettingsTab
              document={document}
              onChange={(settings) =>
                mutateDocument((current) => ({ ...current, settings }))
              }
            />
          </div>
        ) : null}
        {tab === "enrollments" ? (
          <div className="min-w-0 flex-1 overflow-y-auto">
            <EnrollmentHistoryTab workflowId={id} />
          </div>
        ) : null}
        {tab === "logs" ? (
          <div className="min-w-0 flex-1 overflow-y-auto">
            <ExecutionLogsTab workflowId={id} />
          </div>
        ) : null}
      </div>

      <Dialog open={showAutosave} onOpenChange={setShowAutosave}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Auto save</DialogTitle>
            <DialogDescription>
              Keep every change saved automatically, or save manually when
              you&apos;re ready.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Button
              variant="outline"
              onClick={() => {
                mutateDocument((current) => ({
                  ...current,
                  settings: { ...current.settings, autoSave: false },
                }));
                try {
                  window.sessionStorage.setItem("workflow-autosave-intro", "1");
                } catch {
                  // Storage may be unavailable; the choice still applies here.
                }
                setShowAutosave(false);
              }}
            >
              Continue with Manual Save
            </Button>
            <Button
              onClick={() => {
                mutateDocument((current) => ({
                  ...current,
                  settings: { ...current.settings, autoSave: true },
                }));
                try {
                  window.sessionStorage.setItem("workflow-autosave-intro", "1");
                } catch {
                  // Storage may be unavailable; the choice still applies here.
                }
                setShowAutosave(false);
              }}
            >
              <SparklesIcon className="size-4" /> Enable auto save now
            </Button>
          </div>
          <DialogFooter />
        </DialogContent>
      </Dialog>

      {showTest ? (
        <div className="absolute inset-x-0 top-16 z-30 mx-auto max-w-2xl">
          <Card className="shadow-lg">
            <TestWorkflowDialog
              workflowId={id}
              document={document}
              open={showTest}
              onOpenChange={setShowTest}
            />
          </Card>
        </div>
      ) : null}

      {mainMenuOpen ? (
        <div
          className="fixed inset-0 z-50 flex"
          role="dialog"
          aria-label={tA11y("mainMenu")}
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a"))
              setMainMenuOpen(false);
          }}
        >
          <button
            type="button"
            aria-label={tA11y("closeMainMenu")}
            className="absolute inset-0 bg-black/50"
            onClick={() => setMainMenuOpen(false)}
          />
          <div className="relative z-10 h-full shadow-xl">
            <SidebarProvider defaultOpen>
              <AppSidebar variant="inset" />
            </SidebarProvider>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function GlobalSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <Field>
        <FieldLabel>{label}</FieldLabel>
      </Field>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}
