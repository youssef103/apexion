"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArchiveIcon,
  LayersIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/components";
import {
  CRM_CUSTOM_FIELD_NAME_MAX_LENGTH,
  CRM_CUSTOM_FIELD_TYPES,
  saveCrmCustomFieldSchema,
  updateCrmCustomFieldSchema,
  type CrmCustomField,
  type CrmCustomFieldType,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { crmErrorMessage, formatDate } from "@/features/crm/shared";

type Editor = { mode: "create" } | { mode: "edit"; field: CrmCustomField };

/**
 * The settings surface for the CRM's contact custom fields. Fields, their
 * values and their types all come from the existing CRM procedures; the only
 * thing this screen adds is a settings-shaped presentation of them.
 */
export function CustomFieldsScreen() {
  const t = useTranslations("settings");
  const cols = useTableColumns("settings-custom-fields", [
    { id: "name", label: t("customFields.fieldName"), locked: true },
    { id: "object", label: t("customFields.object") },
    { id: "type", label: t("customFields.fieldType") },
    { id: "key", label: t("customFields.key") },
    { id: "created", label: t("customFields.created") },
    { id: "actions", label: t("customFields.actions"), locked: true },
  ]);
  const queryClient = useQueryClient();
  const {
    data: { customFields },
  } = useSuspenseQuery(orpc.crm.listCustomFields.queryOptions());
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [deleting, setDeleting] = useState<CrmCustomField | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listCustomFields.key(),
    });
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContacts.key(),
    });
  };

  const activeCount = customFields.filter(
    (field) => field.archivedAt === null,
  ).length;
  const needle = search.trim().toLowerCase();
  const rows = customFields.filter(
    (field) =>
      (showArchived || field.archivedAt === null) &&
      (needle === "" ||
        field.name.toLowerCase().includes(needle) ||
        field.slug.toLowerCase().includes(needle)),
  );

  const archive = async (field: CrmCustomField) => {
    setNotice(null);
    const [error] = await safe(client.crm.archiveCustomField({ id: field.id }));
    if (error) {
      setNotice(crmErrorMessage(error, t("customFields.archiveFailed")));
      return;
    }
    invalidate();
  };

  const remove = async (field: CrmCustomField) => {
    setDeleteError(null);
    const [error] = await safe(client.crm.deleteCustomField({ id: field.id }));
    if (error) {
      setDeleteError(crmErrorMessage(error, t("customFields.deleteFailed")));
      return;
    }
    setDeleting(null);
    invalidate();
  };

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("customFields.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("customFields.description")}
        </p>
      </header>

      <div
        className="flex flex-wrap items-center gap-2"
        aria-label={t("customFields.objectsLabel")}
      >
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
          <LayersIcon className="size-4" aria-hidden />
          {t("customFields.all", { count: customFields.length })}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-sm ring-1 ring-foreground/10">
          {t("customFields.contact", { count: activeCount })}
        </span>
        <span
          title={t("customFields.typeHint")}
          className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-sm text-muted-foreground opacity-60 ring-1 ring-foreground/10"
        >
          {t("customFields.opportunity")}
        </span>
        <span
          title={t("customFields.typeHint")}
          className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-sm text-muted-foreground opacity-60 ring-1 ring-foreground/10"
        >
          {t("customFields.company")}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">
          {t("customFields.count", { count: rows.length })}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <InputGroup className="w-56 bg-background">
            <InputGroupAddon align="inline-start">
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("customFields.searchPlaceholder")}
              aria-label={t("customFields.searchLabel")}
            />
          </InputGroup>
          <ManageFieldsButton manager={cols.managerProps} />
          <Button
            type="button"
            variant={showArchived ? "secondary" : "outline"}
            onClick={() => setShowArchived((value) => !value)}
          >
            {showArchived
              ? t("customFields.hideArchived")
              : t("customFields.showArchived")}
          </Button>
          <Button
            onClick={() => {
              setNotice(null);
              setEditor({ mode: "create" });
            }}
          >
            <PlusIcon data-icon="inline-start" aria-hidden />
            {t("customFields.createField")}
          </Button>
        </span>
      </div>

      {notice !== null ? (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LayersIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>
              {needle === ""
                ? t("customFields.emptyTitle")
                : t("customFields.emptySearchTitle")}
            </EmptyTitle>
            <EmptyDescription>
              {needle === ""
                ? t("customFields.emptyDescription")
                : t("customFields.emptySearchDescription")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">
                    {t("customFields.fieldName")}
                  </th>
                  {cols.isVisible("object") && (
                    <th className="px-4 py-3 font-medium">
                      {t("customFields.object")}
                    </th>
                  )}
                  {cols.isVisible("type") && (
                    <th className="px-4 py-3 font-medium">
                      {t("customFields.fieldType")}
                    </th>
                  )}
                  {cols.isVisible("key") && (
                    <th className="px-4 py-3 font-medium">
                      {t("customFields.key")}
                    </th>
                  )}
                  {cols.isVisible("created") && (
                    <th className="px-4 py-3 font-medium">
                      {t("customFields.created")}
                    </th>
                  )}
                  <th className="px-4 py-3 text-right font-medium">
                    {t("customFields.actions")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((field) => {
                  const archived = field.archivedAt !== null;
                  return (
                    <tr
                      key={field.id}
                      className={archived ? "opacity-60" : undefined}
                    >
                      <td className="px-4 py-3">
                        <span className="flex min-w-0 flex-col font-medium">
                          <span className="truncate">{field.name}</span>
                          <span className="truncate text-xs font-normal text-muted-foreground">
                            {field.slug}
                          </span>
                        </span>
                        {archived ? (
                          <Badge variant="secondary" className="mt-1">
                            {t("customFields.archived")}
                          </Badge>
                        ) : null}
                      </td>
                      {cols.isVisible("object") && (
                        <td className="px-4 py-3">
                          <Badge variant="outline">
                            {t("customFields.contactLabel")}
                          </Badge>
                        </td>
                      )}
                      {cols.isVisible("type") && (
                        <td className="px-4 py-3 text-muted-foreground">
                          {t(`customFields.types.${field.type}`)}
                          {field.type === "select" && field.options?.length
                            ? ` (${field.options.length})`
                            : ""}
                        </td>
                      )}
                      {cols.isVisible("key") && (
                        <td className="px-4 py-3">
                          <code className="text-xs text-muted-foreground">
                            {field.slug}
                          </code>
                        </td>
                      )}
                      {cols.isVisible("created") && (
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatDate(field.createdAt)}
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <span className="flex justify-end gap-0.5">
                          <IconButton
                            label={t("customFields.editLabel", {
                              name: field.name,
                            })}
                            onClick={() => {
                              setNotice(null);
                              setEditor({ mode: "edit", field });
                            }}
                          >
                            <PencilIcon aria-hidden />
                          </IconButton>
                          {archived ? null : (
                            <IconButton
                              label={t("customFields.archiveLabel", {
                                name: field.name,
                              })}
                              onClick={() => void archive(field)}
                            >
                              <ArchiveIcon aria-hidden />
                            </IconButton>
                          )}
                          <IconButton
                            label={t("customFields.deleteLabel", {
                              name: field.name,
                            })}
                            onClick={() => {
                              setNotice(null);
                              setDeleteError(null);
                              setDeleting(field);
                            }}
                          >
                            <Trash2Icon aria-hidden />
                          </IconButton>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editor !== null ? (
        <CustomFieldDrawer
          key={editor.mode === "create" ? "create" : editor.field.id}
          field={editor.mode === "edit" ? editor.field : null}
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
        />
      ) : null}

      {deleting !== null ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
        >
          <DialogContent showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>
                {t("customFields.deleteTitle", { name: deleting.name })}
              </DialogTitle>
              <DialogDescription>
                {t("customFields.deleteDescription")}
              </DialogDescription>
            </DialogHeader>
            {deleteError !== null ? (
              <FieldError>{deleteError}</FieldError>
            ) : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleting(null)}>
                {t("common.cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={() => void remove(deleting)}
              >
                {t("common.delete")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function CustomFieldDrawer({
  field,
  onOpenChange,
}: {
  field: CrmCustomField | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("settings");
  const queryClient = useQueryClient();
  const [name, setName] = useState(field?.name ?? "");
  const [type, setType] = useState<CrmCustomFieldType>(field?.type ?? "text");
  const [options, setOptions] = useState<string[]>(field?.options ?? [""]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const cleanName = name.trim();
    const cleanOptions =
      type === "select"
        ? options.map((option) => option.trim()).filter(Boolean)
        : undefined;
    if (type === "select" && (cleanOptions?.length ?? 0) === 0) {
      setError(t("customFields.addOptionError"));
      return;
    }
    if (field) {
      const parsed = updateCrmCustomFieldSchema.safeParse({
        name: cleanName,
        ...(type === "select" ? { options: cleanOptions } : {}),
      });
      if (!parsed.success) {
        setError(
          parsed.error.issues[0]?.message ?? t("customFields.saveFailed"),
        );
        return;
      }
      setSaving(true);
      const [saveError] = await safe(
        client.crm.updateCustomField({ id: field.id, ...parsed.data }),
      );
      setSaving(false);
      if (saveError) {
        setError(crmErrorMessage(saveError, t("customFields.saveFailed")));
        return;
      }
    } else {
      const parsed = saveCrmCustomFieldSchema.safeParse({
        name: cleanName,
        type,
        ...(type === "select" ? { options: cleanOptions } : {}),
      });
      if (!parsed.success) {
        setError(
          parsed.error.issues[0]?.message ?? t("customFields.saveFailed"),
        );
        return;
      }
      setSaving(true);
      const [saveError] = await safe(client.crm.createCustomField(parsed.data));
      setSaving(false);
      if (saveError) {
        setError(crmErrorMessage(saveError, t("customFields.saveFailed")));
        return;
      }
    }
    await queryClient.invalidateQueries({
      queryKey: orpc.crm.listCustomFields.key(),
    });
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContacts.key(),
    });
    onOpenChange(false);
  }

  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-2xl">
        <SheetHeader className="border-b px-4 py-4">
          <SheetTitle>
            {field
              ? t("customFields.editTitle")
              : t("customFields.createTitle")}
          </SheetTitle>
          <SheetDescription>
            {field
              ? t("customFields.editDescription")
              : t("customFields.createDescription")}
          </SheetDescription>
        </SheetHeader>
        <form onSubmit={(event) => void submit(event)} noValidate>
          <div className="grid gap-6 px-4 py-5 sm:grid-cols-[minmax(0,1fr)_14rem]">
            <div className="flex flex-col gap-4">
              <Field>
                <FieldLabel htmlFor="settings-field-type">
                  {t("customFields.fieldType")}
                </FieldLabel>
                <Select
                  value={type}
                  disabled={field !== null}
                  onValueChange={(value) => {
                    if (!value) return;
                    const next = value as CrmCustomFieldType;
                    setType(next);
                    setOptions(next === "select" ? [""] : []);
                  }}
                >
                  <SelectTrigger id="settings-field-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CRM_CUSTOM_FIELD_TYPES.map((item) => (
                      <SelectItem key={item} value={item}>
                        {t(`customFields.types.${item}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="settings-field-name">
                  {t("customFields.fieldName")}
                </FieldLabel>
                <Input
                  id="settings-field-name"
                  value={name}
                  maxLength={CRM_CUSTOM_FIELD_NAME_MAX_LENGTH}
                  placeholder={t("customFields.namePlaceholder")}
                  autoFocus
                  onChange={(event) => setName(event.target.value)}
                />
                <span className="text-right text-xs text-muted-foreground">
                  {name.length}/{CRM_CUSTOM_FIELD_NAME_MAX_LENGTH}
                </span>
              </Field>
              {type === "select" ? (
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-2 text-sm font-medium">
                    {t("customFields.options")}
                  </legend>
                  {options.map((option, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <Input
                        value={option}
                        placeholder={t("customFields.optionLabel", {
                          number: index + 1,
                        })}
                        aria-label={t("customFields.optionLabel", {
                          number: index + 1,
                        })}
                        onChange={(event) =>
                          setOptions((current) =>
                            current.map((entry, i) =>
                              i === index ? event.target.value : entry,
                            ),
                          )
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("customFields.removeOption", {
                          number: index + 1,
                        })}
                        disabled={options.length <= 1}
                        onClick={() =>
                          setOptions((current) =>
                            current.filter((_, i) => i !== index),
                          )
                        }
                      >
                        <XIcon aria-hidden />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="self-start"
                    onClick={() => setOptions((current) => [...current, ""])}
                  >
                    <PlusIcon data-icon="inline-start" aria-hidden />
                    {t("customFields.addOption")}
                  </Button>
                </fieldset>
              ) : null}
              {error !== null ? <FieldError>{error}</FieldError> : null}
            </div>
            <aside
              className="flex flex-col gap-3 rounded-xl bg-muted/40 p-4 ring-1 ring-foreground/10"
              aria-label={t("customFields.livePreview")}
            >
              <h3 className="text-sm font-medium">
                {t("customFields.livePreview")}
              </h3>
              <Field>
                <FieldLabel htmlFor="customfieldsscreen-fieldname">
                  {t("customFields.fieldName")}
                </FieldLabel>
                <Input
                  id="customfieldsscreen-fieldname"
                  disabled
                  type={
                    type === "date"
                      ? "date"
                      : type === "number"
                        ? "number"
                        : "text"
                  }
                  placeholder={
                    type === "select"
                      ? name.trim() || t("customFields.chooseOption")
                      : name.trim() || t("customFields.fieldValue")
                  }
                  aria-label={t("customFields.fieldPreviewLabel")}
                />
                {type === "select" &&
                options.some((option) => option.trim()) ? (
                  <p className="text-xs text-muted-foreground">
                    {options
                      .map((option) => option.trim())
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
              </Field>
            </aside>
          </div>
          <SheetFooter className="border-t px-4 py-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving
                ? t("common.saving")
                : field
                  ? t("common.saveChanges")
                  : t("customFields.createField")}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
