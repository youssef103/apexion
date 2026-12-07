"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  CRM_SMART_LIST_NAME_MAX_LENGTH,
  type CrmOpportunitySmartList,
  type CrmOpportunitySmartListView,
} from "@systemcraft/shared";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Switch,
} from "@systemcraft/design-system/components";
import { Input } from "@systemcraft/design-system/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/ui/select";
import { client, orpc } from "@/lib/orpc/client";
import { crmOpportunitySmartListRoute, routes } from "@/lib/routes";
import { crmErrorMessage } from "@/features/crm/shared";
import {
  OverflowTabsMenu,
  ViewTab,
  splitViewTabs,
} from "@/features/crm/shared";
import type {
  OpportunityView,
  OpportunityViewSnapshot,
} from "@/features/crm/opportunities/hooks/use-opportunity-view";

type SaveInput = ReturnType<OpportunityView["saveInput"]>;

/** What the "new list" drawer captures from the current view. */
export type OpportunitySaveViewDraft = OpportunityViewSnapshot & {
  summary: string;
};

type Sharing = {
  isDefault: boolean;
  sharedWithAll: boolean;
  shares: { memberId: string; access: "view" | "edit" }[];
};

export type OpportunitySmartListTabsProps = {
  activeId: string | null;
  onSelect: (list: CrmOpportunitySmartList | null) => void;
  saveOpen: boolean;
  onSaveOpenChange: (open: boolean) => void;
  manageOpen: boolean;
  onManageOpenChange: (open: boolean) => void;
  captureDraft: () => OpportunitySaveViewDraft;
  /** Builds the save payload for a named view. */
  buildSaveInput: (name: string, sharing: Sharing) => SaveInput;
  /** Saves changes back to the active view. */
  onSaveActive: () => Promise<string | null>;
  dirty: boolean;
};

/**
 * The Opportunities saved-view tabs: All, one tab per opportunity smart list,
 * and "+ Add". The active view lives in `?smartlistId=`, never a path segment.
 */
export function OpportunitySmartListTabs({
  activeId,
  onSelect,
  saveOpen,
  onSaveOpenChange,
  manageOpen,
  onManageOpenChange,
  captureDraft,
  buildSaveInput,
  onSaveActive,
  dirty,
}: OpportunitySmartListTabsProps) {
  const t = useTranslations("crm");
  const { data } = useSuspenseQuery(
    orpc.crm.listOpportunitySmartLists.queryOptions(),
  );
  const searchParams = useSearchParams();
  const router = useRouter();
  const [draft, setDraft] = useState<OpportunitySaveViewDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const paramId = searchParams.get("smartlistId");
  const appliedParamId = useRef<string | null>(null);

  useEffect(() => {
    if (appliedParamId.current === paramId) return;
    appliedParamId.current = paramId;
    const list = paramId
      ? (data.smartLists.find((entry) => entry.id === paramId) ?? null)
      : null;
    onSelect(list);
  }, [paramId, data.smartLists, onSelect]);

  const select = (list: CrmOpportunitySmartList | null) => {
    onSelect(list);
    router.replace(
      list ? crmOpportunitySmartListRoute(list.id) : routes.crmOpportunities,
    );
  };

  const openDrawer = (open: boolean) => {
    if (open) setDraft(captureDraft());
    onSaveOpenChange(open);
  };

  const listLabel = (list: CrmOpportunitySmartList) =>
    list.isDefault ? t("default", { name: list.name }) : list.name;

  const { visible: visibleLists, overflow: overflowLists } = splitViewTabs(
    data.smartLists,
    activeId,
  );

  const saveActive = async () => {
    setSaving(true);
    const error = await onSaveActive();
    setSaving(false);
    if (error !== null) return;
  };

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <ViewTab
        label={t("all")}
        active={activeId === null}
        onSelect={() => select(null)}
      />
      {visibleLists.map((list) => (
        <ViewTab
          key={list.id}
          label={listLabel(list)}
          active={list.id === activeId}
          onSelect={() => select(list)}
        />
      ))}
      {overflowLists.length > 0 && (
        <OverflowTabsMenu
          entries={overflowLists.map((list) => ({
            id: list.id,
            label: listLabel(list),
          }))}
          onSelect={(id) => {
            const list = data.smartLists.find((entry) => entry.id === id);
            if (list) select(list);
          }}
        />
      )}
      <Button
        variant="ghost"
        size="sm"
        className="h-8 gap-1.5 rounded-full px-3 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
        onClick={() => openDrawer(true)}
      >
        <PlusIcon className="size-3.5" />

        {t("add")}
      </Button>
      {dirty && activeId !== null ? (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-muted-foreground"
          disabled={saving}
          onClick={() => void saveActive()}
        >
          {saving ? "Saving…" : t("saveChanges")}
        </Button>
      ) : null}
      <NewViewDrawer
        open={saveOpen}
        onOpenChange={openDrawer}
        draft={draft}
        buildSaveInput={buildSaveInput}
        onCreated={select}
      />
      <ManageViewsSheet
        open={manageOpen}
        onOpenChange={onManageOpenChange}
        onChanged={() => {
          if (paramId && !data.smartLists.some((list) => list.id === paramId)) {
            select(null);
          }
        }}
      />
    </div>
  );
}

