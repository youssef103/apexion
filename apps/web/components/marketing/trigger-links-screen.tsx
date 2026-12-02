"use client";

import { useTranslations } from "next-intl";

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
  EllipsisIcon,
  LinkIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";

function useReadableError() {
  const t = useTranslations("marketing");
  return (error: unknown): string =>
    error instanceof Error && error.message
      ? error.message
      : t("common.somethingWrong");
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(undefined, { dateStyle: "medium" });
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
              autoFocus
            />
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
              />
              <InputGroupAddon align="inline-end">
                <LinkIcon className="size-4 text-muted-foreground" />
              </InputGroupAddon>
            </InputGroup>
          </Field>
          {error ? <FieldError>{error}</FieldError> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!valid || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TriggerLinksScreen() {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const copyText = useCopyText();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<MarketingTriggerLink | "new" | null>(
    null,
  );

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
          <h1 className="font-display text-3xl tracking-[-0.04em]">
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

      <div className="flex flex-col rounded-xl border border-border bg-card">
        <div className="flex justify-end border-b p-3">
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
                <TableHead className="min-w-40">{t("common.name")}</TableHead>
                <TableHead className="min-w-64">
                  {t("trigger.urlLabel")}
                </TableHead>
                <TableHead title={t("trigger.clicksHint")}>
                  {t("trigger.clicksRecorded")}
                </TableHead>
                <TableHead>{t("common.dateUpdated")}</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((link) => (
                <TableRow key={link.id}>
                  <TableCell>
                    <button
                      type="button"
                      className="rounded-sm text-sm font-medium transition-colors duration-150 ease-out-expo outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                      onClick={() => setEditing(link)}
                    >
                      {link.name}
                    </button>
                  </TableCell>
                  <TableCell className="max-w-80">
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
                  </TableCell>
                  <TableCell className="text-sm tabular-nums">
                    {link.clicks}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(link.updatedAt)}
                  </TableCell>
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
              {items.length} of {total}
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
