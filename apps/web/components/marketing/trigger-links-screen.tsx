"use client";

import { useLocale, useTranslations } from "next-intl";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Toaster,
} from "@systemcraft/design-system/components";
import {
  createMarketingTriggerLinkSchema,
  type MarketingTriggerLink,
} from "@systemcraft/shared";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  BarChart3Icon,
  EllipsisIcon,
  LinkIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { useReadableError, formatDate } from "./marketing-shared";

const MERGE_TAGS = [
  "{{contact.first_name}}",
  "{{contact.last_name}}",
  "{{contact.email}}",
  "{{contact.phone}}",
  "{{location.name}}",
] as const;

function trackedUrl(linkKey: string | null): string | null {
  if (!linkKey || typeof window === "undefined") return null;
  return `${window.location.origin}/t/${linkKey}`;
}

function useCopyText() {
  const t = useTranslations("marketing");
  return async (value: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("trigger.copied"));
    } catch {
      toast.error(t("trigger.copyFailed"));
    }
  };
}

function ListError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p className="text-sm font-medium">{t("trigger.loadError")}</p>
      <p className="max-w-md text-sm text-muted-foreground">
        {readableError(error)}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("common.tryAgain")}
      </Button>
    </div>
  );
}

function TriggerLinkDialog({
  link,
  onClose,
}: {
  link: MarketingTriggerLink | null;
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [name, setName] = useState(link?.name ?? "");
  const [url, setUrl] = useState(link?.url ?? "");
  const [error, setError] = useState<string | null>(null);

  const parsed = createMarketingTriggerLinkSchema.safeParse({ name, url });
  const valid = parsed.success;
  const [touched, setTouched] = useState(false);
  const nameProblem = !name.trim() ? t("trigger.nameRequired") : null;
  const urlProblem = !url.trim()
    ? t("trigger.urlRequired")
    : parsed.success || nameProblem
      ? null
      : t("trigger.urlInvalid");

  const save = useMutation({
    mutationFn: async () => {
      const values = createMarketingTriggerLinkSchema.parse({ name, url });
      return link
        ? client.marketing.triggerLinks.update({ id: link.id, ...values })
        : client.marketing.triggerLinks.create(values);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.triggerLinks.key(),
      });
      toast.success(link ? t("trigger.updated") : t("trigger.created"));
      onClose();
    },
    onError: (cause) => setError(readableError(cause)),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {link ? t("trigger.edit") : t("trigger.add")}
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel>
              {t("common.name")} <span className="text-destructive">*</span>
            </FieldLabel>
            <Input
              value={name}
              maxLength={160}
              placeholder={t("trigger.enterName")}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => setTouched(true)}
              aria-invalid={touched && nameProblem ? true : undefined}
              aria-describedby="trigger-name-problem"
              autoFocus
            />
            {touched && nameProblem ? (
              <FieldError id="trigger-name-problem">{nameProblem}</FieldError>
            ) : null}
          </Field>
          <Field>
            <FieldLabel>
              {t("trigger.urlLabel")}{" "}
              <span className="text-destructive">*</span>
            </FieldLabel>
            <InputGroup>
              <InputGroupInput
                type="url"
                value={url}
                placeholder={t("trigger.enterUrl")}
                onChange={(event) => setUrl(event.target.value)}
                onBlur={() => setTouched(true)}
                aria-invalid={touched && urlProblem ? true : undefined}
                aria-describedby="trigger-url-problem"
              />
              <InputGroupAddon align="inline-end">
                <LinkIcon className="size-4 text-muted-foreground" />
              </InputGroupAddon>
            </InputGroup>
            {touched && urlProblem ? (
              <FieldError id="trigger-url-problem">{urlProblem}</FieldError>
            ) : null}
            <div className="flex flex-col gap-1.5 pt-1">
              <span className="text-xs text-muted-foreground">
                {t("trigger.mergeTagHint")}
              </span>
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label={t("trigger.insertMergeTag")}
              >
                {MERGE_TAGS.map((tag) => (
                  <Button
                    key={tag}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 font-mono text-xs"
                    onClick={() => setUrl((value) => `${value}${tag}`)}
                  >
                    {tag}
                  </Button>
                ))}
              </div>
            </div>
          </Field>
          {error ? <FieldError>{error}</FieldError> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={save.isPending}
            onClick={() => {
              setTouched(true);
              if (valid) save.mutate();
            }}
          >
            {save.isPending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AnalyzePanel() {
  const t = useTranslations("marketing");
  const analyzeCols = useTableColumns("marketing-trigger-link-analytics", [
    { id: "name", label: t("common.name"), locked: true },
    { id: "clicks", label: t("trigger.clicksRecorded") },
    { id: "last30", label: t("trigger.analyzeLast30") },
  ]);
  const analytics = useQuery(
    orpc.marketing.triggerLinks.analytics.queryOptions({ input: {} }),
  );
  if (analytics.isPending) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border bg-card p-4">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (analytics.isError) {
    return (
      <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
        {t("trigger.analyzeLoadError")}{" "}
        <Button variant="outline" size="sm" onClick={() => void analytics.refetch()}>
          {t("common.tryAgain")}
        </Button>
      </div>
    );
  }
  const data = analytics.data;
  const last30 = data.byDay.reduce((sum, d) => sum + d.clicks, 0);
  // Zero-fill the last 30 days so a single busy day doesn't fill the chart.
  const counts = new Map(data.byDay.map((d) => [d.day.slice(0, 10), d.clicks]));
  const days = Array.from({ length: 30 }, (_, index) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - (29 - index));
    const day = date.toISOString().slice(0, 10);
    return { day, clicks: counts.get(day) ?? 0 };
  });
  const max = Math.max(1, ...days.map((d) => d.clicks));
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">{t("trigger.analyzeTotal")}</p>
          <p className="text-2xl font-semibold tabular-nums">{data.totalClicks}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">{t("trigger.analyzeLast30")}</p>
          <p className="text-2xl font-semibold tabular-nums">{last30}</p>
        </div>
      </div>
      <div className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 text-sm font-medium">{t("trigger.analyzeDaily")}</h2>
        {data.byDay.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("trigger.analyzeNoClicks")}</p>
        ) : (
          <div className="flex h-32 items-end gap-1" role="img" aria-label={t("trigger.analyzeDaily")}>
            {days.map((d) => (
              <div
                key={d.day}
                title={`${d.day}: ${d.clicks}`}
                className={cn(
                  "min-w-1 flex-1 rounded-t",
                  d.clicks > 0 ? "bg-primary" : "bg-muted",
                )}
                style={{ height: `${Math.max(4, (d.clicks / max) * 100)}%` }}
              />
            ))}
          </div>
        )}
        {data.byDay.length > 0 ? (
          <div className="mt-1 flex justify-between text-xs text-muted-foreground tabular-nums" aria-hidden="true">
            <span>{days[0]?.day}</span>
            <span>{days[days.length - 1]?.day}</span>
          </div>
        ) : null}
        {data.byDay.length > 0 ? (
          <table className="sr-only">
            <caption>{t("trigger.analyzeDaily")}</caption>
            <tbody>
              {data.byDay.map((d) => (
                <tr key={d.day}>
                  <th scope="row">{d.day}</th>
                  <td>{d.clicks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
      <div className="rounded-xl border bg-card">
        <div className="flex items-center justify-between gap-2 border-b p-3">
          <h2 className="text-sm font-medium">{t("trigger.analyzeTopLinks")}</h2>
          <ManageFieldsButton manager={analyzeCols.managerProps} />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              {analyzeCols.isVisible("name") && (<TableHead>{t("common.name")}</TableHead>)}
              {analyzeCols.isVisible("clicks") && (<TableHead>{t("trigger.clicksRecorded")}</TableHead>)}
              {analyzeCols.isVisible("last30") && (<TableHead>{t("trigger.analyzeLast30")}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.links.map((l) => (
              <TableRow key={l.id}>
                {analyzeCols.isVisible("name") && (<TableCell>{l.name}</TableCell>)}
                {analyzeCols.isVisible("clicks") && (<TableCell className="tabular-nums">{l.clicks}</TableCell>)}
                {analyzeCols.isVisible("last30") && (<TableCell className="tabular-nums">{l.last30Days}</TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export function TriggerLinksScreen() {
  const t = useTranslations("marketing");
  const cols = useTableColumns("marketing-trigger-links", [
    { id: "name", label: t("common.name"), locked: true },
    { id: "url", label: t("trigger.urlLabel") },
    { id: "linkKey", label: t("trigger.linkKey") },
    { id: "clicks", label: t("trigger.clicksRecorded") },
    { id: "updated", label: t("common.dateUpdated") },
  ]);
  const locale = useLocale();
  const readableError = useReadableError();
  const copyText = useCopyText();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<MarketingTriggerLink | "new" | null>(
    null,
  );
  const [tab, setTab] = useState<"link" | "analyze">("link");

  const term = search.trim();
  const listInput = term
    ? { page, pageSize, search: term }
    : { page, pageSize };
  const list = useQuery({
    ...orpc.marketing.triggerLinks.list.queryOptions({ input: listInput }),
    placeholderData: keepPreviousData,
  });

  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const remove = useMutation({
    mutationFn: (id: string) => client.marketing.triggerLinks.remove({ id }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.triggerLinks.key(),
      });
      toast.success(t("trigger.deleted"));
    },
    onError: (error) => toast.error(readableError(error)),
  });

  return (
    <div className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <Toaster position="top-center" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("trigger.heading")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("trigger.subtitle")}
          </p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <PlusIcon className="size-4" /> {t("trigger.new")}
        </Button>
      </div>

      <div role="tablist" className="flex gap-1 border-b">
        {(["link", "analyze"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${
              tab === value
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setTab(value)}
          >
            {value === "analyze" ? <BarChart3Icon className="size-4" /> : <LinkIcon className="size-4" />}
            {value === "link" ? t("trigger.tabLink") : t("trigger.tabAnalyze")}
          </button>
        ))}
      </div>

      {tab === "analyze" ? <AnalyzePanel /> : null}
      <div
        hidden={tab !== "link"}
        className="flex flex-col rounded-xl border border-border bg-card"
      >
        <div className="flex items-center justify-end gap-2 border-b p-3">
          <ManageFieldsButton manager={cols.managerProps} />
          <div className="relative w-64 max-w-full">
            <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-9 ps-8"
              placeholder={t("common.search")}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        {list.isPending ? (
          <div className="flex flex-col gap-2 p-4">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-8 w-full" />
            ))}
          </div>
        ) : list.isError ? (
          <ListError error={list.error} onRetry={() => void list.refetch()} />
        ) : items.length === 0 ? (
          <Empty className="border-0">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LinkIcon />
              </EmptyMedia>
              <EmptyTitle>{t("trigger.noLinks")}</EmptyTitle>
              <EmptyDescription>
                {t("trigger.noLinksDescription")}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" onClick={() => setEditing("new")}>
                <PlusIcon className="size-4" /> {t("trigger.new")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {cols.isVisible("name") && (<TableHead className="min-w-40">{t("common.name")}</TableHead>)}
                {cols.isVisible("url") && (<TableHead className="min-w-64">
                  {t("trigger.urlLabel")}
                </TableHead>)}
                {cols.isVisible("linkKey") && (<TableHead>{t("trigger.linkKey")}</TableHead>)}
                {cols.isVisible("clicks") && (<TableHead title={t("trigger.clicksHint")}>
                  {t("trigger.clicksRecorded")}
                </TableHead>)}
                {cols.isVisible("updated") && (<TableHead>{t("common.dateUpdated")}</TableHead>)}
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((link) => (
                <TableRow key={link.id}>
                  {cols.isVisible("name") && (<TableCell>
                    <button
                      type="button"
                      className="rounded-sm text-sm font-medium transition-colors duration-150 ease-out-expo outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                      onClick={() => setEditing(link)}
                    >
                      {link.name}
                    </button>
                  </TableCell>)}
                  {cols.isVisible("url") && (<TableCell className="max-w-80">
                    <div className="flex items-center gap-2">
                      <span
                        className="truncate text-sm text-muted-foreground"
                        title={link.url}
                      >
                        {link.url}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("common.copyItemUrl", {
                          name: link.name,
                        })}
                        onClick={() => void copyText(link.url)}
                      >
                        <CopyIcon />
                      </Button>
                    </div>
                  </TableCell>)}
                  {cols.isVisible("linkKey") && (<TableCell className="text-sm">
                    {link.linkKey ? (
                      <div className="flex items-center gap-1">
                        <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
                          {link.linkKey}
                        </code>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t("trigger.copyTracked")}
                          onClick={() =>
                            void copyText(trackedUrl(link.linkKey) ?? link.url)
                          }
                        >
                          <CopyIcon />
                        </Button>
                      </div>
                    ) : (
                      "—"
                    )}
                  </TableCell>)}
                  {cols.isVisible("clicks") && (<TableCell className="text-sm tabular-nums">
                    {link.clicks}
                  </TableCell>)}
                  {cols.isVisible("updated") && (<TableCell className="text-sm text-muted-foreground">
                    {formatDate(link.updatedAt, locale)}
                  </TableCell>)}
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("common.optionsFor", {
                              name: link.name,
                            })}
                          />
                        }
                      >
                        <EllipsisIcon />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(link)}>
                          <PencilIcon className="size-4" /> {t("common.edit")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => void copyText(link.url)}
                        >
                          <CopyIcon className="size-4" /> {t("trigger.copyUrl")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => remove.mutate(link.id)}
                        >
                          <Trash2Icon className="size-4" /> {t("common.delete")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>{t("common.rowsPerPage")}</span>
            <Select
              value={String(pageSize)}
              items={[10, 20, 50].map((value) => ({
                value: String(value),
                label: String(value),
              }))}
              onValueChange={(value) => {
                if (value) {
                  setPageSize(Number(value));
                  setPage(1);
                }
              }}
            >
              <SelectTrigger
                size="sm"
                className="w-14"
                aria-label={t("common.rowsPerPageNoColon")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 20, 50].map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="tabular-nums">
              {t("common.countOfTotal", { count: items.length, total })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              <ChevronLeftIcon className="size-4" /> {t("common.previous")}
            </Button>
            <span className="flex size-8 items-center justify-center rounded-md border text-sm tabular-nums">
              {page}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() =>
                setPage((value) => Math.min(totalPages, value + 1))
              }
            >
              {t("common.next")} <ChevronRightIcon className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      {editing ? (
        <TriggerLinkDialog
          link={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
