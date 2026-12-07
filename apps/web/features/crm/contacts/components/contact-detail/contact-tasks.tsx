"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Button, IconButton } from "@systemcraft/design-system/components";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import type { CrmTask } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { TaskDrawer } from "@/features/crm/tasks";
import {
  formatTaskDue,
  taskStatusLabels,
  TaskStatusDot,
} from "@/features/crm/shared";

/**
 * The contact's tasks, from the workspace's all view.
 * TODO: listTasks has no contact filter input yet, so the association is
 * filtered here; a contact-scoped task query would lift the limit.
 */
export function ContactTasks({
  contactId,
  bare = false,
}: {
  contactId: string;
  bare?: boolean;
}) {
  const t = useTranslations("crm");
  const {
    data: { tasks },
  } = useSuspenseQuery(
    orpc.crm.listTasks.queryOptions({ input: { view: "all" } }),
  );
  const [adding, setAdding] = useState(false);

  const contactTasks = sortTasks(
    tasks.filter((task) =>
      task.contacts.some((contact) => contact.id === contactId),
    ),
  );

  return (
    <section
      aria-label={t("tasks")}
      className={bare ? "" : "rounded-xl bg-card ring-1 ring-foreground/10"}
    >
      {bare ? (
        <div className="flex items-center justify-end px-3 py-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setAdding(true)}
          >
            <PlusIcon data-icon="inline-start" aria-hidden />

            {t("addTask")}
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-medium">{t("tasks")}</h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setAdding(true)}
          >
            <PlusIcon data-icon="inline-start" aria-hidden />

            {t("addTask")}
          </Button>
        </div>
      )}
      {contactTasks.length === 0 ? (
        <p className="p-4 text-[13px] text-muted-foreground">
          {t("noTasksForThisContactYet")}
        </p>
      ) : (
        <ul className="divide-y">
          {contactTasks.map((task) => (
            <li key={task.id}>
              <ContactTaskRow task={task} />
            </li>
          ))}
        </ul>
      )}
      <TaskDrawer
        key={adding ? "add" : "closed"}
        task={null}
        open={adding}
        presetContactIds={[contactId]}
        onOpenChange={setAdding}
      />
    </section>
  );
}

/** Open tasks first, then by due date, then finished tasks. */
function sortTasks(tasks: readonly CrmTask[]): CrmTask[] {
  return [...tasks].sort((a, b) => {
    const aDone = a.status === "done" ? 1 : 0;
    const bDone = b.status === "done" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    if (a.dueAt && b.dueAt) return a.dueAt < b.dueAt ? -1 : 1;
    if (a.dueAt) return -1;
    if (b.dueAt) return 1;
    return a.title.localeCompare(b.title);
  });
}

function ContactTaskRow({ task }: { task: CrmTask }) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const done = task.status === "done";

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: orpc.crm.listTasks.key() });
  };

  const setDone = useMutation({
    mutationFn: async (next: boolean) => {
      const [error, result] = await safe(
        client.crm.setTaskDone({ id: task.id, done: next }),
      );
      if (!result) throw error ?? new Error(t("couldnTDeleteThisTaskTryAgain"));
      return result;
    },
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: async () => {
      const [error, result] = await safe(
        client.crm.deleteTask({ id: task.id }),
      );
      if (!result) throw error ?? new Error(t("couldnTDeleteThisTaskTryAgain"));
      return result;
    },
    onSuccess: invalidate,
  });

  return (
    <div className="flex items-start gap-2.5 px-4 py-3">
      <TaskStatusDot status={task.status} className="mt-2" />
      <div className="min-w-0 flex-1">
        <p
          className={
            done
              ? "truncate text-sm text-muted-foreground line-through"
              : "truncate text-sm"
          }
        >
          {task.title}
        </p>
        <p className="text-xs text-muted-foreground">
          {task.dueAt
            ? t("dueTmpl", { due: formatTaskDue(task.dueAt) })
            : taskStatusLabels(t)[task.status]}
        </p>
      </div>
      <Checkbox
        checked={done}
        disabled={setDone.isPending}
        onCheckedChange={(checked) => {
          if (typeof checked === "boolean") setDone.mutate(checked);
        }}
        aria-label={done ? t("reopenTask") : t("markTaskDone")}
        className="mt-0.5"
      />
      <IconButton
        label={t("deleteTask", { title: task.title })}
        variant="ghost"
        size="icon-xs"
        disabled={remove.isPending}
        onClick={() => remove.mutate()}
      >
        <Trash2Icon aria-hidden />
      </IconButton>
    </div>
  );
}
