"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useState } from "react";
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
} from "@systemcraft/design-system/components";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import {
  CRM_TASK_TITLE_MAX_LENGTH,
  type CrmOpportunity,
  type CrmTask,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import { crmErrorMessage } from "@/features/crm/shared";
import {
  formatTaskDue,
  localInputToIso,
  taskStatusLabels,
  TaskStatusDot,
} from "@/features/crm/shared";

/**
 * Tasks related to the opportunity's contacts. There's no opportunity-task
 * association in v1, so the contact set is the closest honest grouping.
 */
export function OpportunityTasksSection({
  opportunity,
}: {
  opportunity?: CrmOpportunity;
}) {
  const t = useTranslations("crm");
  const { data } = useQuery(
    orpc.crm.listTasks.queryOptions({ input: { view: "all" } }),
  );
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<string[]>([]);

  const contactIds = new Set<string>([
    ...(opportunity?.primaryContactId ? [opportunity.primaryContactId] : []),
    ...(opportunity?.contactIds ?? []),
  ]);
  const tasks = [...(data?.tasks ?? [])]
    .filter(
      (task) =>
        addedIds.includes(task.id) ||
        task.contacts.some((contact) => contactIds.has(contact.id)),
    )
    .sort((a, b) => {
      const aDone = a.status === "done" ? 1 : 0;
      const bDone = b.status === "done" ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      if (a.dueAt && b.dueAt) return a.dueAt < b.dueAt ? -1 : 1;
      return a.title.localeCompare(b.title);
    });

  async function addTask() {
    setError(null);
    setAdding(true);
    const [addError, created] = await safe(
      client.crm.createTask({
        title: title.trim(),
        description: null,
        dueAt: dueAt === "" ? null : localInputToIso(dueAt),
        assigneeId: null,
        contactIds: [...contactIds],
      }),
    );
    setAdding(false);
    if (!created) {
      setError(crmErrorMessage(addError, t("couldnTAddThisTaskTryAgain")));
      return;
    }
    setAddedIds((current) => [...current, created.id]);
    setTitle("");
    setDueAt("");
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listTasks.key(),
    });
  }

  return (
    <section aria-label={t("tasks")} className="flex flex-col gap-4 p-4">
      <form
        className="flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10"
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim() === "" || adding) return;
          void addTask();
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <FieldLabel htmlFor="opportunity-task-title">
            {t("addATask")}
          </FieldLabel>
          <Button
            nativeButton={false}
            render={<Link href={routes.crmTasks} />}
            variant="link"
            size="sm"
            className="h-auto p-0"
          >
            {t("crmTasks")}
          </Button>
        </div>
        <Field>
          <Input
            id="opportunity-task-title"
            maxLength={CRM_TASK_TITLE_MAX_LENGTH}
            placeholder={t("followUpWithTheContact")}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={adding}
          />
        </Field>
        <div className="flex flex-wrap items-end gap-2">
          <Field className="flex-1">
            <FieldLabel htmlFor="opportunity-task-due">{t("due")}</FieldLabel>
            <Input
              id="opportunity-task-due"
              type="datetime-local"
              value={dueAt}
              onChange={(event) => setDueAt(event.target.value)}
              disabled={adding}
            />
          </Field>
          <Button
            type="submit"
            size="sm"
            disabled={adding || title.trim() === ""}
          >
            {adding ? "Adding…" : t("addTask")}
          </Button>
        </div>
        {error ? <FieldError>{error}</FieldError> : null}
      </form>

      {tasks.length === 0 ? (
        <Empty className="border-foreground/10 bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PlusIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("noTasksYet")}</EmptyTitle>
            <EmptyDescription>
              {t("addATaskAboveToFollowUpOnThisOpportunity")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y rounded-xl bg-card ring-1 ring-foreground/10">
          {tasks.map((task) => (
            <li key={task.id}>
              <TaskRow task={task} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TaskRow({ task }: { task: CrmTask }) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = task.status === "done";

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: orpc.crm.listTasks.key() });
  }

  async function setDone(next: boolean) {
    setBusy(true);
    const [changeError] = await safe(
      client.crm.setTaskDone({ id: task.id, done: next }),
    );
    setBusy(false);
    if (changeError) {
      setError(crmErrorMessage(changeError, t("couldnTUpdateThisTask")));
      return;
    }
    invalidate();
  }

  async function remove() {
    setBusy(true);
    const [deleteError, deleted] = await safe(
      client.crm.deleteTask({ id: task.id }),
    );
    setBusy(false);
    if (!deleted) {
      setError(
        crmErrorMessage(deleteError, t("couldnTDeleteThisTaskTryAgain")),
      );
      return;
    }
    invalidate();
  }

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
        {error ? <FieldError>{error}</FieldError> : null}
      </div>
      <Checkbox
        checked={done}
        disabled={busy}
        onCheckedChange={(checked) => {
          if (typeof checked === "boolean") void setDone(checked);
        }}
        aria-label={done ? t("reopenTask") : t("markTaskDone")}
        className="mt-0.5"
      />
      <IconButton
        label={t("deleteTask", { title: task.title })}
        variant="ghost"
        size="icon-xs"
        disabled={busy}
        onClick={() => void remove()}
      >
        <Trash2Icon aria-hidden />
      </IconButton>
    </div>
  );
}
