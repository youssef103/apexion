"use client";

import { TemplateLibrary } from "@/components/ui/templates/template-library";
import { useLocale, useTranslations } from "next-intl";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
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
  Textarea,
  Toaster,
} from "@systemcraft/design-system/components";
import {
  createMarketingSnippetFolderSchema,
  createMarketingSnippetSchema,
  type MarketingSnippet,
} from "@systemcraft/shared";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EllipsisIcon,
  FolderIcon,
  MailIcon,
  MessageSquareIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { RichTextEditor } from "@/components/ui/rich-text/rich-text-editor";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { SnippetPhonePreview } from "./snippet-preview";
import { useReadableError, formatDate } from "./marketing-shared";

const SNIPPET_MERGE_TAGS = [
  "{{contact.first_name}}",
  "{{contact.last_name}}",
  "{{contact.email}}",
  "{{contact.phone}}",
  "{{location.name}}",
] as const;

/** Appends a tag to the end of the body; inside the last paragraph for HTML. */
function appendMergeTag(body: string, tag: string, html: boolean): string {
  if (html) {
    const closing = body.lastIndexOf("</p>");
    if (closing !== -1) return `${body.slice(0, closing)}${tag}${body.slice(closing)}`;
    return `${body}<p>${tag}</p>`;
  }
  return `${body}${tag}`;
}

type SnippetFolder = { id: string; name: string; createdAt: string };
type Tab = "all" | "folders";
type SnippetType = "text" | "email";
type Editor = {
  snippet: MarketingSnippet | null;
  folderId: string | null;
  type: SnippetType;
} | null;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function plainText(html: string): string {
  // DOMParser builds an inert document: no scripts run and no images or
  // handlers load, unlike assigning untrusted HTML to a live element.
  const doc = new DOMParser().parseFromString(
    html
      .replace(/<br\s*\/?\s*>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6])>/gi, "\n"),
    "text/html",
  );
  return (doc.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

function asHtml(text: string): string {
  return text ? `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>` : "";
}

function bodyPreview(body: string): string {
  return body
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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
      <p className="text-sm font-medium">{t("snippets.loadError")}</p>
      <p className="max-w-md text-sm text-muted-foreground">
        {readableError(error)}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("common.tryAgain")}
      </Button>
    </div>
  );
}

