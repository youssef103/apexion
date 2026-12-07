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
import { crmErrorMessage } from "@/features/crm/shared";
import {
  OverflowTabsMenu,
  ViewTab,
  splitViewTabs,
} from "@/features/crm/shared";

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
  /** Opening the drawer captures the current view, so both entry points share one snapshot. */
  onSaveOpenChange: (open: boolean) => void;
  /** The current view as captured when the drawer opened; owned by the parent. */
  draft: SaveViewDraft | null;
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
  draft,
}: SmartListTabsProps) {
  const t = useTranslations("crm");
  const { data } = useSuspenseQuery(orpc.crm.listSmartLists.queryOptions());
  const router = useRouter();

  const openList = (list: CrmSmartList | null) => {
    // Local state gives instant feedback; the URL keeps the view shareable.
    onSelect(list);
    router.push(list ? crmSmartListRoute(list.id) : routes.crm);
  };

  const smartLists = data.smartLists;
  // The rail stays short: beyond three lists the rest collapse into a "…"
  // menu, keeping "All" and "+ Add" one click away. The list you are on is
  // always a tab, even when it would otherwise sort into the menu.
  const { visible: visibleLists, overflow: overflowLists } = splitViewTabs(
    smartLists,
    activeId,
  );

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1 rounded-lg bg-muted p-1">
        <ViewTab
          label={t("all")}
          active={activeId === null}
          onSelect={() => openList(null)}
        />
        {visibleLists.map((list) => (
          <ViewTab
            key={list.id}
            label={list.name}
            active={list.id === activeId}
            onSelect={() => openList(list)}
          />
        ))}
        {overflowLists.length > 0 && (
          <span className="ms-1 border-s border-foreground/10 ps-1">
            <OverflowTabsMenu
              entries={overflowLists.map((list) => ({
                id: list.id,
                label: list.name,
              }))}
              onSelect={(id) => {
                const list = smartLists.find((entry) => entry.id === id);
                if (list) openList(list);
              }}
            />
          </span>
        )}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="ms-1 h-8 gap-1.5 rounded-lg border-s border-foreground/10 ps-3 text-sm text-muted-foreground transition-colors hover:bg-background/70 hover:text-foreground motion-reduce:transition-none"
        onClick={() => onSaveOpenChange(true)}
      >
        <PlusIcon className="size-3.5" />

        {t("add")}
      </Button>
      <SaveViewDrawer
        open={saveOpen}
        onOpenChange={onSaveOpenChange}
        draft={draft}
        onCreated={openList}
      />
    </div>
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
    // Navigating to the new list's URL remounts the table before the
    // invalidated query refetches; seed the cache so the fresh mount finds
    // the list and applies it instead of falling back to the all view.
    queryClient.setQueryData(orpc.crm.listSmartLists.queryKey(), (current) =>
      current
        ? { smartLists: [...current.smartLists, created] }
        : { smartLists: [created] },
    );
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listSmartLists.key(),
    });
    setCreating(false);
    setName("");
    onCreated(created);
    onOpenChange(false);
  };

  // Clearing on close means a reopen starts blank instead of reusing the
  // previous name and error.
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setName("");
      setError(null);
    }
    onOpenChange(next);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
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
