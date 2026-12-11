"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  FolderPlusIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import {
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
  Textarea,
} from "@systemcraft/design-system/components";
import {
  CUSTOM_VALUE_FOLDER_NAME_MAX_LENGTH,
  CUSTOM_VALUE_KEY_MAX_LENGTH,
  CUSTOM_VALUE_NAME_MAX_LENGTH,
  CUSTOM_VALUE_VALUE_MAX_LENGTH,
  createCustomValueFolderSchema,
  saveCustomValueSchema,
  updateCustomValueFolderSchema,
  updateCustomValueSchema,
  type CustomValue,
  type CustomValueFolder,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";

type Editor = { mode: "create" } | { mode: "edit"; value: CustomValue };
type FolderEditor =
  { mode: "create" } | { mode: "edit"; folder: CustomValueFolder };

function errorMessage(
  error: { message?: string } | null | undefined,
  fallback: string,
): string {
  return error?.message ?? fallback;
}

/**
 * The settings surface for workspace-global custom values, with folder
 * grouping. Every write goes through the contract-first customValues procedures.
 */
export function CustomValuesScreen() {
  const t = useTranslations("settings");
  const cols = useTableColumns("settings-custom-values", [
    { id: "name", label: t("customValues.name"), locked: true },
    { id: "folder", label: t("customValues.folder") },
    { id: "key", label: t("customValues.key") },
    { id: "value", label: t("customValues.value") },
    { id: "actions", label: t("customValues.actions"), locked: true },
  ]);
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(orpc.customValues.list.queryOptions());
  const [search, setSearch] = useState("");
  const [folderFilter, setFolderFilter] = useState("all");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [folderEditor, setFolderEditor] = useState<FolderEditor | null>(null);
  const [deletingValue, setDeletingValue] = useState<CustomValue | null>(null);
  const [deletingFolder, setDeletingFolder] =
    useState<CustomValueFolder | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function invalidate() {
    void queryClient.invalidateQueries({
      queryKey: orpc.customValues.list.key(),
    });
    void queryClient.invalidateQueries({ queryKey: orpc.auditLogs.list.key() });
  }

  const needle = search.trim().toLowerCase();
  const rows = data.values.filter(
    (value) =>
      (folderFilter === "all" ||
        (folderFilter === "none"
          ? value.folderId === null
          : value.folderId === folderFilter)) &&
      (needle === "" ||
        [value.name, value.key, value.value, value.folderName ?? ""].some(
          (field) => field.toLowerCase().includes(needle),
        )),
  );

  async function removeValue(value: CustomValue) {
    setActionError(null);
    const [error] = await safe(client.customValues.delete({ id: value.id }));
    if (error) {
      setActionError(errorMessage(error, t("customValues.deleteFailed")));
      return;
    }
    setDeletingValue(null);
    invalidate();
  }

  async function removeFolder(folder: CustomValueFolder) {
    setActionError(null);
    const [error] = await safe(
      client.customValues.deleteFolder({ id: folder.id }),
    );
    if (error) {
      setActionError(errorMessage(error, t("customValues.folderSaveFailed")));
      return;
    }
    if (folderFilter === folder.id) setFolderFilter("all");
    setDeletingFolder(null);
    invalidate();
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("customValues.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("customValues.description")}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
        <span className="text-sm font-medium">{t("customValues.folders")}</span>
        {data.folders.length === 0 ? (
          <span className="text-sm text-muted-foreground">
            {t("customValues.noFolders")}
          </span>
        ) : (
          data.folders.map((folder) => (
            <span
              key={folder.id}
              className="inline-flex items-center gap-0.5 rounded-full bg-muted px-2 py-0.5 text-sm"
            >
              {folder.name}
              <IconButton
                label={t("customValues.renameFolderLabel", {
                  name: folder.name,
                })}
                variant="ghost"
                size="icon-xs"
                onClick={() => {
                  setActionError(null);
                  setFolderEditor({ mode: "edit", folder });
                }}
              >
                <PencilIcon aria-hidden />
              </IconButton>
              <IconButton
                label={t("customValues.deleteLabel", { name: folder.name })}
                variant="ghost"
                size="icon-xs"
                onClick={() => {
                  setActionError(null);
                  setDeletingFolder(folder);
                }}
              >
                <Trash2Icon aria-hidden />
              </IconButton>
            </span>
          ))
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={() => {
            setActionError(null);
            setFolderEditor({ mode: "create" });
          }}
        >
          <FolderPlusIcon data-icon="inline-start" aria-hidden />
          {t("customValues.newFolder")}
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">
          {t("customValues.count", { count: rows.length })}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <InputGroup className="w-56 bg-background">
            <InputGroupAddon align="inline-start">
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("customValues.searchPlaceholder")}
              aria-label={t("customValues.searchLabel")}
            />
          </InputGroup>
          <Select
            value={folderFilter}
            onValueChange={(value) => setFolderFilter(value ?? "all")}
          >
            <SelectTrigger
              aria-label={t("customValues.filterLabel")}
              className="w-40"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t("customValues.allFolders")}
              </SelectItem>
              <SelectItem value="none">{t("customValues.noFolder")}</SelectItem>
              {data.folders.map((folder) => (
                <SelectItem key={folder.id} value={folder.id}>
                  {folder.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ManageFieldsButton manager={cols.managerProps} />
          <Button
            onClick={() => {
              setNotice(null);
              setActionError(null);
              setEditor({ mode: "create" });
            }}
          >
            <PlusIcon data-icon="inline-start" aria-hidden />
            {t("customValues.newCustomValue")}
          </Button>
        </span>
      </div>

      {notice !== null ? (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
      {actionError !== null ? (
        <FieldError role="alert">{actionError}</FieldError>
      ) : null}

      {rows.length === 0 ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FolderPlusIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>
              {needle === "" && folderFilter === "all"
                ? t("customValues.emptyTitle")
                : t("customValues.emptySearchTitle")}
            </EmptyTitle>
            <EmptyDescription>
              {needle === "" && folderFilter === "all"
                ? t("customValues.emptyDescription")
                : t("customValues.emptySearchDescription")}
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
                    {t("customValues.name")}
                  </th>
                  {cols.isVisible("folder") && (
                    <th className="px-4 py-3 font-medium">
                      {t("customValues.folder")}
                    </th>
                  )}
                  {cols.isVisible("key") && (
                    <th className="px-4 py-3 font-medium">
                      {t("customValues.key")}
                    </th>
                  )}
                  {cols.isVisible("value") && (
                    <th className="px-4 py-3 font-medium">
                      {t("customValues.value")}
                    </th>
                  )}
                  <th className="px-4 py-3 text-right font-medium">
                    {t("customValues.actions")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((value) => (
                  <tr key={value.id}>
                    <td className="px-4 py-3 font-medium">{value.name}</td>
                    {cols.isVisible("folder") && (
                      <td className="px-4 py-3 text-muted-foreground">
                        {value.folderName ?? "—"}
                      </td>
                    )}
                    {cols.isVisible("key") && (
                      <td className="px-4 py-3">
                        <code className="text-xs text-muted-foreground">
                          {value.key}
                        </code>
                      </td>
                    )}
                    {cols.isVisible("value") && (
                      <td className="max-w-sm px-4 py-3">
                        <span className="line-clamp-2 text-muted-foreground">
                          {value.value || "—"}
                        </span>
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <span className="flex justify-end gap-0.5">
                        <IconButton
                          label={t("customValues.editLabel", {
                            name: value.name,
                          })}
                          onClick={() => {
                            setNotice(null);
                            setActionError(null);
                            setEditor({ mode: "edit", value });
                          }}
                        >
                          <PencilIcon aria-hidden />
                        </IconButton>
                        <IconButton
                          label={t("customValues.deleteLabel", {
                            name: value.name,
                          })}
                          onClick={() => {
                            setNotice(null);
                            setActionError(null);
                            setDeletingValue(value);
                          }}
                        >
                          <Trash2Icon aria-hidden />
                        </IconButton>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editor !== null ? (
        <CustomValueDrawer
          key={editor.mode === "create" ? "create" : editor.value.id}
          value={editor.mode === "edit" ? editor.value : null}
          folders={data.folders}
          onSaved={(message) => {
            setNotice(message);
            invalidate();
          }}
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
        />
      ) : null}

      {folderEditor !== null ? (
        <FolderDrawer
          key={
            folderEditor.mode === "create" ? "create" : folderEditor.folder.id
          }
          folder={folderEditor.mode === "edit" ? folderEditor.folder : null}
          onSaved={(message) => {
            setNotice(message);
            invalidate();
          }}
          onOpenChange={(open) => {
            if (!open) setFolderEditor(null);
          }}
        />
      ) : null}

      {deletingValue !== null ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDeletingValue(null);
          }}
        >
          <DialogContent showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>
                {t("customValues.deleteTitle", { name: deletingValue.name })}
              </DialogTitle>
              <DialogDescription>
                {t("customValues.deleteDescription")}
              </DialogDescription>
            </DialogHeader>
            {actionError !== null ? (
              <FieldError>{actionError}</FieldError>
            ) : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeletingValue(null)}>
                {t("common.cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={() => void removeValue(deletingValue)}
              >
                {t("common.delete")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {deletingFolder !== null ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDeletingFolder(null);
          }}
        >
          <DialogContent showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>
                {t("customValues.deleteFolderTitle", {
                  name: deletingFolder.name,
                })}
              </DialogTitle>
              <DialogDescription>
                {t("customValues.deleteFolderDescription")}
              </DialogDescription>
            </DialogHeader>
            {actionError !== null ? (
              <FieldError>{actionError}</FieldError>
            ) : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeletingFolder(null)}>
                {t("common.cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={() => void removeFolder(deletingFolder)}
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

function CustomValueDrawer({
  value,
  folders,
  onSaved,
  onOpenChange,
}: {
  value: CustomValue | null;
  folders: CustomValueFolder[];
  onSaved: (message: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("settings");
  const [name, setName] = useState(value?.name ?? "");
  const [key, setKey] = useState(value?.key ?? "");
  const [folderId, setFolderId] = useState(value?.folderId ?? "none");
  const [entryValue, setEntryValue] = useState(value?.value ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const save = {
      name: name.trim(),
      key: key.trim(),
      value: entryValue,
      folderId: folderId === "none" ? null : folderId,
    };
    let saveError: { message?: string } | null = null;
    setSaving(true);
    if (value) {
      const parsed = updateCustomValueSchema.safeParse({
        id: value.id,
        ...save,
      });
      if (!parsed.success) {
        setSaving(false);
        setError(
          parsed.error.issues[0]?.message ?? t("customValues.saveFailed"),
        );
        return;
      }
      [saveError] = await safe(client.customValues.update(parsed.data));
    } else {
      const parsed = saveCustomValueSchema.safeParse(save);
      if (!parsed.success) {
        setSaving(false);
        setError(
          parsed.error.issues[0]?.message ?? t("customValues.saveFailed"),
        );
        return;
      }
      [saveError] = await safe(client.customValues.create(parsed.data));
    }
    setSaving(false);
    if (saveError) {
      setError(errorMessage(saveError, t("customValues.saveFailed")));
      return;
    }
    onSaved(
      value ? t("customValues.valueUpdated") : t("customValues.valueCreated"),
    );
    onOpenChange(false);
  }

  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        <SheetHeader className="border-b px-4 py-4">
          <SheetTitle>
            {value
              ? t("customValues.editTitle")
              : t("customValues.createTitle")}
          </SheetTitle>
          <SheetDescription>
            {t("customValues.drawerDescription")}
          </SheetDescription>
        </SheetHeader>
        <form onSubmit={(event) => void submit(event)} noValidate>
          <div className="flex flex-col gap-4 px-4 py-5">
            <Field>
              <FieldLabel htmlFor="settings-custom-value-name">
                {t("customValues.name")}
              </FieldLabel>
              <Input
                id="settings-custom-value-name"
                value={name}
                maxLength={CUSTOM_VALUE_NAME_MAX_LENGTH}
                placeholder={t("customValues.namePlaceholder")}
                autoFocus
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="settings-custom-value-folder">
                {t("customValues.folder")}
              </FieldLabel>
              <Select
                value={folderId}
                onValueChange={(next) => setFolderId(next ?? "none")}
              >
                <SelectTrigger id="settings-custom-value-folder">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    {t("customValues.noFolder")}
                  </SelectItem>
                  {folders.map((folder) => (
                    <SelectItem key={folder.id} value={folder.id}>
                      {folder.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="settings-custom-value-key">
                {t("customValues.key")}
              </FieldLabel>
              <Input
                id="settings-custom-value-key"
                value={key}
                maxLength={CUSTOM_VALUE_KEY_MAX_LENGTH}
                placeholder="business_hours"
                onChange={(event) => setKey(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t("customValues.keyHint")}
              </p>
            </Field>
            <Field>
              <FieldLabel htmlFor="settings-custom-value-value">
                {t("customValues.value")}
              </FieldLabel>
              <Textarea
                id="settings-custom-value-value"
                value={entryValue}
                maxLength={CUSTOM_VALUE_VALUE_MAX_LENGTH}
                placeholder={t("customValues.valuePlaceholder")}
                rows={5}
                onChange={(event) => setEntryValue(event.target.value)}
              />
            </Field>
            {error !== null ? <FieldError>{error}</FieldError> : null}
          </div>
          <SheetFooter className="border-t px-4 py-4">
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
                : value
                  ? t("common.saveChanges")
                  : t("customValues.createValue")}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function FolderDrawer({
  folder,
  onSaved,
  onOpenChange,
}: {
  folder: CustomValueFolder | null;
  onSaved: (message: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("settings");
  const [name, setName] = useState(folder?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    let saveError: { message?: string } | null = null;
    setSaving(true);
    if (folder) {
      const parsed = updateCustomValueFolderSchema.safeParse({
        id: folder.id,
        name: name.trim(),
      });
      if (!parsed.success) {
        setSaving(false);
        setError(
          parsed.error.issues[0]?.message ?? t("customValues.folderSaveFailed"),
        );
        return;
      }
      [saveError] = await safe(client.customValues.renameFolder(parsed.data));
    } else {
      const parsed = createCustomValueFolderSchema.safeParse({
        name: name.trim(),
      });
      if (!parsed.success) {
        setSaving(false);
        setError(
          parsed.error.issues[0]?.message ?? t("customValues.folderSaveFailed"),
        );
        return;
      }
      [saveError] = await safe(client.customValues.createFolder(parsed.data));
    }
    setSaving(false);
    if (saveError) {
      setError(errorMessage(saveError, t("customValues.folderSaveFailed")));
      return;
    }
    onSaved(
      folder
        ? t("customValues.folderRenamed")
        : t("customValues.folderCreated"),
    );
    onOpenChange(false);
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {folder
              ? t("customValues.renameFolder")
              : t("customValues.newFolder")}
          </DialogTitle>
          <DialogDescription>
            {t("customValues.folderDescription")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate>
          <Field>
            <FieldLabel htmlFor="settings-custom-value-folder-name">
              {t("customValues.folderName")}
            </FieldLabel>
            <Input
              id="settings-custom-value-folder-name"
              value={name}
              maxLength={CUSTOM_VALUE_FOLDER_NAME_MAX_LENGTH}
              placeholder={t("customValues.folderPlaceholder")}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          {error !== null ? <FieldError>{error}</FieldError> : null}
          <DialogFooter>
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
                : folder
                  ? t("customValues.rename")
                  : t("common.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