const DEFAULT_SHARING: Sharing = {
  isDefault: false,
  sharedWithAll: true,
  shares: [],
};

function NewViewDrawer({
  open,
  onOpenChange,
  draft,
  buildSaveInput,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: OpportunitySaveViewDraft | null;
  buildSaveInput: (name: string, sharing: Sharing) => SaveInput;
  onCreated: (list: CrmOpportunitySmartList) => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [viewTypeOverride, setViewTypeOverride] =
    useState<CrmOpportunitySmartListView | null>(null);
  const viewType = viewTypeOverride ?? draft?.viewType ?? "list";
  const [sharing, setSharing] = useState<Sharing>(DEFAULT_SHARING);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setViewTypeOverride(null);
      setError(null);
    }
    onOpenChange(next);
  };

  const create = async () => {
    const trimmed = name.trim();
    if (trimmed === "") {
      setError(t("giveTheViewAName"));
      return;
    }
    setCreating(true);
    setError(null);
    const [createError, created] = await safe(
      client.crm.createOpportunitySmartList({
        ...buildSaveInput(trimmed, sharing),
        viewType,
      }),
    );
    if (!created) {
      setCreating(false);
      setError(
        crmErrorMessage(createError, t("theSavedViewCouldnTBeCreatedTryAgain")),
      );
      return;
    }
    const [listError, lists] = await safe(
      client.crm.listOpportunitySmartLists(),
    );
    const createdList = lists?.smartLists.find((list) => list.name === trimmed);
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunitySmartLists.key(),
    });
    setCreating(false);
    if (!createdList) {
      setError(
        crmErrorMessage(listError, t("theViewWasSavedButCouldnTBeOpened")),
      );
      return;
    }
    setName("");
    setSharing(DEFAULT_SHARING);
    setViewTypeOverride(null);
    onCreated(createdList);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-sm">
        <SheetHeader className="border-b px-4 py-4">
          <SheetTitle>{t("saveAsAView")}</SheetTitle>
          <SheetDescription>
            {t("keepThisLayoutFilterSortAndPipelineSelectionForLater")}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-4 px-4 py-4">
          <Field>
            <FieldLabel htmlFor="opportunity-view-name">{t("name")}</FieldLabel>
            <Input
              id="opportunity-view-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={CRM_SMART_LIST_NAME_MAX_LENGTH}
              placeholder="Enterprise deals"
              autoFocus
              aria-invalid={error !== null}
            />
            {error !== null && <FieldError>{error}</FieldError>}
          </Field>
          <Field>
            <FieldLabel htmlFor="opportunity-view-type">
              {t("layout")}
            </FieldLabel>
            <Select
              value={viewType}
              onValueChange={(value) => {
                if (value === "list" || value === "board") {
                  setViewTypeOverride(value);
                }
              }}
            >
              <SelectTrigger id="opportunity-view-type" className="w-full">
                <SelectValue>
                  {(value: unknown) =>
                    value === "board" ? t("board") : t("list")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="list">{t("list")}</SelectItem>
                <SelectItem value="board">{t("board")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <label
            htmlFor="opportunity-view-default"
            className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
          >
            {t("makeThisTheDefaultView")}
            <Switch
              id="opportunity-view-default"
              checked={sharing.isDefault}
              onCheckedChange={(checked) =>
                setSharing((current) => ({
                  ...current,
                  isDefault: checked === true,
                }))
              }
            />
          </label>
          <label
            htmlFor="opportunity-view-shared"
            className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
          >
            {t("shareWithEveryoneInTheWorkspace")}
            <Switch
              id="opportunity-view-shared"
              checked={sharing.sharedWithAll}
              onCheckedChange={(checked) =>
                setSharing((current) => ({
                  ...current,
                  sharedWithAll: checked === true,
                }))
              }
            />
          </label>
          {draft !== null && (
            <p className="text-sm text-muted-foreground">{draft.summary}</p>
          )}
        </div>
        <SheetFooter className="border-t px-4 py-3">
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button
            disabled={creating || name.trim() === ""}
            onClick={() => void create()}
          >
            {creating ? "Saving…" : t("createView")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Rename/delete the workspace's saved Opportunities views. Other saved-view
 * flows (contacts) keep their own manager.
 */
function ManageViewsSheet({
  open,
  onOpenChange,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const t = useTranslations("crm");
  const { data } = useSuspenseQuery(
    orpc.crm.listOpportunitySmartLists.queryOptions(),
  );
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<CrmOpportunitySmartList | null>(
    null,
  );
  const [renameName, setRenameName] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renamingSaving, setRenamingSaving] = useState(false);

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunitySmartLists.key(),
    });
    onChanged();
  };

  const openRename = (list: CrmOpportunitySmartList) => {
    setRenameName(list.name);
    setRenameError(null);
    setRenaming(list);
  };

  const closeRename = () => {
    setRenaming(null);
    setRenameError(null);
  };

  const submitRename = async () => {
    if (!renaming) return;
    const name = renameName.trim();
    if (!name || name === renaming.name) {
      closeRename();
      return;
    }
    setRenamingSaving(true);
    setRenameError(null);
    const [updateError] = await safe(
      client.crm.updateOpportunitySmartList({
        id: renaming.id,
        name,
        viewType: renaming.viewType,
        filters: renaming.filters,
        sort: renaming.sort,
        columns: renaming.columns,
        pipelineIds: renaming.pipelineIds,
        isDefault: renaming.isDefault,
        sharedWithAll: renaming.sharedWithAll,
        shares: renaming.shares,
      }),
    );
    setRenamingSaving(false);
    if (updateError) {
      setRenameError(
        crmErrorMessage(updateError, t("theSavedViewCouldnTBeUpdatedTryAgain")),
      );
      return;
    }
    closeRename();
    invalidate();
  };

  const remove = async (list: CrmOpportunitySmartList) => {
    setError(null);
    const [deleteError] = await safe(
      client.crm.deleteOpportunitySmartList({ id: list.id }),
    );
    if (deleteError) {
      setError(crmErrorMessage(deleteError, t("theViewCouldnTBeDeleted")));
      return;
    }
    invalidate();
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full gap-0 sm:max-w-md">
          <SheetHeader className="border-b px-4 py-4">
            <SheetTitle>{t("manageSavedViews")}</SheetTitle>
            <SheetDescription>
              {t("renameOrDeleteTheViewsSavedForOpportunities")}
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-1 flex-col gap-1 overflow-y-auto px-4 py-4">
            {data.smartLists.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("noSavedViewsYetSaveOneWithTheAddButtonInTheViewBar")}
              </p>
            ) : (
              data.smartLists.map((list) => (
                <div
                  key={list.id}
                  className="flex items-center gap-2 rounded-lg border px-3 py-2"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">
                      {list.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {list.viewType === "board" ? t("board") : t("list")} view
                      {list.isDefault ? " · Default" : ""}
                    </span>
                  </span>
                  {list.sharedWithAll ? (
                    <Badge variant="outline">{t("shared")}</Badge>
                  ) : null}
                  <IconButton
                    label={t("rename", { name: list.name })}
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => openRename(list)}
                  >
                    <PencilIcon />
                  </IconButton>
                  <IconButton
                    label={t("deleteTmpl", { name: list.name })}
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => void remove(list)}
                  >
                    <Trash2Icon />
                  </IconButton>
                </div>
              ))
            )}
            {error !== null && <FieldError>{error}</FieldError>}
          </div>
          <SheetFooter className="border-t px-4 py-3">
            <Button onClick={() => onOpenChange(false)}>{t("done")}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      <Dialog
        open={renaming !== null}
        onOpenChange={(next) => {
          if (!next) closeRename();
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("renameView")}</DialogTitle>
            <DialogDescription>
              {t("giveThisSavedViewANewName")}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="rename-opportunity-view">
              {t("name")}
            </FieldLabel>
            <Input
              id="rename-opportunity-view"
              value={renameName}
              maxLength={CRM_SMART_LIST_NAME_MAX_LENGTH}
              autoFocus
              aria-invalid={renameError !== null}
              onChange={(event) => setRenameName(event.target.value)}
            />
            {renameError !== null && <FieldError>{renameError}</FieldError>}
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={closeRename}>
              {t("cancel")}
            </Button>
            <Button
              disabled={renamingSaving || renameName.trim() === ""}
              onClick={() => void submitRename()}
            >
              {renamingSaving ? "Saving…" : t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