function SnippetDialog({
  snippet,
  initialFolderId,
  initialType,
  folders,
  onClose,
}: {
  snippet: MarketingSnippet | null;
  initialFolderId: string | null;
  initialType: SnippetType;
  folders: SnippetFolder[];
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const tLibrary = useTranslations("common.templateLibrary");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [name, setName] = useState(snippet?.name ?? "");
  const [subject, setSubject] = useState(snippet?.subject ?? "");
  const [body, setBody] = useState(snippet?.body ?? "");
  const [type, setType] = useState<SnippetType>(snippet?.type ?? initialType);
  const [folderId, setFolderId] = useState<string | null>(
    snippet?.folderId ?? initialFolderId,
  );
  const [error, setError] = useState<string | null>(null);

  const missingSubject = type === "email" && !subject.trim();
  const bodyTooLong = body.length > 20_000;

  const save = useMutation({
    mutationFn: async () => {
      const parsed = createMarketingSnippetSchema.safeParse({
        name,
        subject: subject.trim() || null,
        body,
        type,
        folderId,
      });
      if (!parsed.success) throw new Error(t("snippets.nameAndContent"));
      return snippet
        ? client.marketing.snippets.update({ id: snippet.id, ...parsed.data })
        : client.marketing.snippets.create(parsed.data);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.snippets.key(),
      });
      toast.success(snippet ? t("snippets.updated") : t("snippets.created"));
      onClose();
    },
    onError: (cause) => setError(readableError(cause)),
  });

  function changeType(next: SnippetType) {
    if (next === type) return;
    if (type === "email" && next === "text") setBody(plainText(body));
    if (type === "text" && next === "email") setBody(asHtml(body));
    setType(next);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>
            {snippet
              ? t("snippets.edit")
              : type === "email"
                ? t("snippets.createEmail")
                : t("snippets.createText")}
          </DialogTitle>
          <DialogDescription>
            {type === "email"
              ? t("snippets.emailDescription")
              : t("snippets.textDescription")}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_288px]">
          <div className="flex flex-col gap-4">
            {snippet ? null : (
              <details className="rounded-lg border px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium">
                  {tLibrary("start")}
                </summary>
                <div className="mt-3">
                  <TemplateLibrary
                    area="marketing"
                    kind={type}
                    onPick={(result) => {
                      if (result.area !== "marketing") return;
                      setName(result.template.name);
                      setSubject(result.template.subject ?? "");
                      setBody(result.template.body);
                    }}
                  />
                </div>
              </details>
            )}
            <Field>
              <FieldLabel htmlFor="snippet-name">{t("common.name")}</FieldLabel>
              <Input
                id="snippet-name"
                value={name}
                maxLength={120}
                placeholder={t("snippets.welcomeMessage")}
                onChange={(event) => setName(event.target.value)}
                autoFocus
              />
            </Field>
            {type === "email" ? (
              <Field>
                <FieldLabel htmlFor="snippet-subject">
                  {t("common.subject")}
                </FieldLabel>
                <Input
                  id="snippet-subject"
                  value={subject}
                  maxLength={160}
                  placeholder={t("snippets.welcomeStore")}
                  onChange={(event) => setSubject(event.target.value)}
                />
              </Field>
            ) : null}
            <Field>
              <FieldLabel htmlFor="snippet-body">{t("common.body")}</FieldLabel>
              {type === "email" ? (
                <RichTextEditor
                  ai="chat"
                  value={body}
                  onChange={setBody}
                  placeholder={t("snippets.typeMessage")}
                  ariaLabel={t("snippets.snippetBody")}
                  minHeight="9rem"
                />
              ) : (
                <Textarea
                  value={body}
                  maxLength={20_000}
                  placeholder={t("snippets.typeMessage")}
                  className="min-h-36 font-mono text-xs"
                  onChange={(event) => setBody(event.target.value)}
                />
              )}
            </Field>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">
                {t("snippets.insertMergeTag")}
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("snippets.insertMergeTag")}>
                {SNIPPET_MERGE_TAGS.map((tag) => (
                  <Button
                    key={tag}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 font-mono text-xs"
                    onClick={() => setBody((value) => appendMergeTag(value, tag, type === "email"))}
                  >
                    {tag}
                  </Button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel>{t("common.type")}</FieldLabel>
                <Select
                  value={type}
                  items={[
                    { value: "text", label: t("common.text") },
                    { value: "email", label: t("common.email") },
                  ]}
                  onValueChange={(value) =>
                    value && changeType(value as SnippetType)
                  }
                >
                  <SelectTrigger
                    className="w-full"
                    aria-label={t("common.type")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="text">{t("common.text")}</SelectItem>
                    <SelectItem value="email">{t("common.email")}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>{t("common.folder")}</FieldLabel>
                <Select
                  value={folderId ?? "none"}
                  items={[
                    { value: "none", label: t("common.noFolder") },
                    ...folders.map((folder) => ({
                      value: folder.id,
                      label: folder.name,
                    })),
                  ]}
                  onValueChange={(value) =>
                    setFolderId(value === "none" ? null : value)
                  }
                >
                  <SelectTrigger
                    className="w-full"
                    aria-label={t("common.folder")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("common.noFolder")}</SelectItem>
                    {folders.map((folder) => (
                      <SelectItem key={folder.id} value={folder.id}>
                        {folder.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="mb-2 text-sm font-medium">
                {type === "email"
                  ? t("snippets.testEmail")
                  : t("snippets.test")}
              </p>
              {type === "email" ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    placeholder={t("snippets.fromEmail")}
                    aria-label={t("snippets.fromEmail")}
                  />
                  <Input
                    placeholder={t("snippets.toEmail")}
                    aria-label={t("snippets.toEmail")}
                  />
                </div>
              ) : (
                <Input
                  placeholder={t("snippets.phoneNumber")}
                  aria-label={t("snippets.phoneLabel")}
                />
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled
                  title={t("snippets.testUnavailable")}
                >
                  {t("common.send")}
                </Button>
                <span className="text-xs text-muted-foreground">
                  {t("snippets.testUnavailableLong")}
                </span>
              </div>
            </div>
            {error ? <FieldError>{error}</FieldError> : null}
            {bodyTooLong ? (
              <FieldError>{t("snippets.bodyTooLong")}</FieldError>
            ) : null}
          </div>
          <div className="md:sticky md:top-0 md:self-start">
            <SnippetPhonePreview
              t={t}
              type={type}
              body={body}
              subject={subject}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={
              save.isPending ||
              !name.trim() ||
              !body.trim() ||
              missingSubject ||
              bodyTooLong
            }
            onClick={() => save.mutate()}
          >
            {save.isPending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FolderDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: async () => {
      const parsed = createMarketingSnippetFolderSchema.safeParse({ name });
      if (!parsed.success) throw new Error(t("snippets.folderNameRequired"));
      return client.marketing.snippets.createFolder(parsed.data);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.snippets.key(),
      });
      toast.success(t("snippets.folderCreated"));
      onClose();
    },
    onError: (cause) => setError(readableError(cause)),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("snippets.newFolder")}</DialogTitle>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="folder-name">{t("common.name")}</FieldLabel>
          <Input
            id="folder-name"
            value={name}
            maxLength={120}
            placeholder={t("snippets.salesPlaceholder")}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
        </Field>
        {error ? <FieldError>{error}</FieldError> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={create.isPending || !name.trim()}
            onClick={() => create.mutate()}
          >
            {create.isPending ? t("common.creating") : t("common.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SnippetsScreen() {
  const t = useTranslations("marketing");
  const cols = useTableColumns("marketing-snippets", [
    { id: "name", label: t("common.name"), locked: true },
    { id: "body", label: t("common.body") },
    { id: "folder", label: t("common.folder") },
    { id: "type", label: t("common.type") },
    { id: "updated", label: t("common.dateUpdated") },
  ]);
  const locale = useLocale();
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<Editor>(null);
  const [folderDialog, setFolderDialog] = useState(false);

  const term = search.trim();
  const listInput = term
    ? { page, pageSize, search: term }
    : { page, pageSize };
  const list = useQuery({
    ...orpc.marketing.snippets.list.queryOptions({ input: listInput }),
    placeholderData: keepPreviousData,
  });
  const foldersQuery = useQuery(
    orpc.marketing.snippets.folders.queryOptions({ input: {} }),
  );

  const folders = foldersQuery.data ?? [];
  const folderNames = new Map(
    folders.map((folder) => [folder.id, folder.name]),
  );
  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const invalidate = async () => {
    await queryClient.invalidateQueries({
      queryKey: orpc.marketing.snippets.key(),
    });
  };

  const remove = useMutation({
    mutationFn: (id: string) => client.marketing.snippets.remove({ id }),
    onSuccess: async () => {
      await invalidate();
      setSelected(new Set());
      toast.success(t("snippets.deleted"));
    },
    onError: (error) => toast.error(readableError(error)),
  });

  async function removeMany(ids: string[]): Promise<void> {
    try {
      for (const id of ids) await client.marketing.snippets.remove({ id });
      await invalidate();
      setSelected(new Set());
      toast.success(t("emails.deletedCount", { count: ids.length }));
    } catch (error) {
      toast.error(readableError(error));
    }
  }

  return (
    <div className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <Toaster position="top-center" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("snippets.heading")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("snippets.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "all" ? (
            <ManageFieldsButton manager={cols.managerProps} />
          ) : null}
          <Button variant="outline" onClick={() => setFolderDialog(true)}>
            <FolderIcon className="size-4" /> {t("snippets.newFolder")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button>
                  <PlusIcon className="size-4" /> {t("snippets.newSnippet")}
                </Button>
              }
            ></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() =>
                  setEditor({ snippet: null, folderId: null, type: "text" })
                }
              >
                <MessageSquareIcon className="size-4" /> {t("snippets.addText")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  setEditor({ snippet: null, folderId: null, type: "email" })
                }
              >
                <MailIcon className="size-4" /> {t("snippets.addEmail")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex items-center gap-4 border-b">
        {(
          [
            { value: "all", label: t("snippets.allSnippets") },
            { value: "folders", label: t("snippets.folders") },
          ] as const
        ).map((entry) => (
          <button
            key={entry.value}
            type="button"
            onClick={() => setTab(entry.value)}
            className={cn(
              "border-b-2 px-1 pb-2.5 text-sm font-medium transition-[color,border-color] duration-150 ease-out-expo outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
              tab === entry.value
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === "all" ? (
        <div className="flex flex-col rounded-xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
            {selected.size > 0 ? (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  {t("common.selectedCount", { count: selected.size })}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void removeMany([...selected])}
                >
                  <Trash2Icon className="size-4" /> {t("common.delete")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelected(new Set())}
                >
                  {t("common.clear")}
                </Button>
              </div>
            ) : (
              <span className="text-sm text-muted-foreground">
                {t("snippets.saved")}
              </span>
            )}
            <div className="relative w-64 max-w-full">
              <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-9 ps-8"
                placeholder={t("common.search")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                  setSelected(new Set());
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
                  <PencilIcon />
                </EmptyMedia>
                <EmptyTitle>{t("snippets.noSnippets")}</EmptyTitle>
                <EmptyDescription>
                  {t("snippets.noSnippetsDescription")}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  size="sm"
                  onClick={() =>
                    setEditor({ snippet: null, folderId: null, type: "text" })
                  }
                >
                  <PlusIcon className="size-4" /> {t("snippets.newSnippet")}
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      aria-label={t("snippets.selectAll")}
                      checked={
                        selected.size === items.length && items.length > 0
                      }
                      onCheckedChange={(checked) =>
                        setSelected(
                          checked
                            ? new Set(items.map((item) => item.id))
                            : new Set(),
                        )
                      }
                    />
                  </TableHead>
                  <TableHead className="min-w-40">{t("common.name")}</TableHead>
                  {cols.isVisible("body") && (<TableHead className="min-w-56">{t("common.body")}</TableHead>)}
                  {cols.isVisible("folder") && (<TableHead>{t("common.folder")}</TableHead>)}
                  {cols.isVisible("type") && (<TableHead>{t("common.type")}</TableHead>)}
                  {cols.isVisible("updated") && (<TableHead>{t("common.dateUpdated")}</TableHead>)}
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((snippet) => (
                  <TableRow key={snippet.id}>
                    <TableCell>
                      <Checkbox
                        aria-label={t("common.select")}
                        checked={selected.has(snippet.id)}
                        onCheckedChange={(checked) => {
                          const next = new Set(selected);
                          if (checked) next.add(snippet.id);
                          else next.delete(snippet.id);
                          setSelected(next);
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        className="rounded-sm text-sm font-medium transition-colors duration-150 ease-out-expo outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                        onClick={() =>
                          setEditor({
                            snippet,
                            folderId: snippet.folderId,
                            type: snippet.type,
                          })
                        }
                      >
                        {snippet.name}
                      </button>
                    </TableCell>
                    {cols.isVisible("body") && (<TableCell className="max-w-80">
                      <span className="block truncate text-sm text-muted-foreground">
                        {bodyPreview(snippet.body)}
                      </span>
                    </TableCell>)}
                    {cols.isVisible("folder") && (<TableCell className="text-sm text-muted-foreground">
                      {snippet.folderId
                        ? (folderNames.get(snippet.folderId) ?? "—")
                        : "—"}
                    </TableCell>)}
                    {cols.isVisible("type") && (<TableCell className="text-sm text-muted-foreground capitalize">
                      {t(snippet.type === "email" ? "common.email" : "common.text")}
                    </TableCell>)}
                    {cols.isVisible("updated") && (<TableCell className="text-sm text-muted-foreground">
                      {formatDate(snippet.updatedAt, locale)}
                    </TableCell>)}
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("common.optionsFor", {
                                name: snippet.name,
                              })}
                            />
                          }
                        >
                          <EllipsisIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() =>
                              setEditor({
                                snippet,
                                folderId: snippet.folderId,
                                type: snippet.type,
                              })
                            }
                          >
                            <PencilIcon className="size-4" /> {t("common.edit")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => remove.mutate(snippet.id)}
                          >
                            <Trash2Icon className="size-4" />{" "}
                            {t("common.delete")}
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
      ) : (
        <div className="flex flex-col gap-3">
          {foldersQuery.isPending ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }, (_, index) => (
                <Skeleton key={index} className="h-28" />
              ))}
            </div>
          ) : foldersQuery.isError ? (
            <div className="rounded-xl border border-border bg-card">
              <ListError
                error={foldersQuery.error}
                onRetry={() => void foldersQuery.refetch()}
              />
            </div>
          ) : folders.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FolderIcon />
                </EmptyMedia>
                <EmptyTitle>{t("snippets.noFolders")}</EmptyTitle>
                <EmptyDescription>
                  {t("snippets.noFoldersDescription")}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button size="sm" onClick={() => setFolderDialog(true)}>
                  <PlusIcon className="size-4" /> {t("snippets.newFolder")}
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {folders.map((folder) => (
                <div
                  key={folder.id}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-muted">
                      <FolderIcon className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {folder.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t("countdown.createdDate", {
                          date: formatDate(folder.createdAt, locale),
                        })}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() =>
                      setEditor({
                        snippet: null,
                        folderId: folder.id,
                        type: "text",
                      })
                    }
                  >
                    <PlusIcon className="size-4" /> {t("snippets.newHere")}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {editor ? (
        <SnippetDialog
          snippet={editor.snippet}
          initialFolderId={editor.folderId}
          initialType={editor.type}
          folders={folders}
          onClose={() => setEditor(null)}
        />
      ) : null}
      {folderDialog ? (
        <FolderDialog onClose={() => setFolderDialog(false)} />
      ) : null}
    </div>
  );
}
