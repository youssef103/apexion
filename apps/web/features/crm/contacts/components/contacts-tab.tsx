"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  Building2Icon,
  DownloadIcon,
  HandshakeIcon,
  ListChecksIcon,
  MailIcon,
  MergeIcon,
  MessageCircleIcon,
  MessageSquareIcon,
  PlusIcon,
  Settings2Icon,
  StarIcon,
  TagIcon,
  Trash2Icon,
  SearchXIcon,
  UsersIcon,
  ZapIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Avatar,
  AvatarFallback,
  Badge,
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
  Field,
  FieldError,
  FieldLabel,
  Toaster,
} from "@systemcraft/design-system/components";
import { toast } from "sonner";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import { Input } from "@systemcraft/design-system/ui/input";
import { ScrollArea } from "@systemcraft/design-system/ui/scroll-area";
import {
  CRM_BULK_ACTION_LIMIT,
  CRM_CONTACT_TYPES,
  isLocationFeatureEnabled,
  type CrmBulkMessageChannel,
  type CrmBulkResult,
  type CrmContact,
  type CrmTag,
  type LocationFeatureId,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { crmContactFieldDescriptors } from "@/features/crm/shared";
import { crmContactRoute, routes } from "@/lib/routes";
import { crmErrorMessage } from "@/features/crm/shared";
import { ContactDrawer } from "./contact-drawer";
import {
  ColumnsManager,
  CrmTable,
  FilterDrawer,
  SortPopover,
  TablePagination,
  TableToolbar,
  type TableColumn,
  type TableFilterDescriptor,
  type TableFilters,
  type TableSort,
} from "@/components/ui/table-kit";
import {
  CONTACTS_EXPORT_MAX_ROWS,
  CONTACT_CORE_COLUMNS,
  contactCellText,
  contactColumnLabel,
  contactGroupLabel,
  contactTypeLabel,
  customColumnId,
  exportContactsCsv,
} from "@/features/crm/shared";
import { initialsOf, MergeSheet } from "@/features/crm/merge";
import { SmartListTabs, type SaveViewDraft } from "./smart-list-tabs";
import { BulkCompanyDialog } from "./bulk/bulk-company-dialog";
import {
  BulkMessageDialog,
  type BulkMessageMode,
} from "./bulk/bulk-message-dialog";
import { BulkOpportunityDialog } from "./bulk/bulk-opportunity-dialog";
import { bulkFullyDone } from "./bulk/bulk-outcome";
import { BulkWorkflowDialog } from "./bulk/bulk-workflow-dialog";
import {
  ContactsBulkBar,
  type ContactsBulkAction,
} from "./bulk/contacts-bulk-bar";
import {
  toContractFilters,
  toKitFilters,
  useContactView,
} from "@/features/crm/contacts/hooks/use-contact-view";

/** Tag actions touch contacts one by one, so v1 caps them. */
const BULK_TAG_LIMIT = 50;
/** "Select all" fetches up to this many matching contacts. */
const SELECT_ALL_LIMIT = 500;
const SEARCH_DEBOUNCE_MS = 300;
const SELECT_ALL_PAGE_SIZE = 100;

// Route constants for the landed duplicates and imports pages; the Lead will
// add proper entries to `lib/routes.ts`.
const crmDuplicatesRoute = routes.crmDuplicates;
const crmImportsRoute = routes.crmImports;

const COLUMN_WIDTHS: Readonly<Record<string, string>> = {
  name: "w-56",
  phone: "w-40",
  email: "w-52",
  companyName: "w-40",
  type: "w-24",
  timeZone: "w-44",
  source: "w-32",
  dateOfBirth: "w-32",
  createdAt: "w-28",
};

type BulkResult = { applied: number; skipped: number; failed: number };

/**
 * The workspace's CRM contacts: a smart-list-aware table with filters, sort,
 * column choices, saved views, bulk tag and delete actions, and CSV export.
 */
export function ContactsTab({ initialListId }: { initialListId?: string }) {
  const t = useTranslations("crm");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: listsData } = useSuspenseQuery(
    orpc.crm.listSmartLists.queryOptions(),
  );
  const { data: customFieldsData } = useSuspenseQuery(
    orpc.crm.listCustomFields.queryOptions(),
  );
  const { data: tagsData } = useSuspenseQuery(orpc.crm.listTags.queryOptions());
  const customFields = customFieldsData.customFields;
  const tags = tagsData.tags;
  const { data: features } = useQuery(orpc.features.get.queryOptions());

  const view = useContactView(listsData.smartLists, initialListId);

  // The list uses `useQuery` rather than `useSuspenseQuery`: the suspense
  // variant can't keep the previous rows visible while a new filter/sort/page
  // fetch is in flight (it omits `placeholderData`), so every view change
  // would suspend the whole tab.
  const { data, isFetching, isPlaceholderData, error, refetch } = useQuery({
    ...orpc.crm.listContacts.queryOptions({ input: view.queryInput }),
    placeholderData: keepPreviousData,
  });
  const contacts = useMemo(() => data?.contacts ?? [], [data]);
  const total = data?.total ?? 0;
  const pageCount = data?.pageCount ?? 1;

  // A failed fetch must never read as "no results": the table renders a
  // retry state instead of its empty panel (same pattern as the duplicates
  // screen's scan error).
  const errorContent =
    error !== null && error !== undefined ? (
      <Empty className="py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon />
          </EmptyMedia>
          <EmptyTitle>{t("couldnTLoadYourContacts")}</EmptyTitle>
          <EmptyDescription>{t("tryLoadingThemAgain")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={() => void refetch()}>
            {t("tryAgain")}
          </Button>
        </EmptyContent>
      </Empty>
    ) : null;

  const hasNarrowers =
    view.filters.groups.some((group) => group.conditions.length > 0) ||
    view.search !== "";
  const emptyContent = (
    <Empty className="py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <UsersIcon />
        </EmptyMedia>
        <EmptyTitle>{t("noResults")}</EmptyTitle>
        <EmptyDescription>{t("noRowsMatchTheCurrentView")}</EmptyDescription>
      </EmptyHeader>
      {hasNarrowers ? (
        <EmptyContent>
          <Button
            variant="outline"
            onClick={() => {
              view.setFilters({ groups: [] });
              view.setSearch("");
              view.setPage(1);
            }}
          >
            {t("clearAllFilters")}
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );

  // Everything bulk actions need about the selected rows: the rows the table
  // fetched, kept by id so off-page selections still resolve.
  const [allFetched, setAllFetched] = useState<CrmContact[]>([]);
  const records = useMemo(() => {
    const byId = new Map<string, CrmContact>();
    for (const contact of allFetched) byId.set(contact.id, contact);
    for (const contact of contacts) byId.set(contact.id, contact);
    return byId;
  }, [allFetched, contacts]);

  const [searchInput, setSearchInput] = useState(view.search);
  const committedSearch = useRef(view.search);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    // Sync the input when the view's search changes for a reason other than
    // this input's own debounce (applying a smart list clears it).
    if (view.search !== committedSearch.current) {
      committedSearch.current = view.search;
      setSearchInput(view.search);
    }
  }, [view.search]);
  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveDraft, setSaveDraft] = useState<SaveViewDraft | null>(null);
  const [bulkDialog, setBulkDialog] = useState<
    | "addTags"
    | "removeTags"
    | "delete"
    | "workflow"
    | "company"
    | "opportunity"
    | "merge"
    | null
  >(null);
  const [messageMode, setMessageMode] = useState<BulkMessageMode | null>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);

  // -- Columns ----------------------------------------------------------------

  const allColumns = useMemo<TableColumn<CrmContact>[]>(
    () => [
      ...CONTACT_CORE_COLUMNS.map((meta) => ({
        id: meta.id,
        label: contactColumnLabel(meta.id, customFields, t),
        kind: meta.kind,
        group: contactGroupLabel(meta.group, t),
        width: COLUMN_WIDTHS[meta.id],
        cell: (contact: CrmContact) => renderCell(meta.id, contact, t),
      })),
      ...customFields.map((field) => ({
        id: customColumnId(field.id),
        label: field.name,
        kind: field.type,
        group: t("customFields"),
        width: "w-40",
        cell: (contact: CrmContact) =>
          renderCell(customColumnId(field.id), contact, t),
      })),
    ],
    [customFields, t],
  );

  const visibleColumns = useMemo(() => {
    const visible = new Set(view.visibleColumnIds);
    return allColumns.filter((column) => visible.has(column.id));
  }, [allColumns, view.visibleColumnIds]);

  // -- Filter and sort descriptors --------------------------------------------

  const fieldDescriptors = useMemo<TableFilterDescriptor[]>(() => {
    const typeOptions = CRM_CONTACT_TYPES.map((type) => ({
      value: type,
      label: contactTypeLabel(type, t),
    }));
    const tagOptions = tags.map((tag) => ({
      value: tag.name,
      label: tag.name,
    }));
    const customById = new Map(customFields.map((field) => [field.id, field]));
    return crmContactFieldDescriptors(customFields).map((descriptor) => ({
      field: descriptor.id,
      label: descriptor.id.startsWith("custom:")
        ? descriptor.label
        : contactColumnLabel(descriptor.id, customFields, t),
      kind: descriptor.kind === "tag" ? "tags" : descriptor.kind,
      group: descriptor.id.startsWith("custom:")
        ? t("customFields")
        : descriptor.group === "System"
          ? t("activity")
          : contactGroupLabel(descriptor.group, t),
      options:
        descriptor.id === "type"
          ? typeOptions
          : descriptor.id === "tags"
            ? tagOptions
            : descriptor.id.startsWith("custom:")
              ? customById
                  .get(descriptor.id.slice("custom:".length))
                  ?.options?.map((option) => ({
                    value: option,
                    label: option,
                  }))
              : undefined,
    }));
  }, [customFields, tags, t]);

  // -- Smart list saving --------------------------------------------------------

  const captureDraft = useCallback((): SaveViewDraft => {
    const conditions = view.filters.groups.reduce(
      (count, group) => count + group.conditions.length,
      0,
    );
    const sortLabel = view.sort
      ? (fieldDescriptors.find(
          (descriptor) => descriptor.field === view.sort?.field,
        )?.label ?? view.sort.field)
      : null;
    return {
      filters: view.filters,
      sort: view.sort,
      columns: [...view.visibleColumnIds],
      summary: `${t("filtersAppliedCount", { count: conditions })} · ${
        sortLabel ? t("sortBy", { label: sortLabel }) : t("noSort")
      } · ${t("fieldsSelectedCount", { count: view.visibleColumnIds.length })}`,
    };
  }, [view.filters, view.sort, view.visibleColumnIds, fieldDescriptors, t]);

  // One opener for every entry into the save drawer ("+ Add" and the Save
  // button): opening always captures the current view, so the draft can
  // never go stale or missing.
  const handleSaveOpenChange = (open: boolean) => {
    if (open) setSaveDraft(captureDraft());
    setSaveOpen(open);
  };

  const saveActiveView = async () => {
    const activeList = view.activeList;
    if (!activeList) {
      handleSaveOpenChange(true);
      return;
    }
    setNotice(null);
    const [error] = await safe(
      client.crm.updateSmartList({
        id: activeList.id,
        name: activeList.name,
        filters: view.filters,
        sort: view.sort,
        columns: [...view.visibleColumnIds],
      }),
    );
    if (error) {
      setNotice(crmErrorMessage(error, t("theSmartListCouldnTBeSaved")));
      return;
    }
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listSmartLists.key(),
    });
  };

  // -- Export -------------------------------------------------------------------

  const exportView = async () => {
    setExporting(true);
    setNotice(null);
    try {
      const result = await exportContactsCsv({
        search: view.search.trim() === "" ? undefined : view.search,
        filters: view.filters,
        sort: view.sort ?? undefined,
        columns: view.visibleColumnIds,
        customFields,
        filename: `${
          view.activeList ? filenameSlug(view.activeList.name) : "contacts"
        }.csv`,
        translate: t,
      });
      if (result.capped) {
        setNotice(
          t("theExportStoppedAtTheFirstContactsOfThisView", {
            limit: CONTACTS_EXPORT_MAX_ROWS,
          }),
        );
      }
    } finally {
      setExporting(false);
    }
  };

  // -- Selection and bulk actions ------------------------------------------------

  const selectAll = async () => {
    setNotice(null);
    const ids: string[] = [];
    const fetched = new Map<string, CrmContact>();
    for (
      let page = 1;
      page <= SELECT_ALL_LIMIT / SELECT_ALL_PAGE_SIZE;
      page += 1
    ) {
      const list = await client.crm.listContacts({
        filters: view.filters,
        ...(view.search.trim() === "" ? {} : { search: view.search }),
        ...(view.sort ? { sort: view.sort } : {}),
        page,
        pageSize: SELECT_ALL_PAGE_SIZE,
      });
      ids.push(...list.contacts.map((contact) => contact.id));
      for (const contact of list.contacts) {
        fetched.set(contact.id, contact);
      }
      if (list.total <= page * SELECT_ALL_PAGE_SIZE) break;
    }
    setAllFetched((current) => {
      const byId = new Map(current.map((contact) => [contact.id, contact]));
      for (const [id, contact] of fetched) byId.set(id, contact);
      return [...byId.values()];
    });
    view.setSelectedIds(ids.slice(0, SELECT_ALL_LIMIT));
    if (ids.length >= SELECT_ALL_LIMIT) {
      setNotice(
        t("selectAllIsCappedAtTheFirstContactsOfThisView", {
          limit: SELECT_ALL_LIMIT,
        }),
      );
    }
  };

  const afterBulkChange = () => {
    view.setSelectedIds([]);
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContacts.key(),
    });
  };

  const onTagApplied = (result: BulkResult) => {
    afterBulkChange();
    if (result.skipped > 0 || result.failed > 0) {
      const parts: string[] = [];
      if (result.skipped > 0)
        parts.push(t("skipped", { count: result.skipped }));
      if (result.failed > 0)
        parts.push(t("failedTmpl2", { count: result.failed }));
      setNotice(
        t("tagsChangedOnContacts", {
          count: result.applied,
          details: parts.join(", "),
        }),
      );
    }
  };

  const toolbarActions = [
    {
      label: t("addContact"),
      icon: <PlusIcon data-icon="inline-start" aria-hidden />,
      variant: "default" as const,
      onSelect: () => {
        setAdding(true);
      },
    },
    {
      label: t("import"),
      icon: <DownloadIcon aria-hidden />,
      onSelect: () => router.push(crmImportsRoute),
    },
  ];

  const kebabItems = [
    {
      label: t("columns"),
      onSelect: () => setColumnsOpen(true),
    },
    {
      label: t("manageCustomFields"),
      icon: <ListChecksIcon aria-hidden />,
      onSelect: () => router.push(routes.crmCustomFields),
    },
    {
      label: exporting ? t("exporting") : t("exportCsv"),
      icon: <DownloadIcon aria-hidden />,
      disabled: exporting,
      onSelect: () => void exportView(),
    },
    {
      label: t("manageDuplicates"),
      onSelect: () => router.push(crmDuplicatesRoute),
    },
    {
      label: t("manageSmartLists"),
      icon: <Settings2Icon aria-hidden />,
      onSelect: () => router.push(routes.crmSmartLists),
    },
  ];

  const afterBulkAction = (result: CrmBulkResult) => {
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContacts.key(),
    });
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunities.key(),
    });
    // A partial outcome keeps the selection so the owner can retry or review.
    if (bulkFullyDone(result)) view.setSelectedIds([]);
    setNotice(
      t("bulkOutcomeSummary", {
        done: result.done,
        skipped: result.skipped,
        failed: result.failed,
      }),
    );
  };

  const featureOn = (feature: LocationFeatureId) =>
    !features || isLocationFeatureEnabled(features, feature);
  const selectedCount = view.selectedIds.length;
  const overBulkLimit = selectedCount > CRM_BULK_ACTION_LIMIT;
  const limitReason = overBulkLimit
    ? t("bulkLimitExceeded", { limit: CRM_BULK_ACTION_LIMIT })
    : undefined;
  const tagLimitReason =
    selectedCount > BULK_TAG_LIMIT
      ? t("bulkLimitExceeded", { limit: BULK_TAG_LIMIT })
      : undefined;
  const channelReason = (
    channel: CrmBulkMessageChannel,
    feature: LocationFeatureId,
  ) =>
    featureOn(feature)
      ? limitReason
      : t("bulkChannelOff", {
          channel: t(
            channel === "sms"
              ? "bulkChannelSms"
              : channel === "whatsapp"
                ? "bulkChannelWhatsapp"
                : "bulkChannelEmail",
          ),
        });
  const enabledChannels: Record<CrmBulkMessageChannel, boolean> = {
    sms: featureOn("channelSms"),
    whatsapp: featureOn("channelWhatsapp"),
    email: featureOn("inboxEmail"),
  };
  const mergeCandidates = view.selectedIds
    .map((id) => records.get(id))
    .filter((contact): contact is CrmContact => contact !== undefined);
  const mergeReason =
    selectedCount !== 2
      ? t("bulkMergeNeedsTwo")
      : mergeCandidates.length !== 2
        ? t("bulkMergeNotLoaded")
        : undefined;
  const [mergeSurvivor, mergeLoser] = [...mergeCandidates].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );

  const exportAction: ContactsBulkAction = {
    id: "export",
    label: exporting ? t("exporting") : t("export"),
    icon: <DownloadIcon aria-hidden />,
    disabledReason: exporting ? t("exporting") : undefined,
    onSelect: () => void exportView(),
  };
  const automationAction: ContactsBulkAction = {
    id: "automation",
    label: t("triggerAutomation"),
    icon: <ZapIcon aria-hidden />,
    disabledReason: featureOn("workflows")
      ? limitReason
      : t("bulkFeatureOff", { feature: t("bulkFeatureWorkflows") }),
    onSelect: () => setBulkDialog("workflow"),
  };
  const emailAction: ContactsBulkAction = {
    id: "email",
    label: t("sendEmail"),
    icon: <MailIcon aria-hidden />,
    disabledReason: channelReason("email", "inboxEmail"),
    onSelect: () => setMessageMode("email"),
  };
  const addTagsAction: ContactsBulkAction = {
    id: "addTags",
    label: t("addTags"),
    icon: <TagIcon aria-hidden />,
    disabledReason: tagLimitReason,
    onSelect: () => setBulkDialog("addTags"),
  };
  const deleteAction: ContactsBulkAction = {
    id: "delete",
    label: t("delete"),
    icon: <Trash2Icon aria-hidden />,
    destructive: true,
    onSelect: () => setBulkDialog("delete"),
  };
  const bulkPrimary: ContactsBulkAction[] = [
    exportAction,
    automationAction,
    emailAction,
    addTagsAction,
    deleteAction,
  ];
  const bulkMenuGroups: ContactsBulkAction[][] = [
    [
      {
        id: "sms",
        label: t("sendSms"),
        icon: <MessageSquareIcon aria-hidden />,
        disabledReason: channelReason("sms", "channelSms"),
        onSelect: () => setMessageMode("sms"),
      },
      emailAction,
      {
        id: "whatsapp",
        label: t("sendWhatsapp"),
        icon: <MessageCircleIcon aria-hidden />,
        disabledReason: channelReason("whatsapp", "channelWhatsapp"),
        onSelect: () => setMessageMode("whatsapp"),
      },
      {
        id: "reviews",
        label: t("requestReviews"),
        icon: <StarIcon aria-hidden />,
        disabledReason: Object.values(enabledChannels).some(Boolean)
          ? limitReason
          : t("bulkNoMessagingChannels"),
        onSelect: () => setMessageMode("reviews"),
      },
    ],
    [
      {
        id: "companies",
        label: t("manageCompanies"),
        icon: <Building2Icon aria-hidden />,
        disabledReason: limitReason,
        onSelect: () => setBulkDialog("company"),
      },
      {
        id: "opportunities",
        label: t("manageOpportunities"),
        icon: <HandshakeIcon aria-hidden />,
        disabledReason: featureOn("pipeline")
          ? limitReason
          : t("bulkFeatureOff", { feature: t("bulkFeaturePipeline") }),
        onSelect: () => setBulkDialog("opportunity"),
      },
      automationAction,
    ],
    [
      addTagsAction,
      {
        id: "removeTags",
        label: t("removeTags"),
        icon: <TagIcon aria-hidden />,
        disabledReason: tagLimitReason,
        onSelect: () => setBulkDialog("removeTags"),
      },
    ],
    [
      exportAction,
      {
        id: "merge",
        label: t("merge"),
        icon: <MergeIcon aria-hidden />,
        disabledReason: mergeReason,
        onSelect: () => setBulkDialog("merge"),
      },
      deleteAction,
    ],
  ];

  const unsavedBadge = view.dirty ? (
    <span className="flex items-center gap-1">
      <Badge variant="secondary">{t("unsavedChanges")}</Badge>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-muted-foreground"
        onClick={() => void saveActiveView()}
      >
        {t("save")}
      </Button>
    </span>
  ) : null;

  return (
    <section aria-label={t("contacts")} className="flex flex-col gap-3">
      <TableToolbar
        view={
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <SmartListTabs
              activeId={view.activeListId}
              onSelect={view.applyList}
              saveOpen={saveOpen}
              onSaveOpenChange={handleSaveOpenChange}
              draft={saveDraft}
            />
            {unsavedBadge}
          </span>
        }
        activeFilterCount={view.filters.groups.reduce(
          (count, group) => count + group.conditions.length,
          0,
        )}
        onOpenFilters={() => setFiltersOpen(true)}
        sortTrigger={
          <SortPopover
            open={sortOpen}
            onOpenChange={setSortOpen}
            sort={view.sort}
            onApply={(sort: TableSort) => {
              view.setSort(sort);
              view.setPage(1);
            }}
            fieldDescriptors={fieldDescriptors}
          />
        }
        countLabel={t("contactTmpl", { total: total })}
        searchValue={searchInput}
        onSearchChange={(value) => {
          setSearchInput(value);
          if (searchTimer.current) clearTimeout(searchTimer.current);
          searchTimer.current = setTimeout(() => {
            committedSearch.current = value;
            view.setSearch(value);
          }, SEARCH_DEBOUNCE_MS);
        }}
        searchPlaceholder={t("searchContacts")}
        actions={toolbarActions}
        menuItems={kebabItems}
      />
      {notice !== null && (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      <ContactsBulkBar
        selectedCount={selectedCount}
        totalCount={total}
        onSelectAll={() => void selectAll()}
        onClearSelection={() => view.setSelectedIds([])}
        primary={bulkPrimary}
        menuGroups={bulkMenuGroups}
      />
      <CrmTable
        rows={contacts}
        columns={visibleColumns}
        getRowId={(contact) => contact.id}
        selectedIds={view.selectedIds}
        onSelectedIdsChange={view.setSelectedIds}
        sort={view.sort}
        onSortChange={(sort) => {
          view.setSort(sort);
          view.setPage(1);
        }}
        onRowClick={(contact) => router.push(crmContactRoute(contact.id))}
        loading={isPlaceholderData && isFetching}
        stickyHeader
        error={errorContent}
        empty={emptyContent}
        footer={
          <TablePagination
            page={view.page}
            pageCount={pageCount}
            onPageChange={view.setPage}
            pageSize={view.pageSize}
            onPageSizeChange={(pageSize) => {
              view.setPageSize(pageSize);
              view.setPage(1);
            }}
          />
        }
      />
      <FilterDrawer
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        filters={toKitFilters(view.filters)}
        onApply={(filters: TableFilters) => {
          view.setFilters(toContractFilters(filters));
          view.setPage(1);
        }}
        fieldDescriptors={fieldDescriptors}
      />
      <ColumnsManager
        open={columnsOpen}
        onOpenChange={setColumnsOpen}
        allColumns={allColumns.map((column) => ({
          id: column.id,
          label: column.label,
          group: column.group,
        }))}
        visibleIds={view.visibleColumnIds}
        onApply={view.setVisibleColumnIds}
        addCustomField={
          <Button
            variant="link"
            size="sm"
            className="self-start px-2"
            onClick={() => router.push(routes.crmCustomFields)}
          >
            <ListChecksIcon aria-hidden />

            {t("manageCustomFields")}
          </Button>
        }
      />
      <TagBulkDialog
        mode={bulkDialog === "removeTags" ? "remove" : "add"}
        open={bulkDialog === "addTags" || bulkDialog === "removeTags"}
        onOpenChange={(open) => {
          if (!open) setBulkDialog(null);
        }}
        selectedIds={view.selectedIds}
        records={records}
        tags={tags}
        onApplied={onTagApplied}
      />
      <DeleteContactsDialog
        open={bulkDialog === "delete"}
        selectedIds={view.selectedIds}
        onOpenChange={(open) => {
          if (!open) setBulkDialog(null);
        }}
        onDeleted={afterBulkChange}
        onNotice={setNotice}
      />
      <BulkMessageDialog
        mode={messageMode}
        onOpenChange={(open) => {
          if (!open) setMessageMode(null);
        }}
        selectedIds={view.selectedIds}
        records={records}
        enabledChannels={enabledChannels}
        onFinished={afterBulkAction}
      />
      <BulkWorkflowDialog
        open={bulkDialog === "workflow"}
        onOpenChange={(open) => {
          if (!open) setBulkDialog(null);
        }}
        selectedIds={view.selectedIds}
        records={records}
        onFinished={afterBulkAction}
      />
      <BulkCompanyDialog
        open={bulkDialog === "company"}
        onOpenChange={(open) => {
          if (!open) setBulkDialog(null);
        }}
        selectedIds={view.selectedIds}
        records={records}
        onFinished={afterBulkAction}
      />
      <BulkOpportunityDialog
        open={bulkDialog === "opportunity"}
        onOpenChange={(open) => {
          if (!open) setBulkDialog(null);
        }}
        selectedIds={view.selectedIds}
        records={records}
        onFinished={afterBulkAction}
      />
      {mergeSurvivor && mergeLoser && bulkDialog === "merge" && (
        <MergeSheet
          key={`${mergeSurvivor.id}:${mergeLoser.id}`}
          pair={{ survivor: mergeSurvivor, loser: mergeLoser, reasons: [] }}
          open
          onOpenChange={(open) => {
            if (!open) setBulkDialog(null);
          }}
          onMerged={afterBulkChange}
        />
      )}
      <ContactDrawer open={adding} onOpenChange={setAdding} />
      <Toaster position="top-center" />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Cells

const DASH = <span className="text-muted-foreground">—</span>;

function renderCell(
  columnId: string,
  contact: CrmContact,
  translate: (key: string) => string,
) {
  if (columnId === "name") {
    return (
      <span className="flex items-center gap-2">
        <Avatar size="sm">
          <AvatarFallback className="text-foreground">
            {initialsOf(contact.name)}
          </AvatarFallback>
        </Avatar>
        <span className="truncate font-medium">{contact.name}</span>
      </span>
    );
  }
  if (columnId === "tags") {
    if (contact.tags.length === 0) return DASH;
    return (
      <span className="flex flex-wrap gap-1">
        {contact.tags.map((tag) => (
          <TagChip key={tag.id} tag={tag} />
        ))}
      </span>
    );
  }
  const text = contactCellText(contact, columnId, translate);
  if (text === "") return DASH;
  return <span className="block truncate">{text}</span>;
}

function TagChip({ tag }: { tag: CrmTag }) {
  const hex = /^#[0-9a-fA-F]{3,8}$/.test(tag.color ?? "");
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs whitespace-nowrap">
      {hex && (
        <span
          aria-hidden="true"
          className="size-2 rounded-full"
          style={{ backgroundColor: tag.color ?? undefined }}
        />
      )}
      {tag.name}
    </span>
  );
}

function filenameSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? "smart-list" : slug;
}

// ---------------------------------------------------------------------------
// Tag bulk dialog

type TagBulkDialogProps = {
  mode: "add" | "remove";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedIds: readonly string[];
  records: ReadonlyMap<string, CrmContact>;
  tags: readonly CrmTag[];
  onApplied: (result: BulkResult) => void;
};

/**
 * Adds or removes tags on the selection, contact by contact: each contact
 * keeps its other tags, because `setContactTags` replaces the whole set.
 * Selected contacts whose current tags aren't loaded are skipped, since a
 * blind replace would erase their tags.
 */
function TagBulkDialog({
  mode,
  open,
  onOpenChange,
  selectedIds,
  records,
  tags,
  onApplied,
}: TagBulkDialogProps) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [newTagName, setNewTagName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const pending = useRef<Promise<unknown>>(Promise.resolve());

  // Resetting on close keeps every open starting from a clean draft; the
  // dialog's own close event is the only way it unmounts its state.
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setChosen(new Set());
      setNewTagName("");
      setError(null);
    }
    onOpenChange(next);
  };

  const known = selectedIds
    .map((id) => records.get(id))
    .filter((contact): contact is CrmContact => contact !== undefined);
  const skipped = selectedIds.length - known.length;

  const removableTags = useMemo(() => {
    if (mode !== "remove") return tags;
    const present = new Set<string>();
    for (const contact of known) {
      for (const tag of contact.tags) present.add(tag.id);
    }
    return tags.filter((tag) => present.has(tag.id));
  }, [mode, tags, known]);

  const apply = async () => {
    setWorking(true);
    setError(null);
    const previous = pending.current.catch(() => undefined);
    const request = previous.then(async () => {
      let createdTag: CrmTag | undefined;
      const name = newTagName.trim();
      if (mode === "add" && name !== "") {
        const existing = tags.find(
          (tag) => tag.name.trim().toLowerCase() === name.toLowerCase(),
        );
        if (existing) {
          createdTag = existing;
        } else {
          const [tagError, tag] = await safe(
            client.crm.createTag({ name, color: null }),
          );
          if (!tag) {
            return {
              ok: false as const,
              message: crmErrorMessage(
                tagError,
                t("theTagCouldnTBeCreatedTryAgain"),
              ),
            };
          }
          createdTag = tag;
        }
      }
      const chosenIds = [...chosen];
      let applied = 0;
      let failed = 0;
      for (const contact of known) {
        const current = contact.tags.map((tag) => tag.id);
        const next =
          mode === "add"
            ? [
                ...new Set([
                  ...current,
                  ...chosenIds,
                  ...(createdTag ? [createdTag.id] : []),
                ]),
              ]
            : current.filter(
                (id) =>
                  !chosenIds.includes(id) &&
                  (createdTag === undefined || id !== createdTag.id),
              );
        if (sameIds(current, next)) continue;
        const [saveError] = await safe(
          client.crm.setContactTags({ id: contact.id, tagIds: next }),
        );
        if (saveError) failed += 1;
        else applied += 1;
      }
      return { ok: true as const, applied, failed, skipped };
    });
    pending.current = request;
    try {
      const result = await request;
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (mode === "add") {
        // A new tag may have been created in the loop above; refetch cheaply.
        void queryClient.invalidateQueries({
          queryKey: orpc.crm.listTags.key(),
        });
      }
      onApplied({
        applied: result.applied,
        skipped: result.skipped,
        failed: result.failed,
      });
      handleOpenChange(false);
    } finally {
      if (pending.current === request) pending.current = Promise.resolve();
      setWorking(false);
    }
  };

  const canApply =
    chosen.size > 0 || (mode === "add" && newTagName.trim() !== "");

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            {mode === "add" ? t("addTags") : t("removeTags")}
          </DialogTitle>
          <DialogDescription>
            {mode === "add"
              ? t("everySelectedContactKeepsItsOtherTags")
              : t("onlyTheChosenTagsAreRemovedTheRestStay")}
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-56">
          <ul className="flex flex-col gap-1">
            {removableTags.map((tag) => (
              <li key={tag.id}>
                <label
                  htmlFor={`bulk-tag-${tag.id}`}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50"
                >
                  <Checkbox
                    id={`bulk-tag-${tag.id}`}
                    checked={chosen.has(tag.id)}
                    onCheckedChange={(checked) => {
                      const next = new Set(chosen);
                      if (checked === true) next.add(tag.id);
                      else next.delete(tag.id);
                      setChosen(next);
                    }}
                  />
                  <span className="truncate text-sm">{tag.name}</span>
                </label>
              </li>
            ))}
            {removableTags.length === 0 && (
              <li className="px-2 py-1 text-sm text-muted-foreground">
                {mode === "remove"
                  ? t("noneOfTheSelectedContactsHasTags")
                  : t("noTagsYet")}
              </li>
            )}
          </ul>
        </ScrollArea>
        {mode === "add" && (
          <Field>
            <FieldLabel htmlFor="bulk-tag-new">
              {t("orCreateANewTag")}
            </FieldLabel>
            <Input
              id="bulk-tag-new"
              value={newTagName}
              onChange={(event) => setNewTagName(event.target.value)}
              placeholder="Newsletter"
            />
          </Field>
        )}
        {skipped > 0 && (
          <p className="text-sm text-muted-foreground">
            {t("skippedNotLoaded", { count: skipped })}
          </p>
        )}
        {error !== null && <FieldError>{error}</FieldError>}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {t("cancel")}
          </DialogClose>
          <Button disabled={working || !canApply} onClick={() => void apply()}>
            {working ? t("applying") : mode === "add" ? t("add") : t("remove")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const bSet = new Set(b);
  return a.every((id) => bSet.has(id));
}

