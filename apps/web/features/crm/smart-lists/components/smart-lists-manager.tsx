"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@/i18n/navigation";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  DownloadIcon,
  MoreHorizontalIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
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
  IconButton,
} from "@systemcraft/design-system/components";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/ui/dropdown-menu";
import { Input } from "@systemcraft/design-system/ui/input";
import { type CrmCustomField, type CrmSmartList } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import { crmErrorMessage } from "@/features/crm/shared";
import { contactColumnLabel, exportContactsCsv } from "@/features/crm/shared";

/**
 * The smart lists tab: a management list over the workspace's saved views —
 * rename inline, duplicate, export, delete, and reorder. The views themselves
 * are applied from the contacts tab.
 */
export function SmartListsManager() {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(orpc.crm.listSmartLists.queryOptions());
  const { data: customFieldsData } = useSuspenseQuery(
    orpc.crm.listCustomFields.queryOptions(),
  );
  const customFields = customFieldsData.customFields;
  const smartLists = data.smartLists;

  const invalidate = () =>
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listSmartLists.key(),
    });

  const reorder = async (index: number, direction: -1 | 1) => {
    const ids = smartLists.map((list) => list.id);
    const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await safe(client.crm.reorderSmartLists({ ids }));
    invalidate();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-end gap-4 px-0.5">
        <p className="text-sm text-muted-foreground">
          {smartLists.length} smart list{smartLists.length === 1 ? "" : "s"}
        </p>
      </div>
      {smartLists.length === 0 ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PlusIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("noSmartListsYet")}</EmptyTitle>
            <EmptyDescription>
              {t("setUpAViewInTheContactsTabFiltersSortAndColumnsAndSaveIt")}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={routes.crm} />}
            >
              {t("goToContacts")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          {smartLists.map((list, index) => (
            <SmartListRow
              key={list.id}
              list={list}
              customFields={customFields}
              first={index === 0}
              last={index === smartLists.length - 1}
              onMove={(direction) => void reorder(index, direction)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

type SmartListRowProps = {
  list: CrmSmartList;
  customFields: readonly CrmCustomField[];
  first: boolean;
  last: boolean;
  onMove: (direction: -1 | 1) => void;
};

function SmartListRow({
  list,
  customFields,
  first,
  last,
  onMove,
}: SmartListRowProps) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [name, setName] = useState(list.name);
  const [renaming, setRenaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const invalidate = () =>
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listSmartLists.key(),
    });

  const conditions = list.filters.groups.reduce(
    (count, group) => count + group.conditions.length,
    0,
  );

  const saveName = async () => {
    setRenaming(false);
    const trimmed = name.trim();
    if (trimmed === "" || trimmed === list.name) {
      setName(list.name);
      return;
    }
    setWorking(true);
    const [saveError] = await safe(
      client.crm.updateSmartList({
        id: list.id,
        name: trimmed,
        filters: list.filters,
        sort: list.sort,
        columns: list.columns,
      }),
    );
    setWorking(false);
    if (saveError) {
      setError(
        crmErrorMessage(saveError, t("theSmartListCouldnTBeSavedTryAgain")),
      );
      setName(list.name);
      return;
    }
    invalidate();
  };

  const duplicate = async () => {
    setWorking(true);
    setError(null);
    const [duplicateError] = await safe(
      client.crm.duplicateSmartList({ id: list.id }),
    );
    setWorking(false);
    if (duplicateError) {
      setError(
        crmErrorMessage(
          duplicateError,
          t("theSmartListCouldnTBeSavedTryAgain"),
        ),
      );
      return;
    }
    invalidate();
  };

  const remove = async () => {
    setWorking(true);
    setError(null);
    // Idempotent: a stale dashboard succeeds on an already-deleted list.
    const [deleteError] = await safe(
      client.crm.deleteSmartList({ id: list.id }),
    );
    setWorking(false);
    if (deleteError) {
      setError(
        crmErrorMessage(deleteError, t("theSmartListCouldnTBeDeletedTryAgain")),
      );
      return;
    }
    setDeleting(false);
    invalidate();
  };

  const exportView = async () => {
    setWorking(true);
    setError(null);
    try {
      await exportContactsCsv({
        filters: list.filters,
        sort: list.sort ?? undefined,
        columns: list.columns,
        customFields,
        filename: `${slugOf(list.name)}.csv`,
        translate: t,
      });
    } catch {
      setError(t("theViewCouldnTBeExportedTryAgain"));
    } finally {
      setWorking(false);
    }
  };

  return (
    <li className="flex flex-col gap-1 px-4 py-3">
      <span className="flex items-center gap-2">
        <Input
          aria-label={t("rename", { name: list.name })}
          value={renaming ? name : list.name}
          className="h-8 max-w-64 border-transparent bg-transparent px-1 font-medium shadow-none hover:border-input hover:bg-background focus-visible:bg-background"
          onChange={(event) => {
            setRenaming(true);
            setName(event.target.value);
          }}
          onBlur={() => {
            if (renaming) void saveName();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && renaming) {
              event.preventDefault();
              event.currentTarget.blur();
            }
            if (event.key === "Escape") {
              setName(list.name);
              setRenaming(false);
              event.currentTarget.blur();
            }
          }}
        />
        <span className="ms-auto flex shrink-0 items-center gap-1">
          <IconButton
            label={t("moveUp")}
            variant="ghost"
            disabled={first || working}
            onClick={() => onMove(-1)}
          >
            <ArrowUpIcon aria-hidden />
          </IconButton>
          <IconButton
            label={t("moveDown")}
            variant="ghost"
            disabled={last || working}
            onClick={() => onMove(1)}
          >
            <ArrowDownIcon aria-hidden />
          </IconButton>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <IconButton
                  label={t("actionsForTmpl2", { name: list.name })}
                  variant="ghost"
                />
              }
            >
              <MoreHorizontalIcon aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void duplicate()}>
                <CopyIcon aria-hidden />

                {t("duplicate")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void exportView()}>
                <DownloadIcon aria-hidden />

                {t("exportCsv")}
              </DropdownMenuItem>
              <DropdownMenuItem disabled title={t("singleOwnerWorkspaces")}>
                {t("sharingPermissions")}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setDeleting(true)}
              >
                <Trash2Icon aria-hidden />

                {t("delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </span>
      <span className="flex flex-wrap items-baseline gap-x-3 ps-1 text-xs text-muted-foreground">
        <span>
          {t("filters")} {conditions} applied ·{" "}
          {list.sort
            ? t("sortBy", { label: sortLabelOf(list, t) })
            : t("noSort")}{" "}
          · Fields {list.columns.length} selected
        </span>
      </span>
      {error !== null && (
        <p role="alert" className="ps-1 text-sm text-destructive">
          {error}
        </p>
      )}
      <DeleteSmartListDialog
        open={deleting}
        name={list.name}
        onOpenChange={setDeleting}
        onConfirm={() => void remove()}
        working={working}
      />
    </li>
  );
}

function sortLabelOf(
  list: CrmSmartList,
  translate: (key: string) => string,
): string {
  if (!list.sort) return "";
  return contactColumnLabel(list.sort.field, [], translate);
}

function slugOf(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? "smart-list" : slug;
}

function DeleteSmartListDialog({
  open,
  name,
  onOpenChange,
  onConfirm,
  working,
}: {
  open: boolean;
  name: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  working: boolean;
}) {
  const t = useTranslations("crm");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Delete “{name}”?</DialogTitle>
          <DialogDescription>
            {t("theContactsThemselvesStayOnlyTheSavedViewGoesAwayTheCont")}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {t("cancel")}
          </DialogClose>
          <Button variant="destructive" disabled={working} onClick={onConfirm}>
            {working ? "Deleting…" : t("delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
