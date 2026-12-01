"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Loader2Icon } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { RichTextEditor } from "../rich-text/rich-text-editor";
import {
  Button,
  Field,
  FieldError,
  FieldLabel,
  Input,
  ScrollArea,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@systemcraft/design-system/components";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import {
  CRM_TASK_TITLE_MAX_LENGTH,
  saveCrmTaskSchema,
  type CrmTask,
  type SaveCrmTaskInput,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "../crm-errors";
import { isoToLocalInput, localInputToIso } from "./task-status";

const taskFormSchema = z.object({
  title: saveCrmTaskSchema.shape.title,
  description: z.string(),
  /** A `datetime-local` value or "" for no due date. */
  dueAt: z.string(),
  /** "" is unassigned; the only member in v1 is the workspace's owner. */
  assigneeId: z.union([z.literal(""), z.string().uuid()]),
  contactIds: z.array(z.string().uuid()),
});
type TaskFormInput = z.input<typeof taskFormSchema>;
type TaskFormValues = z.output<typeof taskFormSchema>;

function taskFormValues(
  task: CrmTask | null,
  presetContactIds: readonly string[],
): TaskFormInput {
  return {
    title: task?.title ?? "",
    description: task?.description ?? "",
    dueAt: task?.dueAt ? isoToLocalInput(task.dueAt) : "",
    assigneeId: task?.assigneeId ?? "",
    contactIds: task
      ? task.contacts.map((contact) => contact.id)
      : [...presetContactIds],
  };
}

function taskSavePayload(values: TaskFormValues): SaveCrmTaskInput {
  return {
    title: values.title,
    description:
      values.description.trim() === "" ? null : values.description.trim(),
    dueAt: values.dueAt === "" ? null : localInputToIso(values.dueAt),
    assigneeId: values.assigneeId === "" ? null : values.assigneeId,
    contactIds: values.contactIds,
  };
}

/**
 * A task's add and edit drawer. `presetContactIds` preselects the
 * associations for a task added from a contact's page; the contact list is
 * still fully editable there.
 */
export function TaskDrawer({
  task,
  open,
  onOpenChange,
  presetContactIds = [],
}: {
  task: CrmTask | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  presetContactIds?: readonly string[];
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <TaskDrawerForm
          task={task}
          presetContactIds={presetContactIds}
          onOpenChange={onOpenChange}
        />
      </SheetContent>
    </Sheet>
  );
}

/** Mounted only while the sheet is open, so its queries and form start fresh. */
function TaskDrawerForm({
  task,
  presetContactIds,
  onOpenChange,
}: {
  task: CrmTask | null;
  presetContactIds: readonly string[];
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const isAdd = task === null;
  const {
    data: { owner },
  } = useSuspenseQuery(orpc.owner.getCurrent.queryOptions());
  const [contactSearch, setContactSearch] = useState("");
  const { data: contactList } = useQuery(
    orpc.crm.listContacts.queryOptions({
      input: {
        search: contactSearch.trim() || undefined,
        filters: { groups: [] },
        page: 1,
        pageSize: 100,
      },
    }),
  );
  const contacts = contactList?.contacts ?? [];

  const form = useForm<TaskFormInput, unknown, TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: taskFormValues(task, presetContactIds),
  });
  const { errors, isSubmitting } = form.formState;
  const assigneeId = useWatch({ control: form.control, name: "assigneeId" });
  const contactIds = useWatch({ control: form.control, name: "contactIds" });
  const description = useWatch({ control: form.control, name: "description" });

  async function save(values: TaskFormValues, keepOpen: boolean) {
    const payload = taskSavePayload(values);
    const [error, saved] = await safe(
      task
        ? client.crm.updateTask({ id: task.id, ...payload })
        : client.crm.createTask(payload),
    );
    if (!saved) {
      form.setError("root", {
        message: crmErrorMessage(error, t("couldnTSaveThisTaskTryAgain")),
      });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: orpc.crm.listTasks.key() });
    if (keepOpen) {
      form.reset(taskFormValues(null, presetContactIds));
    } else {
      onOpenChange(false);
    }
  }

  // Enter in any field, or the save button, closes the drawer after saving.
  const submitAndClose = form.handleSubmit((values) => save(values, false));
  const submitAndAddAnother = form.handleSubmit((values) => save(values, true));

  return (
    <form
      onSubmit={submitAndClose}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <SheetHeader className="border-b">
        <SheetTitle>{isAdd ? t("addTask") : t("editTask")}</SheetTitle>
        <SheetDescription>{t("workToDoForOneOfYourContacts")}</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <Field data-invalid={!!errors.title}>
          <FieldLabel htmlFor="crm-task-title">{t("title")}</FieldLabel>
          <Input
            id="crm-task-title"
            maxLength={CRM_TASK_TITLE_MAX_LENGTH}
            autoComplete="off"
            placeholder={t("sendTheProposal")}
            aria-invalid={!!errors.title}
            {...form.register("title")}
          />
          <FieldError errors={[errors.title]} />
        </Field>
        <Field>
          <FieldLabel>{t("description")}</FieldLabel>
          <RichTextEditor
            ariaLabel={t("taskDescription")}
            placeholder={t("whatNeedsDoing")}
            value={description}
            onChange={(html) => {
              form.setValue("description", html, {
                shouldDirty: true,
                shouldValidate: true,
              });
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="crm-task-due">{t("dueDate")}</FieldLabel>
          <Input
            id="crm-task-due"
            type="datetime-local"
            {...form.register("dueAt")}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="crm-task-assignee">{t("assignee")}</FieldLabel>
          <Select
            value={assigneeId ?? ""}
            onValueChange={(value) => {
              if (value === null) return;
              void form.setValue("assigneeId", value, { shouldDirty: true });
            }}
          >
            <SelectTrigger id="crm-task-assignee" className="w-full">
              <span>
                {assigneeId === owner.id ? owner.name : t("unassigned")}
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">
                <span className="text-muted-foreground">{t("unassigned")}</span>
              </SelectItem>
              <SelectItem value={owner.id}>{owner.name}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel>{t("associatedContacts")}</FieldLabel>
          <Input
            value={contactSearch}
            onChange={(event) => setContactSearch(event.target.value)}
            placeholder={t("searchContacts")}
            className="mb-2"
          />
          <ScrollArea className="max-h-48 rounded-lg ring-1 ring-foreground/10">
            <div className="flex flex-col p-1.5">
              {contacts.length === 0 ? (
                <p className="p-2 text-[13px] text-muted-foreground">
                  {t("addAContactFirstToAssociateTasksWithIt")}
                </p>
              ) : (
                contacts.map((contact) => {
                  const checked = contactIds.includes(contact.id);
                  return (
                    <label
                      key={contact.id}
                      htmlFor={`crm-task-contact-${contact.id}`}
                      className="flex cursor-pointer items-center gap-2.5 rounded-md p-2 text-sm hover:bg-muted/60"
                    >
                      <Checkbox
                        id={`crm-task-contact-${contact.id}`}
                        checked={checked}
                        onCheckedChange={(next) => {
                          const nextIds = next
                            ? [...contactIds, contact.id]
                            : contactIds.filter((id) => id !== contact.id);
                          void form.setValue("contactIds", nextIds, {
                            shouldDirty: true,
                          });
                        }}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {contact.name}
                        {contact.companyName ? (
                          <span className="text-muted-foreground">
                            {" "}
                            · {contact.companyName}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </ScrollArea>
          <FieldError errors={[errors.contactIds]} />
        </Field>
        <FieldError errors={[errors.root]} />
      </div>
      <SheetFooter className="border-t">
        <div className="flex w-full items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            {t("cancel")}
          </Button>
          {isAdd ? (
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => void submitAndAddAnother()}
            >
              {t("saveAndAddAnother")}
            </Button>
          ) : null}
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}
            {isAdd ? t("addTask") : t("saveChanges")}
          </Button>
        </div>
      </SheetFooter>
    </form>
  );
}
