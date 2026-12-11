"use client";

import {
  Button,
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
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  HistoryIcon,
  Redo2Icon,
  Undo2Icon,
  PanelLeftIcon,
  SaveIcon,
  SparklesIcon,
} from "lucide-react";
import Link from "next/link";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { localizedHref } from "@/i18n/links";
import { AddMenu, AddPanel, NodeConfigPanel } from "./builder-panels";
import { StandardBuilder } from "./standard-builder";
import { RailPanel } from "./rail-panels";
import { RecentChangesPanel } from "./recent-changes";
import { RunLogPanel } from "./run-log-panel";
import {
  EnrollmentHistoryTab,
  ExecutionLogsTab,
  WorkflowSettingsTab,
} from "./builder-tabs";
import { WorkflowCanvas } from "./workflow-canvas";
import { RAIL_ITEMS } from "./workflow-builder-shared";
import { GlobalSwitch } from "./workflow-switch";
import type { useWorkflowBuilder } from "@/features/workflows/hooks/use-workflow-builder";

export function WorkflowBuilderHeader({
  ctx,
}: {
  ctx: ReturnType<typeof useWorkflowBuilder>;
}) {
  const {
    tA11y,
    locale,
    t,
    name,
    setName,
    workflowStatus,
    needsReview,
    dirty,
    status,
    setStatus,
    builderMode,
    setBuilderMode,
    mainMenuOpen,
    setMainMenuOpen,
    setShowTest,
    setShowAutosave,
    setRecentOpen,
    history,
    publishErrors,
    applyHistoryEntry,
    collaboration,
    save,
    publish,
    unpublish,
    submitForReview,
    setPublished,
  } = ctx;
  return (
    <>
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
        <div
          className="flex items-center gap-2 rounded-md border px-2 py-1 text-xs"
          title={t("builder.publishToggleHint")}
        >
          <span
            className={cn(
              "flex items-center gap-1.5 font-medium",
              workflowStatus === "published"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-full",
                workflowStatus === "published"
                  ? "bg-emerald-500"
                  : "bg-muted-foreground/50",
              )}
            />
            {workflowStatus === "published"
              ? t("builder.statusPublished")
              : t("builder.statusDraft")}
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
    </>
  );
}

export function WorkflowPreflightBanner({
  ctx,
}: {
  ctx: ReturnType<typeof useWorkflowBuilder>;
}) {
  const { t, setPanel, setConfigNodeId, preflightIssues, publishErrors } = ctx;
  return (
    <>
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
    </>
  );
}

export function WorkflowBuilderTabs({
  ctx,
}: {
  ctx: ReturnType<typeof useWorkflowBuilder>;
}) {
  const {
    globalWorkflowSettings,
    tab,
    setTab,
    error,
    mutateDocument,
    globalSettings,
  } = ctx;
  return (
    <>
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
    </>
  );
}

export function WorkflowConflictBanner({
  ctx,
}: {
  ctx: ReturnType<typeof useWorkflowBuilder>;
}) {
  const { reloading, reloadError, collaboration, reloadRemote } = ctx;
  return (
    <>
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
    </>
  );
}

export function WorkflowBuilderBody({
  ctx,
}: {
  ctx: ReturnType<typeof useWorkflowBuilder>;
}) {
  const {
    detail,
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
    dirty,
    setStatus,
    panel,
    setPanel,
    setConfigNodeId,
    addOpen,
    setAddOpen,
    insertOpen,
    setInsertOpen,
    builderMode,
    railPanel,
    setRailPanel,
    stickyVisible,
    setStickyVisible,
    logFocusStepId,
    setLogFocusStepId,
    recentOpen,
    setRecentOpen,
    history,
    applyHistoryEntry,
    selectedNode,
    collaboration,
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
    id,
  } = ctx;
  return (
    <>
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
                    stepInfoByNode={stepInfoByNode}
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
                  stepInfoByNode={stepInfoByNode}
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
    </>
  );
}

export function WorkflowAutosaveDialog({
  ctx,
}: {
  ctx: ReturnType<typeof useWorkflowBuilder>;
}) {
  const { showAutosave, setShowAutosave, mutateDocument, markAutosaveIntroSeen } =
    ctx;
  return (
    <>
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
                markAutosaveIntroSeen();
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
                markAutosaveIntroSeen();
                setShowAutosave(false);
              }}
            >
              <SparklesIcon className="size-4" /> Enable auto save now
            </Button>
          </div>
          <DialogFooter />
        </DialogContent>
      </Dialog>
    </>
  );
}
