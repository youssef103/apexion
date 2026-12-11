"use client";
import { useTranslations } from "next-intl";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BuildingIcon, PlusIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@systemcraft/design-system/components";
import {
  CRM_PAGE_SIZE_DEFAULT,
  CRM_SEARCH_MAX_LENGTH,
  type CrmCompany,
  type CrmSmartListFilter,
  type CrmSmartListSort,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import {
  crmCompanyFieldDescriptors,
  type CrmFieldKind,
} from "@/features/crm/shared";
import { companyColumnLabel } from "@/features/crm/shared";
import { routes } from "@/lib/routes";
import { CompanyDrawer } from "./company-drawer";
import { formatDate } from "@/features/crm/shared";
import { ColumnsManager } from "@/components/ui/table-kit/columns-manager";
import { CrmTable } from "@/components/ui/table-kit/crm-table";
import { FilterDrawer } from "@/components/ui/table-kit/filter-drawer";
import { TablePagination } from "@/components/ui/table-kit/pagination";
import { SortPopover } from "@/components/ui/table-kit/sort-popover";
import { TableToolbar } from "@/components/ui/table-kit/toolbar";
import { useTableColumns } from "@/components/ui/table-kit/use-table-columns";
import { orderByVisibleIds } from "@/components/ui/table-kit/table-columns";
import type {
  TableColumn,
  TableFieldKind,
  TableFilterDescriptor,
  TableFilters,
  TableSort,
} from "@/components/ui/table-kit/types";

const PAGE_SIZE_OPTIONS = [20, 50, 100];
const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_VISIBLE_COLUMN_IDS = [
  "name",
  "domain",
  "phone",
  "email",
  "city",
  "createdAt",
];

const TABLE_FIELD_KINDS: Record<CrmFieldKind, TableFieldKind> = {
  text: "text",
  number: "number",
  date: "date",
  select: "select",
  tag: "tags",
};

/** Column-manager groups: who the company is, where it is, when it arrived. */
const COLUMN_GROUPS = (t: (key: string) => string): Record<string, string> => ({
  name: t("company"),
  domain: t("company"),
  phone: t("company"),
  email: t("company"),
  street: t("address"),
  city: t("address"),
  state: t("address"),
  country: t("address"),
  postalCode: t("address"),
  createdAt: t("activity"),
});

const COLUMN_WIDTHS: Record<string, string | undefined> = {
  name: "w-56",
  domain: "w-44",
  phone: "w-40",
  email: "w-52",
  street: "w-56",
  city: "w-36",
  state: "w-32",
  country: "w-36",
  postalCode: "w-28",
  createdAt: "w-36",
};

const COMPANY_FIELDS = crmCompanyFieldDescriptors();

const COMPANY_FILTER_FIELDS = (
  t: (key: string) => string,
): TableFilterDescriptor[] =>
  COMPANY_FIELDS.map((field) => ({
    field: field.id,
    label: companyColumnLabel(field.id, t),
    kind: TABLE_FIELD_KINDS[field.kind],
    group: COLUMN_GROUPS(t)[field.id],
  }));

const COMPANY_COLUMN_METAS = (t: (key: string) => string) =>
  COMPANY_FIELDS.map((field) => ({
    id: field.id,
    label: field.label,
    group: COLUMN_GROUPS(t)[field.id],
  }));

function TextCell({ value }: { value: string | null | undefined }) {
  if (value) {
    return <span className="block truncate">{value}</span>;
  }
  return <span className="text-muted-foreground">—</span>;
}

function NameCell({ company }: { company: CrmCompany }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate font-medium">{company.name}</span>
      {company.domain ? (
        <span className="truncate text-xs text-muted-foreground">
          {company.domain}
        </span>
      ) : null}
    </span>
  );
}

const companyColumns = (
  t: (key: string) => string,
): TableColumn<CrmCompany>[] =>
  COMPANY_FIELDS.map((field) => {
    const base = {
      id: field.id,
      label: companyColumnLabel(field.id, t),
      kind: TABLE_FIELD_KINDS[field.kind],
      width: COLUMN_WIDTHS[field.id],
      group: COLUMN_GROUPS(t)[field.id],
    };
    switch (field.id) {
      case "name":
        return {
          ...base,
          cell: (company: CrmCompany) => <NameCell company={company} />,
        };
      case "domain":
        return {
          ...base,
          cell: (company: CrmCompany) => <TextCell value={company.domain} />,
        };
      case "phone":
        return {
          ...base,
          cell: (company: CrmCompany) => <TextCell value={company.phone} />,
        };
      case "email":
        return {
          ...base,
          cell: (company: CrmCompany) => <TextCell value={company.email} />,
        };
      case "street":
        return {
          ...base,
          cell: (company: CrmCompany) => <TextCell value={company.street} />,
        };
      case "city":
        return {
          ...base,
          cell: (company: CrmCompany) => <TextCell value={company.city} />,
        };
      case "state":
        return {
          ...base,
          cell: (company: CrmCompany) => <TextCell value={company.state} />,
        };
      case "country":
        return {
          ...base,
          cell: (company: CrmCompany) => <TextCell value={company.country} />,
        };
      case "postalCode":
        return {
          ...base,
          cell: (company: CrmCompany) => (
            <TextCell value={company.postalCode} />
          ),
        };
      case "createdAt":
        return {
          ...base,
          cell: (company: CrmCompany) => (
            <>Added {formatDate(company.createdAt)}</>
          ),
        };
      default:
        return {
          ...base,
          cell: () => null,
          sortable: false,
          filterable: false,
        };
    }
  });