// ---------------------------------------------------------------------------
// Delete dialog

/** Undo stays available for this long after a bulk delete completes. */
const BULK_DELETE_UNDO_MS = 10_000;

function DeleteContactsDialog({
  open,
  selectedIds,
  onOpenChange,
  onDeleted,
  onNotice,
}: {
  open: boolean;
  selectedIds: readonly string[];
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
  /** Surfaces the partial-failure outcome on the page, not inside the dialog. */
  onNotice: (message: string) => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [working, setWorking] = useState(false);
  const pending = useRef<Promise<unknown>>(Promise.resolve());

  const handleOpenChange = onOpenChange;

  const restore = async (ids: readonly string[]) => {
    let restored = 0;
    for (const id of ids) {
      const [restoreError] = await safe(client.crm.restoreContact({ id }));
      if (restoreError) continue;
      restored += 1;
    }
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContacts.key(),
    });
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunities.key(),
    });
    toast.success(t("contactsRestored", { count: restored }));
  };

  const remove = async () => {
    setWorking(true);
    const ids = [...selectedIds];
    const previous = pending.current.catch(() => undefined);
    const request = previous.then(async () => {
      let failed = 0;
      const deletedIds: string[] = [];
      for (const id of ids) {
        const [deleteError] = await safe(client.crm.deleteContact({ id }));
        if (deleteError) failed += 1;
        else deletedIds.push(id);
      }
      return { failed, deletedIds };
    });
    pending.current = request;
    try {
      const result = await request;
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listContacts.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listOpportunities.key(),
      });
      // Rows are already gone, so the dialog never stays open over a
      // half-deleted world; the outcome lands on the page instead.
      onDeleted();
      handleOpenChange(false);
      if (result.failed > 0) {
        onNotice(
          t("deletedWithFailures", {
            deleted: result.deletedIds.length,
            failed: result.failed,
          }),
        );
        return;
      }
      // The deletes are tombstones: one undo brings every record back.
      toast.success(t("contactsDeleted", { count: result.deletedIds.length }), {
        duration: BULK_DELETE_UNDO_MS,
        action: {
          label: t("undo"),
          onClick: () => void restore(result.deletedIds),
        },
      });
    } finally {
      if (pending.current === request) pending.current = Promise.resolve();
      setWorking(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            {t("deleteContactsConfirm", { count: selectedIds.length })}
          </DialogTitle>
          <DialogDescription>
            {t("deleteContactsDescription")}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {t("cancel")}
          </DialogClose>
          <Button
            variant="destructive"
            disabled={working}
            onClick={() => void remove()}
          >
            {working ? t("deleting") : t("delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
