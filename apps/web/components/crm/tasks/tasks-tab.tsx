"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Loader2Icon, PlusIcon, SearchIcon } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  FieldError,
  Input,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/ui/table";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import type { CrmTask } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "../crm-errors";
import { TaskDrawer } from "./task-drawer";
import { formatTaskDue, TaskStatusDot } from "./task-status";

/** The tabs' views; `done` is the server's all-view filtered client-side. */
const TASK_TABS = ["all", "due_today", "overdue", "upcoming", "done"] as const;
type TaskTab = (typeof TASK_TABS)[number];

const TASK_TAB_LABELS = (
  t: (key: string) => string,
): Record<TaskTab, string> => ({
  all: t("all"),
  due_today: t("dueToday"),
  overdue: t("overdue"),
  upcoming: t("upcoming"),
  done: t("done"),
});

function isTaskTab(value: string): value is TaskTab {
  return TASK_TABS.includes(value as TaskTab);
}

const EMPTY_MESSAGES = (
  t: (key: string) => string,
): Record<TaskTab, string> => ({
  all: t("noTasksYetAddOneToKeepWorkOnYourContactsMoving"),
  due_today: t("nothingIsDueToday"),
  overdue: t("nothingIsOverdue"),
  upcoming: t("noUpcomingTasks"),
  done: t("noFinishedTasksYet"),
});

/**
 * The workspace's CRM tasks. The server serves the all, due-today, overdue
 * and upcoming views; the done tab filters the all view by task status.
 */
export function TasksTab() {
  const t = useTranslations("crm");
  const [view, setView] = useState<TaskTab>("all");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CrmTask | null>(null);
  const [deleting, setDeleting] = useState<CrmTask | null>(null);

  const {
    data: { tasks },
  } = useSuspenseQuery(
    orpc.crm.listTasks.queryOptions({
      input: { view: view === "done" ? "all" : view },
    }),
  );

  const needle = search.trim().toLowerCase();
  const rows = tasks.filter(
    (task) =>
      (view !== "done" || task.status === "done") &&
      (needle === "" || task.title.toLowerCase().includes(needle)),
  );

  return (
    <section aria-label={t("tasks")} className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4 px-0.5">
        <p className="text-sm text-muted-foreground">
          {t("workToDoAcrossYourContacts")}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setEditing(null);
            setAdding(true);
          }}
        >
          <PlusIcon data-icon="inline-start" aria-hidden />

          {t("addTask")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={view}
          onValueChange={(value) => {
            if (typeof value === "string" && isTaskTab(value)) setView(value);
          }}
        >
          <TabsList>
            {TASK_TABS.map((tab) => (
              <TabsTrigger key={tab} value={tab}>
                {TASK_TAB_LABELS(t)[tab]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="relative w-full max-w-64">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("searchByTitle")}
            aria-label={t("searchTasksByTitle")}
            className="ps-8"
          />
        </div>
      </div>
      {rows.length === 0 ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>
              {needle !== "" ? "No matching tasks" : "No tasks here"}
            </EmptyTitle>
            <EmptyDescription>
              {needle !== ""
                ? "Try a different title."
                : EMPTY_MESSAGES(t)[view]}
            </EmptyDescription>
          </EmptyHeader>
          {view === "all" && needle === "" ? (
            <EmptyContent>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditing(null);
                  setAdding(true);
                }}
              >
                <PlusIcon data-icon="inline-start" aria-hidden />

                {t("addTask")}
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <TaskTable tasks={rows} onEdit={setEditing} onDelete={setDeleting} />
      )}
      <TaskDrawer
        key={adding ? "add" : (editing?.id ?? "closed")}
        task={adding ? null : editing}
        open={adding || editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false);
            setEditing(null);
          }
        }}
      />
      {deleting ? (
        <TaskDeleteDialog task={deleting} onClose={() => setDeleting(null)} />
      ) : null}
    </section>
  );
}

function TaskTable({
  tasks,
  onEdit,
  onDelete,
}: {
  tasks: readonly CrmTask[];
  onEdit: (task: CrmTask) => void;
  onDelete: (task: CrmTask) => void;
}) {
  const t = useTranslations("crm");
  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-20">{t("status")}</TableHead>
            <TableHead>{t("title")}</TableHead>
            <TableHead>{t("description")}</TableHead>
            <TableHead>{t("associatedContacts")}</TableHead>
            <TableHead>{t("assignee")}</TableHead>
            <TableHead>{t("due")}</TableHead>
            <TableHead className="text-end">{t("actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tasks.map((task) => (
            <TableRow key={task.id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <TaskDoneCheckbox task={task} />
                  <TaskStatusDot status={task.status} />
                </div>
              </TableCell>
              <TableCell className="max-w-56 truncate font-medium">
                {task.title}
              </TableCell>
              <TableCell className="max-w-64 truncate text-muted-foreground">
                {task.description || "—"}
              </TableCell>
              <TableCell className="max-w-48 truncate">
                {task.contacts.map((contact) => contact.name).join(", ") || "—"}
              </TableCell>
              <TableCell>{task.assigneeName ?? "—"}</TableCell>
              <TableCell className="whitespace-nowrap">
                {task.dueAt ? formatTaskDue(task.dueAt) : "—"}
              </TableCell>
              <TableCell className="text-end whitespace-nowrap">
                <div className="flex justify-end gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onEdit(task)}
                  >
                    {t("edit")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onDelete(task)}
                  >
                    {t("delete")}
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Marks a task done or reopens it; the dot next to it shows the server status. */
function TaskDoneCheckbox({ task }: { task: CrmTask }) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const setDone = useMutation({
    mutationFn: async (done: boolean) => {
      const [error, result] = await safe(
        client.crm.setTaskDone({ id: task.id, done }),
      );
      if (!result) throw error ?? new Error(t("couldnTDeleteThisTaskTryAgain"));
      return result;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listTasks.key(),
      });
    },
  });

  return (
    <Checkbox
      checked={task.status === "done"}
      disabled={setDone.isPending}
      onCheckedChange={(checked) => {
        if (typeof checked === "boolean") setDone.mutate(checked);
      }}
      aria-label={task.status === "done" ? t("reopenTask") : t("markTaskDone")}
    />
  );
}

function TaskDeleteDialog({
  task,
  onClose,
}: {
  task: CrmTask;
  onClose: () => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: async () => {
      const [error, result] = await safe(
        client.crm.deleteTask({ id: task.id }),
      );
      if (!result) throw error ?? new Error(t("couldnTDeleteThisTaskTryAgain"));
      return result;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listTasks.key(),
      });
      onClose();
    },
  });

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !remove.isPending) onClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="leading-snug">
            {t("deleteThisTask")}
          </DialogTitle>
          <DialogDescription className="break-words">
            <span className="font-medium text-foreground">{task.title}</span>{" "}
            will be removed. This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        {remove.isError ? (
          <FieldError>
            {crmErrorMessage(remove.error, t("couldnTDeleteThisTaskTryAgain"))}
          </FieldError>
        ) : null}
        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="outline" />}
            disabled={remove.isPending}
          >
            {t("cancel")}
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}

            {t("delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
