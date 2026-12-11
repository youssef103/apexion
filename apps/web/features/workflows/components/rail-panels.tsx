"use client";

import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Badge,
  Button,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@systemcraft/design-system/components";
import {
  ChevronRightIcon,
  EyeOffIcon,
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Component, Suspense, useMemo, useState, type ReactNode } from "react";
import {
  CONDITION_FIELDS,
  catalogItemForKind,
  type WorkflowDocument,
  type WorkflowVersion,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { workflowBuilderRoute } from "@/lib/routes";
import { RichTextEditor } from "@/components/ui/rich-text/rich-text-editor";
import { richTextPreview } from "@/lib/rich-text/rich-text";
import { cn } from "@/lib/utils";
import { useWorkflowStepStats } from "@/features/workflows/hooks/use-workflow-step-stats";
import type { RailPanelId } from "@/features/workflows/lib/builder-types";

const STICKY_COLORS = [
  "#fef3c7",
  "#bfdbfe",
  "#bbf7d0",
  "#fecaca",
  "#e0e7ff",
  "#f3e8ff",
  "#cffafe",
  "#fef9c3",
  "#fce7f3",
  "#e5e7eb",
];

function PanelShell({
  title,
  subtitle,
  onClose,
  children,
  actions,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const tA11y = useTranslations("a11y");
  return (
    <aside
      className="flex h-full w-[min(380px,80vw)] shrink-0 flex-col border-l bg-background shadow-sm"
      aria-label={title}
    >
      <div className="flex items-start gap-2 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{title}</h2>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
        {actions}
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
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
    </aside>
  );
}

export type RailPanelsProps = {
  panel: RailPanelId;
  workflowId: string;
  workflowName: string;
  document: WorkflowDocument;
  revision: number;
  dirty: boolean;
  onClose: () => void;
  onDocumentChange: (document: WorkflowDocument) => void;
  onSelectNode: (id: string) => void;
  onOpenLogs: () => void;
  runtimeErrors?: Array<{ stepId: string; stepName: string; message: string }>;
};

/** Keeps a failing side panel from taking the whole builder down. */
class PanelErrorBoundary extends Component<
  { children: ReactNode; onClose: () => void; resetKey: string },
  { failed: boolean; key: string }
> {
  state = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(
    props: { resetKey: string },
    state: { failed: boolean; key: string },
  ) {
    return props.resetKey === state.key
      ? null
      : { failed: false, key: props.resetKey };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <PanelShell title="Something went wrong" onClose={this.props.onClose}>
        <p className="text-sm text-muted-foreground">
          This panel couldn&apos;t load. Your workflow is unaffected.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-3"
          onClick={() => this.setState({ failed: false })}
        >
          Try again
        </Button>
      </PanelShell>
    );
  }
}

export function RailPanel(props: RailPanelsProps) {
  return (
    <PanelErrorBoundary onClose={props.onClose} resetKey={props.panel}>
      <Suspense
        fallback={
          <PanelShell title="Loading…" onClose={props.onClose}>
            <p className="text-sm text-muted-foreground">Loading…</p>
          </PanelShell>
        }
      >
        <RailPanelContent {...props} />
      </Suspense>
    </PanelErrorBoundary>
  );
}

function RailPanelContent(props: RailPanelsProps) {
  switch (props.panel) {
    case "comments":
      return <NotesPanel {...props} />;
    case "error":
      return <ErrorsPanel {...props} />;
    case "stats":
      return <StatsPanel {...props} />;
    case "sticky":
      return <StickyPanel {...props} />;
    case "switcher":
      return <SwitcherPanel {...props} />;
    case "search":
      return <FindReplacePanel {...props} />;
    case "history":
      return <HistoryPanel {...props} />;
    case "ai":
      return <AiPanel {...props} />;
  }
}

const NOTE_MAX = 5000;

function NotesPanel({
  document,
  onDocumentChange,
  onClose,
  onSelectNode,
}: RailPanelsProps) {
  const tA11y = useTranslations("a11y");
  const notes = document.notes;
  const [draft, setDraft] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const setActionNote = (body: string) => {
    if (!target) return;
    const actionNotes = [
      ...notes.actionNotes.filter((n) => n.nodeId !== target),
      { nodeId: target, body, createdAt: new Date().toISOString() },
    ];
    onDocumentChange({ ...document, notes: { ...notes, actionNotes } });
  };
  const setWorkflowNote = (workflowNote: string) =>
    onDocumentChange({ ...document, notes: { ...notes, workflowNote } });
  return (
    <PanelShell
      title="Notes"
      subtitle="Add or review comments for workflow and actions."
      onClose={onClose}
    >
      <Accordion defaultValue={["workflow"]}>
        <AccordionItem value="workflow">
          <AccordionTrigger>Workflow note</AccordionTrigger>
          <AccordionContent>
            <RichTextEditor
              ai="note"
              value={notes.workflowNote}
              onChange={setWorkflowNote}
              ariaLabel={tA11y("workflowNote")}
              minHeight="7rem"
              maxHtmlLength={NOTE_MAX}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Workflow note will be saved when workflow is saved
            </p>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="actions">
          <AccordionTrigger>Action notes</AccordionTrigger>
          <AccordionContent>
            {notes.actionNotes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No action notes</p>
            ) : (
              <div className="space-y-2">
                {notes.actionNotes.map((note) => {
                  const node = document.nodes.find((n) => n.id === note.nodeId);
                  return (
                    <button
                      key={note.nodeId}
                      type="button"
                      onClick={() => onSelectNode(note.nodeId)}
                      className="w-full rounded-md border p-2 text-left text-xs hover:bg-muted"
                    >
                      <span className="font-medium">
                        {node?.name ?? note.nodeId}
                      </span>
                      <p className="mt-0.5 line-clamp-2 text-muted-foreground">
                        {richTextPreview(note.body, 200)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
            <Field>
              <p className="mt-3 text-xs font-medium">Note for an action</p>
              <Select
                value={target ?? ""}
                onValueChange={(value) => {
                  setTarget(value || null);
                  setDraft("");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select an action" />
                </SelectTrigger>
                <SelectContent>
                  {document.nodes
                    .filter((n) => n.type === "action")
                    .map((n) => (
                      <SelectItem key={n.id} value={n.id}>
                        {n.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </Field>
            {target ? (
              <div className="mt-2">
                <RichTextEditor
                  ai="note"
                  value={draft}
                  onChange={setDraft}
                  ariaLabel={tA11y("actionNote")}
                  minHeight="5rem"
                  maxHtmlLength={NOTE_MAX}
                />
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    setActionNote(draft);
                    setDraft("");
                  }}
                >
                  Add note
                </Button>
              </div>
            ) : null}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </PanelShell>
  );
}

function ErrorsPanel({
  document,
  onClose,
  onSelectNode,
  runtimeErrors = [],
}: RailPanelsProps) {
  const tA11y = useTranslations("a11y");
  const errors = useMemo(() => {
    const list: { nodeId: string; message: string }[] = [];
    if (!document.nodes.some((n) => n.type === "trigger")) {
      list.push({
        nodeId: "",
        message: "Add a trigger to start this workflow.",
      });
    }
    for (const node of document.nodes) {
      if (!node.name.trim())
        list.push({ nodeId: node.id, message: "This step needs a name." });
      if (node.kind === "ifElse") {
        const branches = Array.isArray(node.config["branches"])
          ? node.config["branches"]
          : [];
        if (branches.length === 0)
          list.push({ nodeId: node.id, message: "Condition has no branches." });
      }
      if (node.kind === "contactAddTag" || node.kind === "contactTag") {
        const tags = node.config["tags"];
        if (!Array.isArray(tags) || tags.length === 0)
          list.push({ nodeId: node.id, message: "Choose at least one tag." });
      }
      const outgoing = document.edges.filter(
        (e) => e.source === node.id,
      ).length;
      if (
        outgoing === 0 &&
        node !== document.nodes[document.nodes.length - 1]
      ) {
        list.push({ nodeId: node.id, message: "This step has no next step." });
      }
    }
    return list;
  }, [document]);
  const allErrors = [
    ...errors,
    ...runtimeErrors.map((error) => ({
      nodeId: error.stepId,
      message: `${error.stepName}: ${error.message}`,
    })),
  ];
  return (
    <PanelShell
      title={`${allErrors.length} Errors`}
      onClose={onClose}
      actions={
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={tA11y("hideErrors")}
        >
          <EyeOffIcon className="size-3.5" />
        </Button>
      }
    >
      {allErrors.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
            <svg
              viewBox="0 0 24 24"
              className="size-8"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="12" cy="12" r="9" />
              <path
                d="m8 12 3 3 5-6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <p className="font-medium">Zero errors</p>
          <p className="text-sm text-muted-foreground">
            You are all good to go
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {allErrors.map((error, index) => (
            <button
              key={`${error.nodeId}-${index}`}
              type="button"
              onClick={() => error.nodeId && onSelectNode(error.nodeId)}
              className="flex w-full items-center gap-2 rounded-md border p-3 text-left text-sm hover:bg-muted"
            >
              <span className="text-destructive">●</span>
              {error.message}
              <ChevronRightIcon className="ml-auto size-3.5 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}
    </PanelShell>
  );
}

function StatsPanel({
  workflowId,
  document,
  onClose,
  onOpenLogs,
}: RailPanelsProps) {
  const stats = useWorkflowStepStats(workflowId);
  const byStep = new Map(stats.data?.steps.map((step) => [step.stepId, step]));
  const days = stats.data?.days ?? 7;
  return (
    <PanelShell
      title="Stats view"
      subtitle={`Runs and failures per step, last ${days} days.`}
      onClose={onClose}
    >
      {stats.isError ? (
        <p className="mb-3 text-xs text-destructive">
          Couldn&apos;t load stats.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void stats.refetch()}
          >
            Try again
          </button>
        </p>
      ) : null}
      <div className="space-y-2">
        {document.nodes.map((node) => {
          const row = byStep.get(node.id);
          return (
            <button
              key={node.id}
              type="button"
              onClick={onOpenLogs}
              className="w-full rounded-md border p-3 text-left text-sm hover:bg-muted"
            >
              <span className="font-medium">{node.name}</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {stats.isPending
                  ? "Loading…"
                  : `Ran: ${row?.ran ?? 0} · Failed: ${row?.failed ?? 0}`}
                . Click to view logs
              </span>
            </button>
          );
        })}
      </div>
    </PanelShell>
  );
}

function StickyPanel({ document, onDocumentChange, onClose }: RailPanelsProps) {
  const tA11y = useTranslations("a11y");
  const [visible, setVisible] = useState(true);
  const [color, setColor] = useState(STICKY_COLORS[0]!);
  const notes = document.stickyNotes;
  const add = () => {
    onDocumentChange({
      ...document,
      stickyNotes: [
        ...notes,
        {
          id: crypto.randomUUID(),
          color,
          text: "New note",
          position: { x: 120 + notes.length * 40, y: 120 + notes.length * 40 },
        },
      ],
    });
  };
  return (
    <PanelShell
      title="Sticky notes"
      subtitle="Place notes on the canvas for your team."
      onClose={onClose}
    >
      <div className="grid grid-cols-5 gap-2">
        {STICKY_COLORS.map((value) => (
          <button
            key={value}
            type="button"
            aria-label={`Sticky color ${value}`}
            onClick={() => setColor(value)}
            className={cn(
              "size-8 rounded-md border",
              color === value && "ring-2 ring-primary",
            )}
            style={{ backgroundColor: value }}
          />
        ))}
      </div>
      <Button size="sm" className="mt-3" onClick={add}>
        <PlusIcon className="size-3.5" /> Add note
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="mt-2 ml-2"
        onClick={() => setVisible((v) => !v)}
      >
        <EyeOffIcon className="size-3.5" />{" "}
        {visible ? "Hide notes" : "Show notes"}
      </Button>
      {visible ? (
        <div className="mt-4 space-y-2">
          {notes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No sticky notes yet.
            </p>
          ) : null}
          {notes.map((note) => (
            <div
              key={note.id}
              className="rounded-md border p-2"
              style={{ backgroundColor: note.color }}
            >
              <textarea
                value={note.text}
                aria-label={tA11y("stickyNoteText")}
                onChange={(event) =>
                  onDocumentChange({
                    ...document,
                    stickyNotes: notes.map((n) =>
                      n.id === note.id ? { ...n, text: event.target.value } : n,
                    ),
                  })
                }
                className="w-full resize-none rounded-sm bg-transparent text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                rows={2}
              />
              <button
                type="button"
                aria-label={tA11y("deleteStickyNote")}
                onClick={() =>
                  onDocumentChange({
                    ...document,
                    stickyNotes: notes.filter((n) => n.id !== note.id),
                  })
                }
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2Icon className="size-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </PanelShell>
  );
}

function SwitcherPanel({
  workflowId,
  workflowName,
  dirty,
  onClose,
}: RailPanelsProps) {
  const tA11y = useTranslations("a11y");
  const [search, setSearch] = useState("");
  const { data } = useSuspenseQuery(
    orpc.workflows.list.queryOptions({
      input: { folderId: null, view: "all", search, page: 1, pageSize: 20 },
    }),
  );
  const others = data.items.filter((item) => item.id !== workflowId);
  return (
    <PanelShell
      title="Workflow switcher"
      subtitle="Quickly switch or search workflows without leaving your build ever."
      onClose={onClose}
    >
      <div className="flex items-center gap-2 rounded-md border px-2 py-1.5">
        <SearchIcon className="size-3.5 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search Workflow name"
          aria-label={tA11y("searchWorkflowName")}
          className="h-6 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
        />
      </div>
      <p className="mt-4 text-xs font-medium text-muted-foreground">
        Current workflow
      </p>
      <div className="mt-2 rounded-lg border p-3">
        <div className="flex items-center gap-2">
          <span className="flex-1 text-sm font-medium">{workflowName}</span>
          <Badge variant="secondary">Draft</Badge>
          <button type="button" aria-label={tA11y("workflowOptions")}>
            <MoreHorizontalIcon className="size-3.5 text-muted-foreground" />
          </button>
        </div>
      </div>
      <p className="mt-4 text-xs font-medium text-muted-foreground">
        Recent workflows
      </p>
      <div className="mt-2 space-y-2">
        {others.map((item) => (
          <Link
            key={item.id}
            href={workflowBuilderRoute(item.id)}
            onClick={(event) => {
              if (
                dirty &&
                !window.confirm(
                  "You have unsaved changes. Leave this workflow?",
                )
              )
                event.preventDefault();
            }}
            className="flex items-center gap-2 rounded-lg border p-3 text-sm hover:bg-muted"
          >
            <span className="flex-1 truncate">{item.name}</span>
            <Badge variant="outline">{item.status}</Badge>
          </Link>
        ))}
        {others.length === 0 ? (
          <p className="text-sm text-muted-foreground">No other workflows.</p>
        ) : null}
      </div>
    </PanelShell>
  );
}

function FindReplacePanel({
  document,
  onDocumentChange,
  onClose,
}: RailPanelsProps) {
  const tA11y = useTranslations("a11y");
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [index, setIndex] = useState(0);
  const matches = useMemo(() => {
    if (!find.trim()) return [];
    const found: {
      nodeId: string;
      field: "name" | "config";
      key?: string;
      before: string;
    }[] = [];
    for (const node of document.nodes) {
      if (node.name.toLowerCase().includes(find.toLowerCase()))
        found.push({ nodeId: node.id, field: "name", before: node.name });
      for (const [key, value] of Object.entries(node.config)) {
        if (
          typeof value === "string" &&
          value.toLowerCase().includes(find.toLowerCase())
        )
          found.push({ nodeId: node.id, field: "config", key, before: value });
      }
    }
    return found;
  }, [document.nodes, find]);
  const apply = (all: boolean) => {
    if (matches.length === 0) return;
    const targets = all ? matches : [matches[index]!];
    const nodes = document.nodes.map((node) => {
      let next = node;
      for (const target of targets.filter((t) => t.nodeId === node.id)) {
        if (target.field === "name")
          next = { ...next, name: next.name.replaceAll(find, replace) };
        else if (target.key)
          next = {
            ...next,
            config: {
              ...next.config,
              [target.key]: String(next.config[target.key]).replaceAll(
                find,
                replace,
              ),
            },
          };
      }
      return next;
    });
    onDocumentChange({ ...document, nodes });
    setIndex(0);
  };
  return (
    <PanelShell
      title="Find and Replace"
      subtitle="Find by Custom Values, Tags or Text"
      onClose={onClose}
    >
      <p className="text-xs font-medium text-muted-foreground">
        Find by Custom Values
      </p>
      <Select value="text" onValueChange={() => undefined}>
        <SelectTrigger className="mt-2">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="text">Text</SelectItem>
          {CONDITION_FIELDS.map((field) => (
            <SelectItem key={field.value} value={field.value}>
              {field.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        className="mt-2"
        value={find}
        onChange={(e) => {
          setFind(e.target.value);
          setIndex(0);
        }}
        placeholder="Find"
        aria-label={tA11y("findText")}
      />
      <p className="mt-4 text-xs font-medium text-muted-foreground">
        Replace custom value with
      </p>
      <div className="mt-2 flex items-center gap-2">
        <Input
          value={replace}
          onChange={(e) => setReplace(e.target.value)}
          placeholder="Replace with"
          aria-label={tA11y("replaceText")}
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label={tA11y("clearReplace")}
          onClick={() => setReplace("")}
        >
          <XIcon className="size-3.5" />
        </Button>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button
          size="sm"
          onClick={() => apply(false)}
          disabled={matches.length === 0}
        >
          Replace
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => apply(true)}
          disabled={matches.length === 0}
        >
          Replace all
        </Button>
        <span className="ml-auto text-xs text-muted-foreground">
          {matches.length ? `${index + 1} of ${matches.length}` : "0 of 0"}
        </span>
      </div>
      <div className="mt-3 flex gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIndex((i) => (i + 1) % Math.max(1, matches.length))}
        >
          Next
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setFind("");
            setReplace("");
            setIndex(0);
          }}
        >
          Clear
        </Button>
      </div>
    </PanelShell>
  );
}

function HistoryPanel({
  workflowId,
  revision,
  onClose,
  onDocumentChange,
}: RailPanelsProps) {
  const tA11y = useTranslations("a11y");
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(
    orpc.workflows.history.queryOptions({ input: { id: workflowId } }),
  );
  const [viewing, setViewing] = useState<WorkflowVersion | null>(null);
  const restore = useMutation({
    mutationFn: (versionId: string) =>
      client.workflows.restore({
        id: workflowId,
        versionId,
        expectedVersion: revision,
      }),
    onSuccess: (saved) => {
      onDocumentChange(saved.document);
      void queryClient.invalidateQueries({ queryKey: orpc.workflows.key() });
    },
    onError: (cause: Error) =>
      setError(cause.message || "Couldn't restore this version."),
  });
  const [error, setError] = useState<string | null>(null);
  return (
    <PanelShell
      title="Version history"
      subtitle="Version history is kept for 30 days, or the last 10 versions if older."
      onClose={onClose}
    >
      {viewing ? (
        <div className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
          View only mode — showing v{viewing.number}
          <Button
            variant="ghost"
            size="sm"
            className="ml-2"
            onClick={() => setViewing(null)}
          >
            Exit
          </Button>
        </div>
      ) : null}
      {error ? (
        <p className="mb-2 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <p className="text-xs font-medium text-muted-foreground">
        Previous versions
      </p>
      <div className="mt-2 space-y-2">
        {data.map((version) => (
          <div
            key={version.id}
            className={cn(
              "rounded-lg border p-3",
              viewing?.id === version.id && "border-primary bg-primary/5",
            )}
          >
            <div className="flex items-center gap-2">
              <span className="flex-1 truncate text-sm font-medium">
                v{version.number}
              </span>
              <Badge
                variant={
                  version.status === "published" ? "default" : "secondary"
                }
              >
                {version.status === "published" ? "Published" : "Draft"}
              </Badge>
              <button type="button" aria-label={tA11y("moreActions")}>
                <MoreHorizontalIcon className="size-3.5 text-muted-foreground" />
              </button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {new Date(version.createdAt).toLocaleString()}
            </p>
            <div className="mt-2 flex gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setViewing(version)}
              >
                View
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => restore.mutate(version.id)}
              >
                Restore
              </Button>
            </div>
          </div>
        ))}
        {data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No saved versions yet.
          </p>
        ) : null}
      </div>
      {viewing ? (
        <pre className="mt-3 max-h-48 overflow-auto rounded-md bg-muted/40 p-2 text-[10px]">
          {JSON.stringify(
            viewing.document.nodes.map((n) => n.name),
            null,
            2,
          )}
        </pre>
      ) : null}
    </PanelShell>
  );
}

function AiPanel({ document, onClose, onDocumentChange }: RailPanelsProps) {
  const tA11y = useTranslations("a11y");
  const [prompt, setPrompt] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [proposal, setProposal] = useState<{
    document: WorkflowDocument;
    changed: boolean;
    note: string;
    added: string[];
    removed: string[];
  } | null>(null);
  const [showSteps, setShowSteps] = useState(false);

  const propose = async () => {
    setPending(true);
    setFailed(false);
    setProposal(null);
    const [error, response] = await safe(
      client.workflows.aiEdit({ prompt, document }),
    );
    setPending(false);
    if (error) {
      setFailed(true);
      return;
    }
    setProposal(response);
  };

  return (
    <PanelShell title="Workflow AI" onClose={onClose}>
      <h3 className="text-sm font-semibold">What would you like to change?</h3>
      <Textarea
        rows={4}
        className="mt-2"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="For example: add a 2-day wait before the reminder"
        aria-label={tA11y("describeWorkflowChanges")}
      />
      <div className="mt-2 flex justify-end">
        <Button
          size="sm"
          disabled={!prompt.trim() || pending}
          onClick={() => void propose()}
        >
          <SendIcon className="size-3.5" />
          {pending ? "Thinking…" : "Suggest change"}
        </Button>
      </div>
      {failed ? (
        <p className="mt-3 rounded-md bg-destructive/10 p-3 text-xs text-destructive">
          Couldn&apos;t get a suggestion right now. Nothing was changed.
        </p>
      ) : null}
      {proposal ? (
        <div className="mt-3 space-y-2 rounded-md border p-3 text-xs">
          <p>{proposal.note}</p>
          {proposal.added.length > 0 ? (
            <p className="text-emerald-600 dark:text-emerald-400">
              Adds: {proposal.added.join(", ")}
            </p>
          ) : null}
          {proposal.removed.length > 0 ? (
            <p className="text-destructive">
              Removes: {proposal.removed.join(", ")}
            </p>
          ) : null}
          {proposal.changed ? (
            <div className="flex justify-end gap-2 pt-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setProposal(null)}
              >
                Discard
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  onDocumentChange(proposal.document);
                  setProposal(null);
                  setPrompt("");
                }}
              >
                Apply to canvas
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="mt-4">
        <Button
          variant="outline"
          className="w-full justify-start"
          aria-expanded={showSteps}
          onClick={() => setShowSteps((value) => !value)}
        >
          Describe this workflow
        </Button>
        {showSteps ? (
          <ol className="mt-2 list-decimal space-y-1 ps-5 text-xs">
            {document.nodes.map((node) => (
              <li key={node.id}>
                {node.name}
                <span className="text-muted-foreground">
                  {" "}
                  ({catalogItemForKind(node.kind)?.label ?? node.kind})
                </span>
              </li>
            ))}
          </ol>
        ) : null}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        This workflow has {document.nodes.length} steps. A suggestion is only a
        preview: nothing changes until you apply it, and you can undo it from
        the history. Workflows where paths rejoin can&apos;t be edited by AI
        yet.
      </p>
    </PanelShell>
  );
}
