"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  Loader2Icon,
  MailIcon,
  MessageCircleIcon,
  SendIcon,
  SmartphoneIcon,
} from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  RichTextContent,
  RichTextEditor,
} from "@/components/ui/rich-text/rich-text-editor";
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
  crmTaskPrioritySchema,
  saveCrmTaskSchema,
  type CrmTask,
  type SaveCrmTaskInput,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";
import {
  isoToLocalInput,
  localInputToIso,
  taskPriorityLabels,
} from "@/features/crm/shared";

const taskFormSchema = z.object({
  title: saveCrmTaskSchema.shape.title,
  description: z.string(),
  /** A `datetime-local` value or "" for no due date. */
  dueAt: z.string(),
  /** "" is unassigned; the only member in v1 is the workspace's owner. */
  assigneeId: z.union([z.literal(""), z.string().uuid()]),
  contactIds: z.array(z.string().uuid()),
  /** "" keeps the default: the board's first column on create. */
  columnId: z.string(),
  priority: crmTaskPrioritySchema,
  tagIds: z.array(z.string().uuid()),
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
    columnId: task?.columnId ?? "",
    priority: task?.priority ?? "none",
    tagIds: task?.tagIds ?? [],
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
    ...(values.columnId === "" ? {} : { columnId: values.columnId }),
    priority: values.priority,
    tagIds: values.tagIds,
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
  defaultBoardId = null,
}: {
  task: CrmTask | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  presetContactIds?: readonly string[];
  /** The board whose columns the new task can be placed in. */
  defaultBoardId?: string | null;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <TaskDrawerForm
          task={task}
          presetContactIds={presetContactIds}
          defaultBoardId={defaultBoardId}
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
  defaultBoardId,
  onOpenChange,
}: {
  task: CrmTask | null;
  presetContactIds: readonly string[];
  defaultBoardId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("crm");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const isAdd = task === null;
  const {
    data: { owner },
  } = useSuspenseQuery(orpc.owner.getCurrent.queryOptions());
  const [contactSearch, setContactSearch] = useState("");
  const [contactQuery, setContactQuery] = useState("");
  const [newTag, setNewTag] = useState("");
  const [creatingTag, setCreatingTag] = useState(false);
  const [tagError, setTagError] = useState<string | null>(null);
  const [commentBody, setCommentBody] = useState("");
  const [messageBody, setMessageBody] = useState("");
  const [messageContactId, setMessageContactId] = useState("");
  const [messageChannel, setMessageChannel] = useState<"email" | "sms">(
    "email",
  );
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );
  const { data: contactList, isPending } = useQuery(
    orpc.crm.listContacts.queryOptions({
      input: {
        search: contactQuery.trim() || undefined,
        filters: { groups: [] },
        page: 1,
        pageSize: 100,
      },
      placeholderData: keepPreviousData,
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
  const columnIdValue = useWatch({ control: form.control, name: "columnId" });
  const priority = useWatch({ control: form.control, name: "priority" });
  const tagIds = useWatch({ control: form.control, name: "tagIds" });
  const { data: tagsData } = useQuery(orpc.crm.listTags.queryOptions());
  const tags = tagsData?.tags ?? [];
  const { data: boardsData } = useQuery(orpc.crm.listTaskBoards.queryOptions());
  const boards = boardsData?.boards ?? [];
  const boardForColumns =
    boards.find(
      (board) => board.id === (task?.boardId ?? defaultBoardId ?? ""),
    ) ??
    boards[0] ??
    null;
  const columnOptions = boardForColumns?.columns ?? [];
  const selectedColumn =
    columnOptions.find((column) => column.id === columnIdValue) ?? null;
  const { data: activityData } = useQuery(
    orpc.crm.listTaskActivities.queryOptions({
      input: { taskId: task?.id ?? "00000000-0000-0000-0000-000000000000" },
      enabled: task !== null,
    }),
  );
  const activities = activityData?.activities ?? [];

  // Contacts already on the task stay visible while a search narrows the list,
  // so a saved association can always be seen and cleared.
  const selectedOutsideResults = (task?.contacts ?? []).filter(
    (contact) =>
      contactIds.includes(contact.id) &&
      !contacts.some((listed) => listed.id === contact.id),
  );

  function contactRow(id: string, name: string, companyName?: string | null) {
    const checked = contactIds.includes(id);
    return (
      <label
        key={id}
        htmlFor={`crm-task-contact-${id}`}
        className="flex cursor-pointer items-center gap-2.5 rounded-md p-2 text-sm hover:bg-muted/60"
      >
        <Checkbox
          id={`crm-task-contact-${id}`}
          checked={checked}
          onCheckedChange={(next) => {
            const nextIds = next
              ? [...contactIds, id]
              : contactIds.filter((contactId) => contactId !== id);
            void form.setValue("contactIds", nextIds, { shouldDirty: true });
          }}
        />
        <span className="min-w-0 flex-1 truncate">
          {name}
          {companyName ? (
            <span className="text-muted-foreground"> · {companyName}</span>
          ) : null}
        </span>
      </label>
    );
  }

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

  async function createTag() {
    const name = newTag.trim();
    if (name === "") return;
    setCreatingTag(true);
    setTagError(null);
    const [error, tag] = await safe(
      client.crm.createTag({ name, color: null }),
    );
    setCreatingTag(false);
    if (!tag) {
      setTagError(crmErrorMessage(error, t("couldnTCreateThisTag")));
      return;
    }
    void queryClient.setQueryData(orpc.crm.listTags.queryKey(), (current) =>
      current ? { tags: [...current.tags, tag] } : { tags: [tag] },
    );
    void form.setValue("tagIds", [...tagIds, tag.id], { shouldDirty: true });
    setNewTag("");
  }

  async function addComment() {
    if (!task || commentBody.trim() === "") return;
    const [error, activity] = await safe(
      client.crm.createTaskComment({ taskId: task.id, body: commentBody }),
    );
    if (!activity) {
      form.setError("root", {
        message: crmErrorMessage(error, t("couldnTSendThisMessageTryAgain")),
      });
      return;
    }
    setCommentBody("");
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listTaskActivities.key({ input: { taskId: task.id } }),
    });
  }

  async function sendCustomerMessage() {
    if (!task || messageContactId === "" || messageBody.trim() === "") return;
    const [error, activity] = await safe(
      client.crm.sendTaskMessage({
        taskId: task.id,
        contactId: messageContactId,
        channel: messageChannel,
        body: messageBody,
      }),
    );
    if (!activity) {
      form.setError("root", {
        message: crmErrorMessage(error, t("couldnTSendThisMessageTryAgain")),
      });
      return;
    }
    setMessageBody("");
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listTaskActivities.key({ input: { taskId: task.id } }),
    });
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
            ai="note"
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
          <FieldLabel htmlFor="crm-task-column">{t("taskColumn")}</FieldLabel>
          <Select
            value={columnIdValue}
            onValueChange={(value) => {
              if (typeof value !== "string") return;
              void form.setValue("columnId", value, { shouldDirty: true });
            }}
          >
            <SelectTrigger id="crm-task-column" className="w-full">
              <span>
                {selectedColumn?.name ?? task?.columnName ?? t("toDo")}
              </span>
            </SelectTrigger>
            <SelectContent>
              {columnOptions.map((column) => (
                <SelectItem key={column.id} value={column.id}>
                  {column.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="crm-task-priority">{t("priority")}</FieldLabel>
          <Select
            value={priority}
            onValueChange={(value) => {
              if (
                value !== "none" &&
                value !== "low" &&
                value !== "medium" &&
                value !== "high" &&
                value !== "urgent"
              ) {
                return;
              }
              void form.setValue("priority", value, { shouldDirty: true });
            }}
          >
            <SelectTrigger id="crm-task-priority" className="w-full">
              <span>{taskPriorityLabels(t)[priority]}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">
                <span className="text-muted-foreground">
                  {t("priorityNone")}
                </span>
              </SelectItem>
              <SelectItem value="low">{t("priorityLow")}</SelectItem>
              <SelectItem value="medium">{t("priorityMedium")}</SelectItem>
              <SelectItem value="high">{t("priorityHigh")}</SelectItem>
              <SelectItem value="urgent">{t("priorityUrgent")}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="taskdrawer-associatedcontacts">
            {t("associatedContacts")}
          </FieldLabel>
          <Input
            id="taskdrawer-associatedcontacts"
            value={contactSearch}
            onChange={(event) => {
              const value = event.target.value;
              setContactSearch(value);
              if (searchTimer.current) clearTimeout(searchTimer.current);
              searchTimer.current = setTimeout(
                () => setContactQuery(value),
                250,
              );
            }}
            placeholder={t("searchContacts")}
            className="mb-2"
          />
          <ScrollArea className="max-h-48 rounded-lg ring-1 ring-foreground/10">
            <div className="flex flex-col p-1.5">
              {selectedOutsideResults.map((contact) =>
                contactRow(contact.id, contact.name),
              )}
              {isPending && !contactList ? (
                <p className="flex items-center gap-2 p-2 text-[13px] text-muted-foreground">
                  <Loader2Icon className="size-3.5 animate-spin" aria-hidden />
                  {tc("loading")}
                </p>
              ) : contacts.length === 0 ? (
                <p className="p-2 text-[13px] text-muted-foreground">
                  {contactQuery.trim()
                    ? t("noContactsMatchYourSearch")
                    : t("addAContactFirstToAssociateTasksWithIt")}
                </p>
              ) : (
                contacts.map((contact) =>
                  contactRow(contact.id, contact.name, contact.companyName),
                )
              )}
            </div>
          </ScrollArea>
          <FieldError errors={[errors.contactIds]} />
        </Field>
        <Field>
          <FieldLabel>{t("tags")}</FieldLabel>
          <div className="flex gap-2">
            <Input
              value={newTag}
              onChange={(event) => setNewTag(event.target.value)}
              placeholder={t("tagName")}
              maxLength={60}
              aria-label={t("tagName")}
            />
            <Button
              type="button"
              variant="outline"
              disabled={creatingTag || newTag.trim() === ""}
              onClick={() => void createTag()}
            >
              {creatingTag ? (
                <Loader2Icon className="animate-spin" aria-hidden />
              ) : null}
              {t("createTag")}
            </Button>
          </div>
          {tagError !== null ? <FieldError>{tagError}</FieldError> : null}
          {tags.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">
              {t("addATagFirstToLabelTasks")}
            </p>
          ) : (
            <ScrollArea className="max-h-36 rounded-lg ring-1 ring-foreground/10">
              <div className="flex flex-col p-1.5">
                {tags.map((tag) => {
                  const checked = tagIds.includes(tag.id);
                  return (
                    <label
                      key={tag.id}
                      htmlFor={`crm-task-tag-${tag.id}`}
                      className="flex cursor-pointer items-center gap-2.5 rounded-md p-2 text-sm hover:bg-muted/60"
                    >
                      <Checkbox
                        id={`crm-task-tag-${tag.id}`}
                        checked={checked}
                        onCheckedChange={(next) => {
                          const nextIds = next
                            ? [...tagIds, tag.id]
                            : tagIds.filter((tagId) => tagId !== tag.id);
                          void form.setValue("tagIds", nextIds, {
                            shouldDirty: true,
                          });
                        }}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {tag.name}
                      </span>
                    </label>
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </Field>
        {task ? (
          <div className="flex flex-col gap-3 border-t pt-4">
            <div className="flex items-center gap-2">
              <MessageCircleIcon
                className="size-4 text-muted-foreground"
                aria-hidden
              />
              <FieldLabel>{t("internalComment")}</FieldLabel>
            </div>
            <RichTextEditor
              ai="note"
              value={commentBody}
              onChange={setCommentBody}
              placeholder={t("typeAMessage")}
              ariaLabel={t("internalComment")}
              minHeight="5rem"
              maxHtmlLength={5000}
            />
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                disabled={commentBody.trim() === ""}
                onClick={() => void addComment()}
              >
                <MessageCircleIcon data-icon="inline-start" aria-hidden />
                {t("addComment")}
              </Button>
            </div>
            {activities.length > 0 ? (
              <div className="flex flex-col gap-2">
                {activities.map((activity) => (
                  <div
                    key={activity.id}
                    className="rounded-lg bg-muted/50 px-3 py-2 text-sm"
                  >
                    <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                      {activity.kind === "customer_message" ? (
                        activity.channel === "email" ? (
                          <MailIcon className="size-3.5" aria-hidden />
                        ) : (
                          <SmartphoneIcon className="size-3.5" aria-hidden />
                        )
                      ) : (
                        <MessageCircleIcon className="size-3.5" aria-hidden />
                      )}
                      {activity.kind === "customer_message"
                        ? t("message")
                        : t("internalComment")}
                    </div>
                    {activity.kind === "customer_message" ? (
                      <p className="whitespace-pre-wrap">{activity.body}</p>
                    ) : (
                      <RichTextContent html={activity.body} />
                    )}
                  </div>
                ))}
              </div>
            ) : null}
            <div className="border-t pt-3">
              <FieldLabel htmlFor="taskdrawer-sendmessage">
                {t("sendMessage")}
              </FieldLabel>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <Select
                  value={messageContactId}
                  onValueChange={(value) => setMessageContactId(value ?? "")}
                >
                  <SelectTrigger id="taskdrawer-sendmessage">
                    <span>
                      {task.contacts.find(
                        (contact) => contact.id === messageContactId,
                      )?.name ?? t("associatedContacts")}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    {task.contacts.map((contact) => (
                      <SelectItem key={contact.id} value={contact.id}>
                        {contact.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={messageChannel}
                  onValueChange={(value) => {
                    if (value === "email" || value === "sms")
                      setMessageChannel(value);
                  }}
                >
                  <SelectTrigger>
                    <span>
                      {messageChannel === "email" ? "Email" : t("textMessages")}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="email">Email</SelectItem>
                    <SelectItem value="sms">{t("textMessages")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="mt-2 flex gap-2">
                <Input
                  value={messageBody}
                  onChange={(event) => setMessageBody(event.target.value)}
                  placeholder={t("typeAMessage")}
                />
                <Button
                  type="button"
                  size="icon-sm"
                  aria-label={t("sendMessage")}
                  disabled={
                    messageContactId === "" || messageBody.trim() === ""
                  }
                  onClick={() => void sendCustomerMessage()}
                >
                  <SendIcon aria-hidden />
                </Button>
              </div>
            </div>
          </div>
        ) : null}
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
