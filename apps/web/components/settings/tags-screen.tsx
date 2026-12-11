"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  PencilIcon,
  PlusIcon,
  SearchIcon,
  TagsIcon,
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
  FieldDescription,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@systemcraft/design-system/components";
import {
  CRM_TAG_NAME_MAX_LENGTH,
  saveCrmTagSchema,
  type CrmTag,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { crmErrorMessage, formatDate } from "@/features/crm/shared";

/**
 * The settings surface for the CRM's tags. Tags, their colors and every write
 * come from the existing CRM tag procedures; this is a settings-shaped table
 * over the same data the contact forms use.
 */
export function TagsScreen() {
  const t = useTranslations("settings");
  const cols = useTableColumns("settings-tags", [
    { id: "name", label: t("tags.name"), locked: true },
    { id: "color", label: t("tags.color") },
    { id: "created", label: t("tags.created") },
    { id: "actions", label: t("tags.actions"), locked: true },
  ]);
  const queryClient = useQueryClient();
  const {
    data: { tags },
  } = useSuspenseQuery(orpc.crm.listTags.queryOptions());
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<CrmTag | "create" | null>(null);
  const [deleting, setDeleting] = useState<CrmTag | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: orpc.crm.listTags.key() });
  };

  const needle = search.trim().toLowerCase();
  const rows = tags.filter(
    (tag) =>
      needle === "" ||
      tag.name.toLowerCase().includes(needle) ||
      (tag.color ?? "").toLowerCase().includes(needle),
  );

  const remove = async (tag: CrmTag) => {
    setDeleteError(null);
    const [error] = await safe(client.crm.deleteTag({ id: tag.id }));
    if (error) {
      setDeleteError(crmErrorMessage(error, t("tags.deleteFailed")));
      return;
    }
    setDeleting(null);
    invalidate();
  };

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("tags.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("tags.description")}
          </p>
        </div>
        <Button
          onClick={() => {
            setEditor("create");
          }}
        >
          <PlusIcon data-icon="inline-start" aria-hidden />
          {t("tags.createTag")}
        </Button>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">
          {t("tags.count", { count: rows.length })}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <ManageFieldsButton manager={cols.managerProps} />
          <InputGroup className="w-56 bg-background">
            <InputGroupAddon align="inline-start">
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("tags.searchPlaceholder")}
              aria-label={t("tags.searchLabel")}
            />
          </InputGroup>
        </span>
      </div>

      {rows.length === 0 ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TagsIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>
              {needle === ""
                ? t("tags.emptyTitle")
                : t("tags.emptySearchTitle")}
            </EmptyTitle>
            <EmptyDescription>
              {needle === ""
                ? t("tags.emptyDescription")
                : t("tags.emptySearchDescription")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">{t("tags.name")}</th>
                  {cols.isVisible("color") && (
                    <th className="px-4 py-3 font-medium">{t("tags.color")}</th>
                  )}
                  {cols.isVisible("created") && (
                    <th className="px-4 py-3 font-medium">
                      {t("tags.created")}
                    </th>
                  )}
                  <th className="px-4 py-3 text-right font-medium">
                    {t("tags.actions")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((tag) => (
                  <tr key={tag.id}>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2 font-medium">
                        {tag.color ? (
                          <span
                            aria-hidden
                            className="size-3 rounded-full ring-1 ring-foreground/10"
                            style={{ backgroundColor: tag.color }}
                          />
                        ) : null}
                        {tag.name}
                      </span>
                    </td>
                    {cols.isVisible("color") && (
                      <td className="px-4 py-3 text-muted-foreground">
                        {tag.color ?? "—"}
                      </td>
                    )}
                    {cols.isVisible("created") && (
                      <td className="px-4 py-3 text-muted-foreground">
                        {formatDate(tag.createdAt)}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <span className="flex justify-end gap-0.5">
                        <IconButton
                          label={t("tags.editLabel", { name: tag.name })}
                          onClick={() => setEditor(tag)}
                        >
                          <PencilIcon aria-hidden />
                        </IconButton>
                        <IconButton
                          label={t("tags.deleteLabel", { name: tag.name })}
                          onClick={() => {
                            setDeleteError(null);
                            setDeleting(tag);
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
        <TagDialog
          key={editor === "create" ? "create" : editor.id}
          tag={editor === "create" ? null : editor}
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
                {t("tags.deleteTitle", { name: deleting.name })}
              </DialogTitle>
              <DialogDescription>
                {t("tags.deleteDescription")}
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

function TagDialog({
  tag,
  onOpenChange,
}: {
  tag: CrmTag | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("settings");
  const queryClient = useQueryClient();
  const [name, setName] = useState(tag?.name ?? "");
  const [color, setColor] = useState<string | null>(tag?.color ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const colors: readonly { label: string; value: string }[] = [
    { label: t("tags.colors.blue"), value: "#2563eb" },
    { label: t("tags.colors.green"), value: "#15803d" },
    { label: t("tags.colors.amber"), value: "#b45309" },
    { label: t("tags.colors.red"), value: "#dc2626" },
    { label: t("tags.colors.purple"), value: "#7c3aed" },
    { label: t("tags.colors.slate"), value: "#64748b" },
  ];
  const swatches =
    color !== null && !colors.some((entry) => entry.value === color)
      ? [{ label: t("tags.currentColor"), value: color }, ...colors]
      : colors;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const parsed = saveCrmTagSchema.safeParse({ name: name.trim(), color });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t("tags.saveFailed"));
      return;
    }
    setSaving(true);
    const [saveError] = await safe(
      tag
        ? client.crm.updateTag({ id: tag.id, ...parsed.data })
        : client.crm.createTag(parsed.data),
    );
    setSaving(false);
    if (saveError) {
      setError(crmErrorMessage(saveError, t("tags.saveFailed")));
      return;
    }
    await queryClient.invalidateQueries({ queryKey: orpc.crm.listTags.key() });
    onOpenChange(false);
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent showCloseButton className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {tag ? t("tags.editTag") : t("tags.createTag")}
          </DialogTitle>
          <DialogDescription>
            {tag ? t("tags.editDescription") : t("tags.createDescription")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate>
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="settings-tag-name">
                {t("tags.name")}
              </FieldLabel>
              <Input
                id="settings-tag-name"
                value={name}
                maxLength={CRM_TAG_NAME_MAX_LENGTH}
                placeholder={t("tags.namePlaceholder")}
                autoFocus
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">{t("tags.color")}</legend>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-label={t("tags.noColor")}
                  aria-pressed={color === null}
                  onClick={() => setColor(null)}
                  className={`flex size-8 items-center justify-center rounded-full text-xs text-muted-foreground ring-1 ring-foreground/10 ${
                    color === null ? "ring-2 ring-primary" : ""
                  }`}
                >
                  —
                </button>
                {swatches.map((swatch) => (
                  <button
                    key={swatch.value}
                    type="button"
                    aria-label={swatch.label}
                    aria-pressed={color === swatch.value}
                    onClick={() => setColor(swatch.value)}
                    className={`size-8 rounded-full ring-1 ring-foreground/10 transition-colors duration-150 ease-out-expo outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none ${
                      color === swatch.value ? "ring-2 ring-primary" : ""
                    }`}
                    style={{ backgroundColor: swatch.value }}
                  />
                ))}
              </div>
              <FieldDescription>{t("tags.colorHint")}</FieldDescription>
            </fieldset>
            <Field>
              <FieldLabel>{t("tags.preview")}</FieldLabel>
              <span className="inline-flex w-fit items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs font-medium ring-1 ring-foreground/10">
                {color ? (
                  <span
                    aria-hidden
                    className="size-2 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                ) : null}
                {name.trim() || t("tags.name")}
              </span>
            </Field>
            {error !== null ? <FieldError>{error}</FieldError> : null}
          </div>
          <DialogFooter className="mt-5">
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
                : tag
                  ? t("common.saveChanges")
                  : t("tags.createTag")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
