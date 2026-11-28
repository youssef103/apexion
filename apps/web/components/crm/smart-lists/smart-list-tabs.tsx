"use client";
import { useTranslations } from "next-intl";

import {
  CRM_SMART_LIST_NAME_MAX_LENGTH,
  type CrmSmartList,
  type CrmSmartListFilter,
  type CrmSmartListSort,
} from "@systemcraft/shared";
import { useRouter } from "next/navigation";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { safe } from "@orpc/client";
import {
  Button,
  Field,
  FieldError,
  FieldLabel,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/components";
import { Input } from "@systemcraft/design-system/ui/input";
import { client, orpc } from "@/lib/orpc/client";
import { crmSmartListRoute, routes } from "@/lib/routes";
import { crmErrorMessage } from "../crm-errors";

/** What a "save view" captures, ready for `createSmartList`. */
export type SaveViewDraft = {
  filters: CrmSmartListFilter;
  sort: CrmSmartListSort | null;
  columns: string[];
  /** A one-line description of the captured view, shown in the drawer. */
  summary: string;
};

export type SmartListTabsProps = {
  activeId: string | null;
  onSelect: (list: CrmSmartList | null) => void;
  /** Whether the save drawer is open; the parent owns it so any "Save" opens it. */
  saveOpen: boolean;
  onSaveOpenChange: (open: boolean) => void;
  /** Captures the current view when the drawer opens. */
  captureDraft: () => SaveViewDraft;
};

/**
 * The contacts table's view tabs: the all-contacts view, one tab per smart
 * list, and "+ Add", which opens the save drawer capturing the current view.
 */
export function SmartListTabs({
  activeId,
  onSelect,
  saveOpen,
  onSaveOpenChange,
  captureDraft,
}: SmartListTabsProps) {
  const t = useTranslations("crm");
  const { data } = useSuspenseQuery(orpc.crm.listSmartLists.queryOptions());
  const router = useRouter();
  const [draft, setDraft] = useState<SaveViewDraft | null>(null);

  const openList = (list: CrmSmartList | null) => {
    // Local state gives instant feedback; the URL keeps the view shareable.
    onSelect(list);
    router.push(list ? crmSmartListRoute(list.id) : routes.crm);
  };

  const openDrawer = (open: boolean) => {
    if (open) setDraft(captureDraft());
    onSaveOpenChange(open);
  };

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      <ViewTab
        label={t("all")}
        active={activeId === null}
        onClick={() => openList(null)}
      />
      {data.smartLists.map((list) => (
        <ViewTab
          key={list.id}
          label={list.name}
          active={list.id === activeId}
          onClick={() => openList(list)}
        />
      ))}
      <Button
        variant="ghost"
        size="sm"
        className="h-7 gap-1 rounded-full px-2.5 text-muted-foreground"
        onClick={() => openDrawer(true)}
      >
        <PlusIcon className="size-3.5" />

        {t("add")}
      </Button>
      <SaveViewDrawer
        open={saveOpen}
        onOpenChange={openDrawer}
        draft={draft}
        onCreated={openList}
      />
    </div>
  );
}

function ViewTab({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-pressed={active}
      className="h-7 max-w-48 rounded-full px-2.5 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
      onClick={onClick}
    >
      <span className="truncate">{label}</span>
    </Button>
  );
}

function SaveViewDrawer({
  open,
  onOpenChange,
  draft,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: SaveViewDraft | null;
  onCreated: (list: CrmSmartList) => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const trimmed = name.trim();

  const create = async () => {
    if (!draft) return;
    if (trimmed === "") {
      setError(t("giveTheListAName"));
      return;
    }
    setCreating(true);
    setError(null);
    const [createError, created] = await safe(
      client.crm.createSmartList({
        name: trimmed,
        filters: draft.filters,
        sort: draft.sort,
        columns: draft.columns,
      }),
    );
    if (!created) {
      setCreating(false);
      setError(
        crmErrorMessage(createError, t("theSmartListCouldnTBeCreatedTryAgain")),
      );
      return;
    }
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listSmartLists.key(),
    });
    setCreating(false);
    onCreated(created);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-sm">
        <SheetHeader className="border-b px-4 py-4">
          <SheetTitle>{t("saveAsSmartList")}</SheetTitle>
          <SheetDescription>
            {t("aSmartListRemembersThisTableSViewAndAppliesItWithOneClic")}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-4 px-4 py-4">
          <Field>
            <FieldLabel htmlFor="smart-list-name">{t("name")}</FieldLabel>
            <Input
              id="smart-list-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={CRM_SMART_LIST_NAME_MAX_LENGTH}
              placeholder="Hot leads"
              autoFocus
              aria-invalid={error !== null}
            />
            {error !== null && <FieldError>{error}</FieldError>}
          </Field>
          {draft !== null && (
            <p className="text-sm text-muted-foreground">{draft.summary}</p>
          )}
        </div>
        <SheetFooter className="border-t px-4 py-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button disabled={creating || trimmed === ""} onClick={create}>
            {t("create")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
