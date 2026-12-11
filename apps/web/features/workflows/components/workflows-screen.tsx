"use client";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Badge,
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
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@systemcraft/design-system/components";
import {
  ArrowUpIcon,
  ChevronRightIcon,
  ClockIcon,
  FolderPlusIcon,
  LayoutListIcon,
  ListIcon,
  MicIcon,
  PlusIcon,
  SearchIcon,
  Settings2Icon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  buildDraftDocument,
  catalogItemForKind,
  workflowPreflightIssues,
  type TemplateResult,
  type WorkflowSummary,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { TemplateLibrary } from "@/components/ui/templates/template-library";
import { realtimeEnabled } from "@/lib/realtime/use-realtime-room";
import { workflowBuilderRoute } from "@/lib/routes";
import { WorkflowsSubnav } from "./workflows-subnav";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

export function WorkflowsScreen() {
  const t = useTranslations("workflows");
  const tLibrary = useTranslations("common.templateLibrary");
  const cols = useTableColumns("workflows-list", [
    { id: "name", label: t("common.name"), locked: true },
    { id: "status", label: t("common.status") },
    { id: "totalEnrolled", label: t("list.totalEnrolled") },
    { id: "activeEnrolled", label: t("list.activeEnrolled") },
    { id: "lastUpdated", label: t("common.lastUpdated") },
    { id: "createdOn", label: t("list.createdOn") },
    { id: "analytics", label: t("common.analytics") },
    { id: "actions", label: t("common.actions"), locked: true },
  ]);
  const queryClient = useQueryClient();
  const router = useRouter();
  const [tab, setTab] = useState<"all" | "needsReview" | "deleted">("all");
  const listQuery = orpc.workflows.list.queryOptions({
    input: {
      folderId: null,
      view: tab,
      search: "",
      page: 1,
      pageSize: 10,
    },
    // Realtime updates the cache live; poll only when the room is unavailable.
    refetchInterval: realtimeEnabled ? false : 15_000,
  });
  const reviewCountQuery = orpc.workflows.list.queryOptions({
    input: {
      folderId: null,
      view: "needsReview",
      search: "",
      page: 1,
      pageSize: 5,
    },
    refetchInterval: realtimeEnabled ? false : 15_000,
  });
  const { data: result } = useSuspenseQuery(listQuery);
  const { data: reviewCount } = useSuspenseQuery(reviewCountQuery);
  const { data: folders } = useSuspenseQuery(
    orpc.workflows.listFolders.queryOptions(),
  );
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [folderName, setFolderName] = useState("");
  const [prompt, setPrompt] = useState(t("ai.defaultPrompt"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: orpc.workflows.key() });
  };

  const createBlank = useMutation({
    mutationFn: async () => {
      const [err, created] = await safe(
        client.workflows.create({ name: newName, folderId: null }),
      );
      if (err) throw err;
      return created;
    },
    onSuccess: async (created) => {
      await refresh();
      setCreateOpen(false);
      setNewName("");
      router.push(workflowBuilderRoute(created.id));
    },
    onError: (err: Error) => setError(err.message || t("list.createFailed")),
  });

  const createFolder = useMutation({
    mutationFn: async () => {
      const [err, created] = await safe(
        client.workflows.createFolder({ name: folderName }),
      );
      if (err) throw err;
      return created;
    },
    onSuccess: async () => {
      await refresh();
      setFolderOpen(false);
      setFolderName("");
    },
    onError: (err: Error) => setError(err.message || t("folder.createFailed")),
  });

  const createFromTemplate = useMutation({
    mutationFn: async (
      templateId: "email-drip" | "appointment-confirmation" | "faq-auto-reply",
    ) => {
      const [err, created] = await safe(
        client.workflows.createFromTemplate({ templateId }),
      );
      if (err) throw err;
      return created;
    },
    onSuccess: async (created) => {
      await refresh();
      setTemplatesOpen(false);
      router.push(workflowBuilderRoute(created.id));
    },
    onError: (err: Error) => setError(err.message || t("list.templateFailed")),
  });

  // The draft is shown for review first; nothing is created until confirmed.
  const createFromLibrary = useMutation({
    mutationFn: async (result: TemplateResult) => {
      if (result.area !== "workflow") throw new Error(t("list.templateFailed"));
      const { document } = buildDraftDocument(
        result.template.steps,
        () => crypto.randomUUID(),
      );
      const [err, created] = await safe(
        client.workflows.create({
          name: result.template.name,
          folderId: null,
          document,
        }),
      );
      if (err) throw err;
      return created;
    },
    onSuccess: async (created) => {
      await refresh();
      setTemplatesOpen(false);
      router.push(workflowBuilderRoute(created.id));
    },
    onError: (err: Error) => setError(err.message || t("list.templateFailed")),
  });

  const [draft, setDraft] = useState<Awaited<
    ReturnType<typeof client.workflows.aiDraft>
  > | null>(null);
  const buildWithAi = useMutation({
    mutationFn: async () => {
      const [draftErr, result] = await safe(
        client.workflows.aiDraft({ prompt }),
      );
      if (draftErr) throw draftErr;
      return result;
    },
    onSuccess: (result) => setDraft(result),
    onError: (err: Error) => setError(err.message || t("ai.buildFailed")),
  });
  const createDraft = useMutation({
    mutationFn: async () => {
      if (!draft) throw new Error(t("ai.buildFailed"));
      const [err, created] = await safe(
        client.workflows.create({
          name: draft.name,
          folderId: null,
          document: draft.document,
        }),
      );
      if (err) throw err;
      return created;
    },
    onSuccess: async (created) => {
      await refresh();
      setAiOpen(false);
      setPrompt("");
      setDraft(null);
      router.push(workflowBuilderRoute(created.id));
    },
    onError: (err: Error) => setError(err.message || t("ai.buildFailed")),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const [err] = await safe(client.workflows.remove({ id }));
      if (err) throw err;
    },
    onSuccess: refresh,
  });

  const approve = useMutation({
    mutationFn: async (id: string) => {
      const [err] = await safe(client.workflows.approve({ id }));
      if (err) throw err;
    },
    onSuccess: refresh,
  });

  const restore = useMutation({
    mutationFn: async (id: string) => {
      const [err] = await safe(client.workflows.restoreFromTrash({ id }));
      if (err) throw err;
    },
    onSuccess: refresh,
  });

  const filtered = result.items.filter((item) =>
    search ? item.name.toLowerCase().includes(search.toLowerCase()) : true,
  );
  const visible: WorkflowSummary[] = filtered;

  return (
    <>
      <WorkflowsSubnav />
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-2xl tracking-[-0.03em]">
              {t("list.title")}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t("list.description")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setFolderOpen(true)}>
              <FolderPlusIcon className="size-4" /> {t("folder.create")}
            </Button>
            <Button variant="outline" onClick={() => setAiOpen(true)}>
              <SparklesIcon className="size-4" /> {t("ai.buildUsing")}
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <PlusIcon className="size-4" /> {t("list.create")}
            </Button>
          </div>
        </div>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        {result.total === 0 && !search && tab === "all" ? (
          <Card className="overflow-hidden p-0">
            <div className="bg-linear-to-br from-primary/10 via-background to-primary/5 px-6 py-12 text-center">
              <SparklesIcon className="mx-auto mb-3 size-6 text-primary" />
              <h2 className="text-lg font-semibold">
                {t("ai.whatToAutomate")}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("ai.chatToBuild")}
              </p>
              <div className="mx-auto mt-6 max-w-2xl rounded-xl border bg-background p-4 text-left shadow-sm">
                <Input
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  placeholder={t("ai.promptPlaceholder")}
                  aria-label={t("ai.describeWorkflow")}
                />
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {[
                    t("ai.chipNurturing"),
                    t("ai.chipForm"),
                    t("ai.chipEmail"),
                    t("common.more"),
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => {
                        setPrompt(
                          chip === t("common.more")
                            ? t("ai.chipMorePrompt")
                            : `Create a ${chip.toLowerCase()} workflow`,
                        );
                        setAiOpen(true);
                      }}
                      className="rounded-full border px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="border-t px-6 py-6">
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" /> {t("common.or")}{" "}
                <span className="h-px flex-1 bg-border" />
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">{t("list.templates")}</h3>
                <button
                  type="button"
                  onClick={() => setTemplatesOpen(true)}
                  className="text-sm text-primary hover:underline"
                >
                  {t("list.viewTemplates")}
                </button>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  {
                    id: "email-drip",
                    name: t("templates.emailDrip"),
                    description: t("templates.emailDripDescription"),
                  },
                  {
                    id: "appointment-confirmation",
                    name: t("templates.appointment"),
                    description: t("templates.appointmentDescription"),
                  },
                  {
                    id: "faq-auto-reply",
                    name: t("templates.faq"),
                    description: t("templates.faqDescription"),
                  },
                ].map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await createFromTemplate.mutateAsync(
                        template.id as never,
                      );
                      setBusy(false);
                    }}
                    className="rounded-lg border p-4 text-left transition-colors hover:bg-muted"
                  >
                    <p className="text-sm font-medium">{template.name}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {template.description}
                    </p>
                  </button>
                ))}
              </div>
              <p className="mt-6 text-sm text-muted-foreground">
                {t("list.understanding")}{" "}
                <a
                  href="https://help.gohighlevel.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline"
                >
                  {t("common.learnMore")}
                </a>
              </p>
            </div>
          </Card>
        ) : (
          <Card className="overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
              <Tabs value={tab} onValueChange={setTab}>
                <TabsList>
                  <TabsTrigger value="all">
                    {t("list.allWorkflows")}
                  </TabsTrigger>
                  <TabsTrigger value="needsReview">
                    {t("list.needsReview")} ({reviewCount.total})
                  </TabsTrigger>
                  <TabsTrigger value="deleted">{t("list.deleted")}</TabsTrigger>
                </TabsList>
              </Tabs>
              <button
                type="button"
                onClick={() => setTemplatesOpen(true)}
                className="inline-flex min-h-6 items-center text-sm text-muted-foreground hover:text-foreground"
              >
                {t("list.viewTemplates")}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5 text-sm">
              <span className="flex items-center gap-1">
                {t("list.dashboard")}
              </span>
              <div className="ml-auto flex items-center gap-2">
                <ClockIcon className="size-4 text-muted-foreground" />
                <ListIcon className="size-4 text-muted-foreground" />
                <LayoutListIcon className="size-4 text-muted-foreground" />
                <div className="flex items-center gap-1 rounded-md border px-2 py-1">
                  <SearchIcon className="size-3.5 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t("common.search")}
                    aria-label={t("list.searchWorkflows")}
                    className="h-6 w-32 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
                  />
                </div>
                <ManageFieldsButton manager={cols.managerProps} />
                <Settings2Icon className="size-4 text-muted-foreground" />
              </div>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <label className="flex size-6 cursor-pointer items-center justify-center">
                        <input
                          type="checkbox"
                          aria-label={t("list.selectAll")}
                        />
                      </label>
                    </TableHead>
                    <TableHead>{t("common.name")}</TableHead>
                    {cols.isVisible("status") && (
                      <TableHead>{t("common.status")}</TableHead>
                    )}
                    {cols.isVisible("totalEnrolled") && (
                      <TableHead>{t("list.totalEnrolled")}</TableHead>
                    )}
                    {cols.isVisible("activeEnrolled") && (
                      <TableHead>{t("list.activeEnrolled")}</TableHead>
                    )}
                    {cols.isVisible("lastUpdated") && (
                      <TableHead>{t("common.lastUpdated")}</TableHead>
                    )}
                    {cols.isVisible("createdOn") && (
                      <TableHead>{t("list.createdOn")}</TableHead>
                    )}
                    {cols.isVisible("analytics") && (
                      <TableHead>{t("common.analytics")}</TableHead>
                    )}
                    <TableHead className="w-12">
                      <span className="sr-only">{t("common.actions")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={cols.visibleIds.length + 1}
                        className="py-10 text-center text-sm text-muted-foreground"
                      >
                        {tab === "deleted"
                          ? t("list.noDeleted")
                          : tab === "needsReview"
                            ? t("list.nothingToReview")
                            : t("list.empty")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    visible.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <label className="flex size-6 cursor-pointer items-center justify-center">
                            <input
                              type="checkbox"
                              aria-label={t("list.selectWorkflow", {
                                name: item.name,
                              })}
                            />
                          </label>
                        </TableCell>
                        <TableCell>
                          {tab === "deleted" ? (
                            <span className="font-medium text-muted-foreground">
                              {item.name}
                            </span>
                          ) : (
                            <Link
                              href={workflowBuilderRoute(item.id)}
                              className="font-medium hover:underline"
                            >
                              {item.name}
                            </Link>
                          )}
                        </TableCell>
                        {cols.isVisible("status") && (
                          <TableCell>
                            <Badge
                              variant={
                                item.status === "published"
                                  ? "default"
                                  : "secondary"
                              }
                            >
                              {item.status === "published"
                                ? t("common.published")
                                : t("common.draft")}
                            </Badge>
                          </TableCell>
                        )}
                        {cols.isVisible("totalEnrolled") && (
                          <TableCell className="tabular-nums">
                            {item.totalEnrolled}
                          </TableCell>
                        )}
                        {cols.isVisible("activeEnrolled") && (
                          <TableCell className="tabular-nums">
                            {item.activeEnrolled}
                          </TableCell>
                        )}
                        {cols.isVisible("lastUpdated") && (
                          <TableCell>{formatDate(item.lastUpdated)}</TableCell>
                        )}
                        {cols.isVisible("createdOn") && (
                          <TableCell>{formatDate(item.createdAt)}</TableCell>
                        )}
                        {cols.isVisible("analytics") && (
                          <TableCell>—</TableCell>
                        )}
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Actions for ${item.name}`}
                                />
                              }
                            >
                              <span aria-hidden>⋯</span>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {tab !== "deleted" ? (
                                <DropdownMenuItem
                                  render={
                                    <Link
                                      href={workflowBuilderRoute(item.id)}
                                    />
                                  }
                                >
                                  {t("common.open")}
                                </DropdownMenuItem>
                              ) : null}
                              {tab === "needsReview" ? (
                                <DropdownMenuItem
                                  onClick={() => approve.mutate(item.id)}
                                >
                                  {t("list.approve")}
                                </DropdownMenuItem>
                              ) : null}
                              {tab === "deleted" ? (
                                <DropdownMenuItem
                                  onClick={() => restore.mutate(item.id)}
                                >
                                  {t("list.restore")}
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem
                                  onClick={() => remove.mutate(item.id)}
                                  className="text-destructive"
                                >
                                  <Trash2Icon className="size-4" />{" "}
                                  {t("common.delete")}
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
            <div className="flex items-center justify-end gap-2 border-t px-4 py-3 text-sm">
              <Button variant="outline" size="sm" disabled>
                {t("common.previous")}
              </Button>
              <Button variant="outline" size="sm">
                1
              </Button>
              <Button variant="outline" size="sm" disabled>
                {t("common.next")}
              </Button>
              <span className="text-muted-foreground">
                10 / {t("list.page")}
              </span>
            </div>
          </Card>
        )}

        {folders.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <ChevronRightIcon className="size-4" /> {t("common.folders")}:{" "}
            {folders.map((folder) => (
              <Badge key={folder.id} variant="outline">
                {folder.name}
              </Badge>
            ))}
          </div>
        ) : null}

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("list.create")}</DialogTitle>
              <DialogDescription>
                {t("list.createDescription")}
              </DialogDescription>
            </DialogHeader>
            <Input
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder={t("list.workflowName")}
              aria-label={t("list.workflowName")}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                disabled={!newName.trim() || createBlank.isPending}
                onClick={() => createBlank.mutate()}
              >
                {t("list.create")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={folderOpen} onOpenChange={setFolderOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("folder.create")}</DialogTitle>
              <DialogDescription>{t("folder.description")}</DialogDescription>
            </DialogHeader>
            <Input
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              placeholder={t("folder.name")}
              aria-label={t("folder.name")}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setFolderOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                disabled={!folderName.trim() || createFolder.isPending}
                onClick={() => createFolder.mutate()}
              >
                {t("folder.create")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={aiOpen}
          onOpenChange={(open) => {
            setAiOpen(open);
            if (!open) setDraft(null);
          }}
        >
          <DialogContent className="max-h-[90dvh] w-[calc(100vw-2rem)] overflow-y-auto p-0 sm:max-w-4xl">
            <div className="relative">
              <div className="flex flex-col items-center px-8 pt-10 pb-6 text-center">
                <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <SparklesIcon className="size-5" />
                </span>
                <DialogTitle className="mt-3 text-lg font-semibold">
                  {t("ai.whatToAutomate")}
                </DialogTitle>
                <DialogDescription className="mt-1">
                  {t("ai.chatToBuild")}
                </DialogDescription>
              </div>

              {draft ? (
                <div className="px-4 pb-8 sm:px-10">
                  <h3 className="text-sm font-semibold">
                    {t("ai.previewTitle")}: {draft.name}
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {draft.note} {t("ai.previewHint")}
                  </p>
                  <ol className="mt-3 space-y-2">
                    {draft.document.nodes.map((node, index) => {
                      const blocked = workflowPreflightIssues(
                        draft.document,
                      ).some(
                        (issue) =>
                          issue.nodeId === node.id &&
                          issue.severity === "error",
                      );
                      return (
                        <li
                          key={node.id}
                          className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm"
                        >
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs">
                            {index + 1}
                          </span>
                          <span className="flex-1">
                            {node.name}
                            <span className="text-muted-foreground">
                              {" "}
                              ·{" "}
                              {catalogItemForKind(node.kind)?.label ??
                                node.kind}
                            </span>
                          </span>
                          {blocked ? (
                            <span className="text-xs text-amber-600 dark:text-amber-400">
                              {t("ai.stepsNeedInput")}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                  <div className="mt-4 flex justify-end gap-2">
                    <Button variant="outline" onClick={() => setDraft(null)}>
                      {t("ai.back")}
                    </Button>
                    <Button
                      disabled={createDraft.isPending}
                      onClick={() => createDraft.mutate()}
                    >
                      {t("ai.createWorkflow")}
                    </Button>
                  </div>
                </div>
              ) : null}
              <div
                className={cn("relative px-4 pb-3 sm:px-10", draft && "hidden")}
              >
                <div className="rounded-2xl border bg-background p-5 shadow-sm transition-[border-color,box-shadow] duration-150 ease-out-expo focus-within:border-primary focus-within:shadow-md motion-reduce:transition-none">
                  <Textarea
                    value={prompt}
                    onChange={(event) => setPrompt(event.target.value)}
                    placeholder={t("ai.promptPlaceholder")}
                    aria-label={t("ai.promptLabel")}
                    rows={5}
                    className="min-h-40 resize-none border-0 bg-transparent p-0 text-base leading-relaxed shadow-none focus-visible:ring-0"
                  />
                  <div className="mt-2 flex items-center justify-end gap-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={t("ai.dictate")}
                      title={t("ai.dictate")}
                    >
                      <MicIcon className="size-4 text-muted-foreground" />
                    </Button>
                    <Button
                      size="icon"
                      className="size-8 rounded-full shadow-md"
                      aria-label={t("ai.build")}
                      title={t("ai.build")}
                      disabled={!prompt.trim() || buildWithAi.isPending}
                      onClick={() => buildWithAi.mutate()}
                    >
                      <ArrowUpIcon className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>

              <div
                className={cn(
                  "pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-muted/40",
                  draft && "hidden",
                )}
              />

              <div
                className={cn(
                  "relative flex flex-wrap items-center justify-center gap-2 px-4 pt-6 pb-8 sm:gap-3 sm:px-8 sm:pt-8 sm:pb-10",
                  draft && "hidden",
                )}
              >
                {[
                  t("ai.chipNurturing"),
                  t("ai.chipForm"),
                  t("ai.chipEmail"),
                  t("common.more"),
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      setPrompt(
                        chip === t("common.more")
                          ? t("ai.chipMorePrompt")
                          : `Build a ${chip.toLowerCase()} workflow`,
                      )
                    }
                    className="rounded-full border bg-background px-4 py-2 text-sm text-muted-foreground shadow-sm transition-colors duration-150 ease-out-expo outline-none hover:border-primary hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={templatesOpen} onOpenChange={setTemplatesOpen}>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{t("list.templates")}</DialogTitle>
              <DialogDescription>
                {t("list.templatesDescription")}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              {[
                { id: "email-drip", name: t("templates.emailDrip") },
                {
                  id: "appointment-confirmation",
                  name: t("templates.appointmentReminders"),
                },
                { id: "faq-auto-reply", name: t("templates.faq") },
              ].map((template) => (
                <Button
                  key={template.id}
                  variant="outline"
                  className="justify-start"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await createFromTemplate.mutateAsync(template.id as never);
                    setBusy(false);
                  }}
                >
                  {template.name}
                </Button>
              ))}
            </div>
            <div className="mt-4 border-t pt-4">
              <h3 className="mb-2 text-sm font-medium">
                {tLibrary("heading")}
              </h3>
              <TemplateLibrary
                area="workflow"
                disabled={busy}
                onPick={async (result) => {
                  await createFromLibrary.mutateAsync(result);
                }}
              />
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </>
  );
}
