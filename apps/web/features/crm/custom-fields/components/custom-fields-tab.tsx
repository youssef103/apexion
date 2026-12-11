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
} from "lucide-react";
import { useState } from "react";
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
  FieldError,
  IconButton,
} from "@systemcraft/design-system/components";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@systemcraft/design-system/ui/input-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/ui/table";
import type { CrmCustomField, CrmCustomFieldType } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";
import { CustomFieldForm } from "./custom-field-form";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";

const TYPE_LABELS = (
  t: (key: string) => string,
): Record<CrmCustomFieldType, string> => ({
  text: "Text",
  number: "Number",
  date: t("date"),
  select: "Select",
});

type Editor = { mode: "create" } | { mode: "edit"; field: CrmCustomField };

/**
 * The custom fields tab: every field the contact forms and tables can use,
 * with create, rename, archive and delete. Archived fields remain available
 * behind the archived toggle until they're deleted.
 */
export function CustomFieldsTab() {
  const t = useTranslations("crm");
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
    // The contacts table builds its columns and filters from the fields.
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContacts.key(),
    });
  };

  const needle = search.trim().toLowerCase();
  const rows = customFields.filter(
    (field) =>
      (showArchived || field.archivedAt === null) &&
      (needle === "" ||
        field.name.toLowerCase().includes(needle) ||
        field.slug.toLowerCase().includes(needle)),
  );

  const cols = useTableColumns("crm-custom-fields", [
    { id: "fieldName", label: t("fieldName"), locked: true },
    { id: "fieldType", label: t("fieldType") },
    { id: "folder", label: t("folder") },
    { id: "key", label: t("key") },
    { id: "created", label: t("created") },
    { id: "actions", label: t("actions"), locked: true },
  ]);

  const archive = async (field: CrmCustomField) => {
    setNotice(null);
    const [error] = await safe(client.crm.archiveCustomField({ id: field.id }));
    if (error) {
      setNotice(crmErrorMessage(error, t("theFieldCouldnTBeArchivedTryAgain")));
      return;
    }
    invalidate();
  };

  const remove = async (field: CrmCustomField) => {
    setDeleteError(null);
    // Idempotent: a stale dashboard succeeds on an already-deleted field.
    const [error] = await safe(client.crm.deleteCustomField({ id: field.id }));
    if (error) {
      setDeleteError(
        crmErrorMessage(error, t("theFieldCouldnTBeDeletedTryAgain")),
      );
      return;
    }
    setDeleting(null);
    invalidate();
  };

  return (
    <section aria-label={t("customFields")} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-sm ring-1 ring-foreground/10">
          <LayersIcon className="size-4 text-muted-foreground" aria-hidden />
          Contact (
          {customFields.filter((field) => field.archivedAt === null).length})
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">
          {rows.length} field{rows.length === 1 ? "" : "s"}
        </span>
        <span className="flex items-center gap-2">
          <InputGroup className="w-56 bg-background">
            <InputGroupAddon align="inline-start">
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("searchFields")}
              aria-label={t("searchFieldsByNameOrSlug")}
            />
          </InputGroup>
          <Button
            type="button"
            variant={showArchived ? "secondary" : "outline"}
            onClick={() => setShowArchived((value) => !value)}
          >
            {showArchived ? t("hideArchived") : t("showArchived")}
          </Button>
          <ManageFieldsButton manager={cols.managerProps} />
          <Button
            onClick={() => {
              setNotice(null);
              setEditor({ mode: "create" });
            }}
          >
            <PlusIcon data-icon="inline-start" aria-hidden />

            {t("createField")}
          </Button>
        </span>
      </div>
      {notice !== null && (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      {rows.length === 0 ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LayersIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>
              {needle === "" ? "No custom fields yet" : "No matching fields"}
            </EmptyTitle>
            <EmptyDescription>
              {needle === ""
                ? t("createAFieldToCaptureInformationTheContactFormDoesnTAskF")
                : t("tryADifferentName")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t("fieldName")}</TableHead>
                {cols.isVisible("fieldType") && (
                  <TableHead className="w-32">{t("fieldType")}</TableHead>
                )}
                {cols.isVisible("folder") && (
                  <TableHead className="w-32">{t("folder")}</TableHead>
                )}
                {cols.isVisible("key") && <TableHead>{t("key")}</TableHead>}
                {cols.isVisible("created") && (
                  <TableHead className="w-40">{t("created")}</TableHead>
                )}
                <TableHead className="w-24 text-end">{t("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((field) => {
                const archived = field.archivedAt !== null;
                return (
                  <TableRow
                    key={field.id}
                    className={archived ? "opacity-60" : undefined}
                  >
                    <TableCell>
                      <span className="flex items-center gap-2 font-medium">
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{field.name}</span>
                          <span className="truncate text-xs font-normal text-muted-foreground">
                            {field.slug}
                          </span>
                        </span>
                        {archived ? (
                          <Badge variant="secondary">{t("archived")}</Badge>
                        ) : null}
                      </span>
                    </TableCell>
                    {cols.isVisible("fieldType") && (
                      <TableCell>
                        <Badge variant="outline">
                          {TYPE_LABELS(t)[field.type]}
                        </Badge>
                      </TableCell>
                    )}
                    {cols.isVisible("folder") && (
                      <TableCell className="text-muted-foreground">—</TableCell>
                    )}
                    {cols.isVisible("key") && (
                      <TableCell>
                        <code className="text-xs text-muted-foreground">
                          {field.slug}
                        </code>
                      </TableCell>
                    )}
                    {cols.isVisible("created") && (
                      <TableCell>
                        <span className="text-muted-foreground">
                          {formatDate(field.createdAt)}
                        </span>
                      </TableCell>
                    )}
                    <TableCell>
                      <span className="flex justify-end gap-0.5">
                        <IconButton
                          label={t("edit")}
                          onClick={() => {
                            setNotice(null);
                            setEditor({ mode: "edit", field });
                          }}
                        >
                          <PencilIcon aria-hidden />
                        </IconButton>
                        {archived ? null : (
                          <IconButton
                            label={t("archive")}
                            onClick={() => void archive(field)}
                          >
                            <ArchiveIcon aria-hidden />
                          </IconButton>
                        )}
                        <IconButton
                          label={t("delete")}
                          onClick={() => {
                            setNotice(null);
                            setDeleteError(null);
                            setDeleting(field);
                          }}
                        >
                          <Trash2Icon aria-hidden />
                        </IconButton>
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {editor !== null ? (
        <CustomFieldForm
          key={editor.mode === "create" ? "create" : editor.field.id}
          field={editor.mode === "edit" ? editor.field : null}
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
        />
      ) : null}
      {deleting !== null ? (
        <DeleteFieldDialog
          field={deleting}
          error={deleteError}
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          onConfirm={() => void remove(deleting)}
        />
      ) : null}
    </section>
  );
}

function DeleteFieldDialog({
  field,
  error,
  onOpenChange,
  onConfirm,
}: {
  field: CrmCustomField;
  error: string | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("crm");
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Delete “{field.name}”?</DialogTitle>
          <DialogDescription>
            {t("theFieldAndTheValuesContactsHaveStoredInItAreDeletedToge")}
          </DialogDescription>
        </DialogHeader>
        {error !== null && <FieldError>{error}</FieldError>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            {t("delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
