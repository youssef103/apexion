"use client";

import { useLocale } from "next-intl";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  workflowPreflightIssues,
  type WorkflowDocument,
  type WorkflowArrowStyle,
  type WorkflowGroup,
  type WorkflowNodeShape,
  type WorkflowEdge,
  type WorkflowNode,
  type WorkflowNodeKind,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { useCollaboration } from "@/features/workflows/hooks/use-collaboration";
import {
  createWorkflowBaseline,
  isWorkflowDirty,
} from "@/features/workflows/lib/dirty-state";
import { useHistory } from "@/features/workflows/hooks/use-history";
import { useWorkflowStepStatus } from "@/features/workflows/hooks/use-workflow-step-status";
import { useWorkflowStepStats } from "@/features/workflows/hooks/use-workflow-step-stats";
import { buildStepInfo } from "@/features/workflows/lib/step-info";
import { shouldGuardWorkflowNavigation } from "@/features/workflows/lib/workflow-navigation-guard";
import type {
  NodeMenuAction,
  PanelMode,
  RailPanelId,
} from "@/features/workflows/lib/builder-types";
import {
  nodeLabel,
  defaultConfig,
} from "@/features/workflows/lib/builder-config";

export function useWorkflowBuilder({ id }: { id: string }) {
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
  // Whether anyone in the workspace has answered the autosave intro is kept
  // with the workspace's workflow settings, so it follows people across devices.
  const [showAutosave, setShowAutosave] = useState(
    !globalWorkflowSettings.autosaveIntroSeen,
  );
  const markAutosaveIntroSeen = useCallback(() => {
    queryClient.setQueryData(
      orpc.workflows.globalSettingsGet.queryOptions().queryKey,
      (current: typeof globalWorkflowSettings | undefined) =>
        current ? { ...current, autosaveIntroSeen: true } : current,
    );
    void client.workflows
      .globalSettingsUpdate({ autosaveIntroSeen: true })
      .catch(() => undefined);
  }, [queryClient]);
  const [error, setError] = useState<string | null>(null);
  const [recentOpen, setRecentOpen] = useState(false);
  const history = useHistory({ document, name });
  const preflightIssues = useMemo(
    () => workflowPreflightIssues(document),
    [document],
  );
  const stepStats = useWorkflowStepStats(id);
  const stepInfoByNode = useMemo(
    () => buildStepInfo(stepStats.data?.steps, preflightIssues),
    [stepStats.data, preflightIssues],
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
    onError: (err: Error) =>
      setError(err.message || "Couldn't send for review."),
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
          if (stepStatus.isRunning && stepStatus.activeStepId === nodeId)
            return;
          deleteNodes([nodeId]);
          return;
        case "deleteFromHere":
          {
            const ids = descendantsOf(nodeId);
            if (
              stepStatus.isRunning &&
              stepStatus.activeStepId &&
              ids.has(stepStatus.activeStepId)
            )
              return;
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

  return {
    tA11y,
    locale,
    t,
    detail,
    globalWorkflowSettings,
    tab,
    setTab,
    logOpen,
    setLogOpen,
    stepStatus,
    stepInfoByNode,
    retryRun,
    stopRun,
    onRetryRun,
    onStopRun,
    onRetryFailedStep,
    document,
    setDocument,
    revision,
    name,
    setName,
    workflowStatus,
    needsReview,
    dirty,
    status,
    setStatus,
    panel,
    setPanel,
    setConfigNodeId,
    addOpen,
    setAddOpen,
    insertOpen,
    setInsertOpen,
    builderMode,
    setBuilderMode,
    railPanel,
    setRailPanel,
    stickyVisible,
    setStickyVisible,
    logFocusStepId,
    setLogFocusStepId,
    mainMenuOpen,
    setMainMenuOpen,
    reloading,
    reloadError,
    showTest,
    setShowTest,
    showAutosave,
    markAutosaveIntroSeen,
    setShowAutosave,
    error,
    recentOpen,
    setRecentOpen,
    history,
    preflightIssues,
    publishErrors,
    applyHistoryEntry,
    selectedNode,
    collaboration,
    reloadRemote,
    save,
    publish,
    unpublish,
    submitForReview,
    setPublished,
    mutateDocument,
    openPanel,
    addNode,
    onDeleteNode,
    onNodesChange,
    onNodeDragStop,
    onAutoLayout,
    onDuplicateNode,
    onMenuAction,
    onOpenNode,
    onFocusStep,
    onAddGroup,
    onUpdateGroup,
    onDeleteGroup,
    onArrowStyleChange,
    onGroupDragStop,
    onInsertAfter,
    onAddFirst,
    onEdgesChange,
    onConnect,
    updateNode,
    globalSettings,
    id,
  };
}