/**
 * The workspace's CRM companies as a table: search, filters, sort, and column
 * choices over the paginated list. Rows open the company's drawer; the add
 * button opens the same drawer in its add form.
 */
export function CompaniesTab() {
  const t = useTranslations("crm");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<TableFilters>({ groups: [] });
  const [sort, setSort] = useState<TableSort>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(CRM_PAGE_SIZE_DEFAULT);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const columnCatalog = COMPANY_COLUMN_METAS(t).map((meta) => ({
    ...meta,
    locked: meta.id === "name",
    defaultVisible: DEFAULT_VISIBLE_COLUMN_IDS.includes(meta.id),
  }));
  const columnsState = useTableColumns("crm-companies", columnCatalog, {
    reorderable: true,
  });
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // The toolbar owns the keystrokes; the query waits for a settled value.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim().slice(0, CRM_SEARCH_MAX_LENGTH));
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // The kit's filter shape is decoupled from the contract; the list query
  // wants the smart-list AST with each group's constant "and".
  const contractFilters = useMemo<CrmSmartListFilter>(
    () => ({
      groups: filters.groups.map((group) => ({
        op: "and",
        conditions: group.conditions,
      })),
    }),
    [filters],
  );

  // Optional keys are only set when in use, so the resting query matches the
  // page's server prefetch exactly, whatever serializes the input.
  const input = useMemo(() => {
    const query: {
      filters: CrmSmartListFilter;
      page: number;
      pageSize: number;
      search?: string;
      sort?: CrmSmartListSort;
    } = { filters: contractFilters, page, pageSize };
    if (search) query.search = search;
    if (sort) query.sort = sort;
    return query;
  }, [contractFilters, page, pageSize, search, sort]);

  const { data, isPending } = useQuery({
    ...orpc.crm.listCompanies.queryOptions({ input }),
    placeholderData: keepPreviousData,
  });
  const companies = data?.companies ?? [];
  const total = data?.total ?? 0;
  const activeFilterCount = filters.groups.reduce(
    (count, group) => count + group.conditions.length,
    0,
  );
  const isEmptyWorkspace =
    total === 0 && activeFilterCount === 0 && search === "";

  const visibleColumns = orderByVisibleIds(
    companyColumns(t),
    columnsState.visibleIds,
  );
  const selected = companies.find((entry) => entry.id === selectedId) ?? null;

  return (
    <section
      aria-label={t("companies")}
      className="flex min-w-0 flex-col gap-3"
    >
      <TableToolbar
        activeFilterCount={activeFilterCount}
        onOpenFilters={() => setFiltersOpen(true)}
        sortTrigger={
          <SortPopover
            open={sortOpen}
            onOpenChange={setSortOpen}
            sort={sort}
            onApply={(next) => {
              setSort(next);
              setPage(1);
            }}
            fieldDescriptors={COMPANY_FILTER_FIELDS(t)}
          />
        }
        countLabel={t("label", { total: total })}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder={t("searchCompanies")}
        actions={[
          {
            label: t("addCompany"),
            icon: <PlusIcon aria-hidden />,
            onSelect: () => setAdding(true),
          },
        ]}
        menuItems={[
          {
            label: t("columns"),
            onSelect: () => setColumnsOpen(true),
          },
          {
            label: t("importCompanies"),
            onSelect: () => {
              window.location.href = routes.crmImports;
            },
          },
        ]}
      />
      <CrmTable
        rows={companies}
        columns={visibleColumns}
        getRowId={(company) => company.id}
        sort={sort}
        onSortChange={(next) => {
          setSort(next);
          setPage(1);
        }}
        onRowClick={(company) => setSelectedId(company.id)}
        loading={isPending}
        empty={
          isEmptyWorkspace ? (
            <Empty className="py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BuildingIcon aria-hidden />
                </EmptyMedia>
                <EmptyTitle>{t("noCompaniesYet")}</EmptyTitle>
                <EmptyDescription>
                  {t("addACompanyToStartTrackingYourDealsWithIt")}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAdding(true)}
                >
                  <PlusIcon data-icon="inline-start" aria-hidden />

                  {t("addCompany")}
                </Button>
              </EmptyContent>
            </Empty>
          ) : undefined
        }
        footer={
          <TablePagination
            page={page}
            pageCount={data?.pageCount ?? 1}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={(next) => {
              setPageSize(next);
              setPage(1);
            }}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
          />
        }
      />
      <FilterDrawer
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        filters={filters}
        onApply={(next) => {
          setFilters(next);
          setPage(1);
        }}
        fieldDescriptors={COMPANY_FILTER_FIELDS(t)}
      />
      <ColumnsManager
        {...columnsState.managerProps}
        open={columnsOpen}
        onOpenChange={setColumnsOpen}
      />
      <CompanyDrawer
        key={adding ? "add" : (selectedId ?? "closed")}
        company={adding ? null : selected}
        open={adding || selected !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false);
            setSelectedId(null);
          }
        }}
      />
    </section>
  );
}
