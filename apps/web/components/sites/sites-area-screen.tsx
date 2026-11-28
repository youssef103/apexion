"use client";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  CardAction,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Field,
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
} from "@systemcraft/design-system/components";
import {
  ArrowUpDownIcon,
  BarChart3Icon,
  CheckIcon,
  SparklesIcon,
  CopyIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  FolderPlusIcon,
  LinkIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  SITE_AREAS,
  type SiteKind,
  type SiteObjectSummary,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { sitesObjectRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { defaultDocument } from "./defaults";
import { QrCreateButton } from "./qr-wizard";
import { QrList } from "./qr-list";
import {
  AreaHeader,
  AreaIcon,
  AreaTabs,
  EmptyState,
  SectionCard,
  StatTile,
  useSiteAreaLabel,
  useSiteAreaSingular,
} from "./sites-ui";

const AREA = (kind: SiteKind) => SITE_AREAS.find((area) => area.kind === kind)!;

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function CreateDialog({
  kind,
  open,
  onOpenChange,
}: {
  kind: SiteKind;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("sites");
  const areaSingular = useSiteAreaSingular(kind);
  const [name, setName] = useState("");
  const [source, setSource] = useState("blank");
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const router = useRouter();
  const area = AREA(kind);

  const create = useMutation({
    mutationFn: async () => {
      const [err, created] = await safe(
        client.sites.create({
          name,
          folderId: null,
          document: defaultDocument(kind),
        }),
      );
      if (err) throw err;
      return created;
    },
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
      onOpenChange(false);
      setName("");
      router.push(sitesObjectRoute(area.slug, created.id));
    },
    onError: (err: Error) => setError(err.message || t("list.createFailed")),
  });

  const isWizard =
    kind === "webinars" || kind === "qrCodes" || kind === "stores";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("create.newItem", { name: areaSingular })}
          </DialogTitle>
          <DialogDescription>
            {isWizard
              ? t("create.wizardDescription")
              : t("create.blankDescription")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel>{t("common.name")}</FieldLabel>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("create.namePlaceholder", { name: areaSingular })}
              autoFocus
            />
          </Field>
          {kind === "websites" || kind === "stores" ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">{t("create.startFrom")}</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  {
                    value: "blank",
                    label: t("create.fromBlank"),
                    disabled: false,
                  },
                  {
                    value: "ai",
                    label: t("create.buildWithAi"),
                    disabled: true,
                  },
                  {
                    value: "templates",
                    label: t("create.fromTemplates"),
                    disabled: true,
                  },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    disabled={option.disabled}
                    onClick={() => setSource(option.value)}
                    className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                      source === option.value
                        ? "border-primary bg-muted"
                        : "hover:bg-muted"
                    } ${option.disabled ? "cursor-not-allowed opacity-50" : ""}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {t("create.templatesUnavailable")}
              </p>
            </div>
          ) : null}
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!name.trim() || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? t("common.creating") : t("common.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RowActions({
  item,
  folders,
  onDuplicate,
  onDelete,
  onMove,
}: {
  item: SiteObjectSummary;
  folders: { id: string; name: string }[];
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (folderId: string | null) => void;
}) {
  const t = useTranslations("sites");
  const [copied, setCopied] = useState(false);
  const publicPath = item.publishedVersion
    ? `/s/${item.id}/${item.kind}/${item.slug}`
    : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("list.rowActions")}
          />
        }
      >
        <EllipsisIcon className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          render={
            <Link href={sitesObjectRoute(AREA(item.kind).slug, item.id)} />
          }
        >
          {t("common.edit")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onDuplicate}>
          <CopyIcon className="size-4" /> {t("common.clone")}
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            {t("list.moveToFolder")}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem onSelect={() => onMove(null)}>
              {t("list.noFolder")}
            </DropdownMenuItem>
            {folders.map((folder) => (
              <DropdownMenuItem
                key={folder.id}
                onSelect={() => onMove(folder.id)}
              >
                {folder.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem
          render={
            <Link href={sitesObjectRoute(AREA(item.kind).slug, item.id)} />
          }
        >
          <BarChart3Icon className="size-4" /> {t("common.analytics")}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!publicPath}
          onSelect={() => {
            if (!publicPath) return;
            void navigator.clipboard.writeText(
              `${window.location.origin}${publicPath}`,
            );
            setCopied(true);
          }}
        >
          <LinkIcon className="size-4" />{" "}
          {copied ? t("common.linkCopied") : t("common.copyLink")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled>
          {t("list.uploadToTemplates")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onDelete} variant="destructive">
          <Trash2Icon className="size-4" /> {t("common.delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ListShell({
  kind,
  chromeHidden = false,
}: {
  kind: SiteKind;
  chromeHidden?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"recent" | "list">("list");
  const [sort, setSort] = useState<"name" | "dateUpdated" | "steps">(
    "dateUpdated",
  );
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const t = useTranslations("sites");
  const areaLabel = useSiteAreaLabel(kind);
  const areaSingular = useSiteAreaSingular(kind);
  const queryClient = useQueryClient();
  const area = AREA(kind);

  const { data: result, isPending } = useSuspenseQuery(
    orpc.sites.list.queryOptions({
      input: {
        kind,
        folderId,
        view,
        search,
        sort,
        direction,
        page,
        pageSize: 15,
      },
    }),
  );
  const { data: folders } = useSuspenseQuery(
    orpc.sites.listFolders.queryOptions(),
  );

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
  const fail = (err: Error) =>
    setActionError(err.message || t("list.actionFailed"));
  const duplicate = useMutation({
    mutationFn: (id: string) => client.sites.duplicate({ id }),
    onSuccess: invalidate,
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (id: string) => client.sites.remove({ id }),
    onSuccess: invalidate,
    onError: fail,
  });
  const move = useMutation({
    mutationFn: ({ id, folderId }: { id: string; folderId: string | null }) =>
      client.sites.move({ id, folderId }),
    onSuccess: invalidate,
    onError: fail,
  });
  const addFolder = useMutation({
    mutationFn: () => client.sites.createFolder({ name: folderName }),
    onSuccess: async () => {
      setFolderName("");
      setFolderOpen(false);
      await invalidate();
    },
    onError: fail,
  });

  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <div
      className={
        chromeHidden
          ? "flex w-full flex-col gap-5"
          : "mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8"
      }
    >
      {!chromeHidden ? (
        <AreaHeader
          title={areaLabel}
          description={
            kind === "funnels"
              ? t("list.funnelsDescription")
              : t("list.areaDescription", { name: areaLabel })
          }
          icon={<AreaIcon kind={kind} className="size-5" />}
          actions={
            <>
              <Button variant="outline" onClick={() => setFolderOpen(true)}>
                <FolderPlusIcon className="size-4" /> {t("folder.create")}
              </Button>
              <Button onClick={() => setCreateOpen(true)}>
                <PlusIcon className="size-4" />{" "}
                {t("create.newItem", { name: areaSingular })}
              </Button>
            </>
          }
        />
      ) : null}

      {actionError ? (
        <p
          className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
          role="alert"
        >
          {actionError}
        </p>
      ) : null}

      <Card className="py-0">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="flex gap-0.5 rounded-lg bg-muted/60 p-1">
            {(
              [
                ["recent", t("list.recent")],
                ["list", t("list.listView")],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setView(value);
                  setPage(1);
                }}
                aria-current={view === value ? "page" : undefined}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150",
                  view === value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <Select
            value={folderId ?? "all"}
            onValueChange={(value) => {
              setFolderId(value === "all" ? null : value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-44" aria-label={t("common.folder")}>
              <SelectValue placeholder={t("common.allFolders")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("common.allFolders")}</SelectItem>
              {folders.map((folder) => (
                <SelectItem key={folder.id} value={folder.id}>
                  {folder.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative ml-auto w-full sm:w-64">
            <SearchIcon className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder={t("list.searchPlaceholder", { name: areaLabel })}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        {isPending ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : result.items.length === 0 ? (
          <EmptyState
            title={t("list.emptyTitle")}
            description={t("list.emptyDescription", { name: areaSingular })}
            action={
              <Button className="mt-2" onClick={() => setCreateOpen(true)}>
                <PlusIcon className="size-4" /> {t("common.create")}
              </Button>
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1"
                    onClick={() => {
                      setSort("name");
                      setDirection(direction === "asc" ? "desc" : "asc");
                    }}
                  >
                    {t("common.name")} <ArrowUpDownIcon className="size-3" />
                  </button>
                </TableHead>
                <TableHead>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1"
                    onClick={() => {
                      setSort("dateUpdated");
                      setDirection(direction === "asc" ? "desc" : "asc");
                    }}
                  >
                    {t("common.lastUpdated")}{" "}
                    <ArrowUpDownIcon className="size-3" />
                  </button>
                </TableHead>
                <TableHead>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1"
                    onClick={() => {
                      setSort("steps");
                      setDirection(direction === "asc" ? "desc" : "asc");
                    }}
                  >
                    {kind === "funnels"
                      ? t("list.funnelSteps")
                      : t("list.pagesItems")}{" "}
                    <ArrowUpDownIcon className="size-3" />
                  </button>
                </TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <Link
                      href={sitesObjectRoute(area.slug, item.id)}
                      className="font-medium hover:underline"
                    >
                      {item.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(item.updatedAt)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {item.stepCount}
                  </TableCell>
                  <TableCell>
                    <RowActions
                      item={item}
                      folders={folders}
                      onDuplicate={() => duplicate.mutate(item.id)}
                      onDelete={() => remove.mutate(item.id)}
                      onMove={(folderId) =>
                        move.mutate({ id: item.id, folderId })
                      }
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t p-3 text-xs text-muted-foreground">
          <span>{t("list.rowsPerPage", { count: result.pageSize })}</span>
          <span>
            {t("list.pageRange", {
              from: (result.page - 1) * result.pageSize + 1,
              to: Math.min(result.page * result.pageSize, result.total),
              total: result.total,
            })}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((value) => value - 1)}
          >
            {t("common.previous")}
          </Button>
          <span>
            {page} / {totalPages}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= totalPages}
            onClick={() => setPage((value) => value + 1)}
          >
            {t("common.next")}
          </Button>
        </div>
      </Card>

      <CreateDialog
        kind={kind}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />

      <Dialog open={folderOpen} onOpenChange={setFolderOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("folder.create")}</DialogTitle>
            <DialogDescription>{t("folder.description")}</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel>{t("folder.name")}</FieldLabel>
            <Input
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              autoFocus
            />
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setFolderOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={!folderName.trim()}
              onClick={() => addFolder.mutate()}
            >
              {t("folder.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AreaExtras kind={kind} />
    </div>
  );
}

/** Tier B/C area furniture that isn't part of the generic list. */
function AreaExtras({ kind }: { kind: SiteKind }) {
  const t = useTranslations("sites");
  if (kind === "stores") {
    return (
      <SectionCard
        title={t("extras.storeSetupTitle")}
        description={t("extras.storeSetupDescription")}
      >
        <ol className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {[
            t("extras.storeStep1"),
            t("extras.storeStep2"),
            t("extras.storeStep3"),
            t("extras.storeStep4"),
            t("extras.storeStep5"),
            t("extras.storeStep6"),
          ].map((step, index) => (
            <li
              key={step}
              className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2.5 ring-1 ring-foreground/5"
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-background text-[11px] font-medium tabular-nums">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </SectionCard>
    );
  }

  if (kind === "qrCodes") {
    return (
      <SectionCard
        title={t("extras.qrInsightsTitle")}
        description={t("extras.qrInsightsDescription")}
      >
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">URL</Badge>
          <Badge variant="secondary">{t("qr.typeCall")}</Badge>
          <Badge variant="secondary">{t("qr.emailAddress")}</Badge>
          <Badge variant="secondary">vCard</Badge>
          <Badge variant="secondary">{t("extras.fifteenMore")}</Badge>
        </div>
      </SectionCard>
    );
  }

  if (kind === "chatWidget") {
    return <ChatWidgetExtras />;
  }

  if (kind === "analytics") {
    return <AnalyticsExtras />;
  }

  if (kind === "wordpress") {
    return (
      <SectionCard
        title={t("extras.wordpressTitle")}
        description={t("extras.wordpressDescription")}
      >
        <EmptyState title={t("extras.wordpressEmpty")} />
      </SectionCard>
    );
  }

  if (kind === "clientPortal") {
    return <ClientPortalExtras />;
  }

  if (kind === "quizzes") {
    return (
      <SectionCard
        title={t("extras.quizTitle")}
        description={t("extras.quizDescription")}
      >
        <p className="text-sm text-muted-foreground">{t("extras.quizHint")}</p>
      </SectionCard>
    );
  }

  return null;
}

function ChatWidgetExtras() {
  const t = useTranslations("sites");
  const { data: widgets } = useQuery(orpc.widgets.list.queryOptions());
  const types = [
    { label: t("extras.chatAllInOne"), enabled: true },
    { label: t("extras.chatSmsEmail"), enabled: true },
    { label: t("extras.chatLive"), enabled: true },
    { label: t("extras.chatVoiceAi"), enabled: true },
    { label: "Facebook", enabled: false },
    { label: "Instagram", enabled: false },
    { label: "WhatsApp", enabled: false },
  ];
  return (
    <SectionCard
      title={t("extras.chatWidgetsTitle")}
      description={t("extras.chatWidgetsDescription")}
    >
      {widgets && widgets.length > 0 ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {widgets.map((widget) => (
            <li
              key={widget.id}
              className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2.5 text-sm ring-1 ring-foreground/5"
            >
              <span className="min-w-0 truncate font-medium">
                {widget.name}
              </span>
              <Badge variant="outline">{t("extras.configured")}</Badge>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t("extras.noWidgets")} />
      )}
      <h3 className="mt-6 text-sm font-medium">{t("extras.chatTypes")}</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {types.map((type) => (
          <div
            key={type.label}
            className={cn(
              "rounded-lg px-3 py-2.5 text-sm ring-1 ring-foreground/5",
              type.enabled ? "bg-muted/40" : "bg-muted/20 opacity-60",
            )}
          >
            {type.label}
            {!type.enabled ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {t("extras.connectUnderIntegrations")}
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </SectionCard>
  );
}

function ChatTypeLibrary() {
  return <ChatWidgetExtras />;
}

function AnalyticsExtras() {
  const t = useTranslations("sites");
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const enabled = SITE_AREAS.filter((area) => features[area.flag]);
  const [entity, setEntity] = useState<SiteKind>(
    (
      enabled.find((area) => area.kind === "funnels") ??
      enabled[0] ??
      SITE_AREAS[0]!
    ).kind,
  );
  const [days, setDays] = useState<"7" | "14" | "30" | "90">("14");
  const { data, isPending, error } = useQuery(
    orpc.sites.analytics.queryOptions({
      input: { entity, itemId: null, days },
    }),
  );
  const max = Math.max(1, ...(data?.series.map((point) => point.views) ?? [1]));

  return (
    <SectionCard
      title={t("common.analytics")}
      description={t("analytics.description")}
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select
          value={entity}
          onValueChange={(value) => setEntity(value as SiteKind)}
        >
          <SelectTrigger
            className="h-9 w-40 text-sm"
            aria-label={t("analytics.entity")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SITE_AREAS.map((area) => (
              <SelectItem key={area.kind} value={area.kind}>
                {area.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={days}
          onValueChange={(value) => setDays(value as typeof days)}
        >
          <SelectTrigger
            className="h-9 w-40 text-sm"
            aria-label={t("analytics.dateRange")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">{t("analytics.last7Days")}</SelectItem>
            <SelectItem value="14">{t("analytics.last14Days")}</SelectItem>
            <SelectItem value="30">{t("analytics.last30Days")}</SelectItem>
            <SelectItem value="90">{t("analytics.last90Days")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {error ? (
        <p className="mt-4 text-sm text-destructive" role="alert">
          {error.message}
        </p>
      ) : isPending || !data ? (
        <div className="mt-4">
          <Skeleton className="h-32 w-full" />
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [t("analytics.pageViews"), data.pageViews],
              [t("analytics.optIns"), data.optIns],
              [t("analytics.sales"), data.sales],
              [
                t("analytics.optInConversion"),
                `${Math.round(data.optInRate * 100)}%`,
              ],
            ].map(([label, value]) => (
              <StatTile
                key={String(label)}
                label={String(label)}
                value={value}
              />
            ))}
          </div>
          <div className="mt-5 flex h-40 items-end gap-1">
            {data.series.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("analytics.noPageViews")}
              </p>
            ) : (
              data.series.map((point) => (
                <div
                  key={point.day}
                  className="flex flex-1 flex-col items-center gap-1"
                  title={t("analytics.viewsOnDay", {
                    day: point.day,
                    count: point.views,
                  })}
                >
                  <div
                    className="w-full rounded-t bg-primary/70"
                    style={{
                      height: `${Math.max(4, (point.views / max) * 100)}%`,
                    }}
                  />
                  <span className="text-[10px] text-muted-foreground">
                    {point.day.slice(5)}
                  </span>
                </div>
              ))
            )}
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                { title: t("analytics.browsers"), rows: data.browsers },
                { title: t("analytics.devices"), rows: data.devices },
                { title: t("analytics.countries"), rows: data.countries },
                {
                  title: t("analytics.topPages"),
                  rows: data.topPaths.map((item) => ({
                    label: item.path,
                    count: item.views,
                  })),
                },
              ] as { title: string; rows: { label: string; count: number }[] }[]
            ).map((panel) => (
              <div key={panel.title} className="rounded-md border p-3">
                <p className="text-sm font-medium">{panel.title}</p>
                {panel.rows.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("analytics.noData")}
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {panel.rows.slice(0, 5).map((row) => (
                      <li
                        key={row.label}
                        className="flex justify-between gap-2 text-xs text-muted-foreground"
                      >
                        <span className="truncate">{row.label}</span>
                        <span className="tabular-nums">{row.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </SectionCard>
  );
}

function ClientPortalExtras() {
  const t = useTranslations("sites");
  const { data: items } = useSuspenseQuery(
    orpc.sites.list.queryOptions({
      input: {
        kind: "clientPortal",
        folderId: null,
        view: "list",
        search: "",
        sort: "dateUpdated",
        direction: "desc",
        page: 1,
        pageSize: 15,
      },
    }),
  );
  const [tab, setTab] = useState("dashboard");
  const item = items.items[0];

  return (
    <SectionCard
      title={t("portal.title")}
      description={t("extras.portalDescription")}
    >
      <AreaTabs
        tabs={[
          { value: "dashboard", label: t("extras.portalDashboard") },
          { value: "settings", label: t("common.settings") },
          { value: "app", label: t("extras.brandedMobileApp") },
        ]}
        value={tab}
        onValueChange={setTab}
        label={t("extras.portalViews")}
      />
      <div className="mt-4 text-sm text-muted-foreground">
        {tab === "dashboard" ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <StatTile
              label={t("portal.url")}
              value={item ? `/portal/${item.slug}` : t("extras.notSetUpYet")}
            />
            <StatTile label={t("portal.invited")} value={0} />
            <StatTile label={t("portal.users")} value={0} />
          </div>
        ) : tab === "settings" ? (
          <p>{t("extras.portalSettingsNote")}</p>
        ) : (
          <p>{t("extras.portalAppNote")}</p>
        )}
      </div>
      {item ? (
        <Link
          href={sitesObjectRoute("client-portal", item.id)}
          className="mt-4 inline-flex items-center gap-1 text-sm font-medium hover:underline"
        >
          {t("extras.editPortalSettings")}{" "}
          <ExternalLinkIcon className="size-3" />
        </Link>
      ) : (
        <p className="mt-4 text-xs">{t("extras.createPortalHint")}</p>
      )}
    </SectionCard>
  );
}

export function SitesAreaScreen({ area }: { area: SiteKind }) {
  const capture = area === "forms" || area === "surveys" || area === "quizzes";
  if (capture) return <CaptureAreaScreen kind={area} />;
  if (area === "chatWidget") return <ChatWidgetAreaScreen />;
  if (area === "qrCodes") return <QrAreaScreen />;
  if (area === "clientPortal") return <PortalAreaScreen />;
  return <ListShell kind={area} />;
}

/**
 * GHL capture-family layout: the area label followed by four sub-tabs and the
 * create/control cluster on the right.
 */
function CaptureAreaScreen({ kind }: { kind: SiteKind }) {
  const t = useTranslations("sites");
  const areaLabel = useSiteAreaLabel(kind);
  const areaSingular = useSiteAreaSingular(kind);
  const [tab, setTab] = useState("all");
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8">
      <AreaHeader
        title={areaLabel}
        description={t("list.captureDescription", { name: areaLabel })}
        icon={<AreaIcon kind={kind} className="size-5" />}
        actions={
          <>
            <Button
              variant="outline"
              disabled
              title={t("extras.formFeaturesPlanned")}
            >
              <SparklesIcon className="size-4" />{" "}
              {t("extras.areaFeatures", { name: areaSingular })}
            </Button>
            <CreateTrigger kind={kind} />
          </>
        }
        tabs={
          <AreaTabs
            tabs={[
              { value: "all", label: t("list.allItems", { name: areaLabel }) },
              { value: "analytics", label: t("common.analytics") },
              { value: "submissions", label: t("submissions.title") },
              { value: "settings", label: t("common.settings") },
            ]}
            value={tab}
            onValueChange={setTab}
            label={t("list.areaViews", { name: areaLabel })}
          />
        }
      />
      {tab === "all" ? <ListShell kind={kind} chromeHidden /> : null}
      {tab === "analytics" ? <AnalyticsExtras /> : null}
      {tab === "submissions" ? <AreaSubmissions kind={kind} /> : null}
      {tab === "settings" ? <KindAreaSettings kind={kind} /> : null}
    </div>
  );
}

/** Small client wrapper that opens the existing create dialog. */
function CreateTrigger({ kind }: { kind: SiteKind }) {
  const t = useTranslations("sites");
  const areaSingular = useSiteAreaSingular(kind);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon className="size-4" />{" "}
        {t("create.newItem", { name: areaSingular })}
      </Button>
      <CreateDialog kind={kind} open={open} onOpenChange={setOpen} />
    </>
  );
}

function AreaSubmissions({ kind }: { kind: SiteKind }) {
  const t = useTranslations("sites");
  const { data, isPending, error } = useQuery(
    orpc.sites.listSubmissions.queryOptions({
      input: { kind, page: 1, pageSize: 50, search: "" },
    }),
  );
  return (
    <SectionCard
      title={t("submissions.title")}
      description={t("submissions.description")}
    >
      {error ? (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {error.message}
        </p>
      ) : null}
      {isPending ? (
        <Skeleton className="mt-4 h-24 w-full" />
      ) : data && data.items.length > 0 ? (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHead>{t("submissions.submitted")}</TableHead>
              <TableHead>{t("submissions.answers")}</TableHead>
              <TableHead>{t("submissions.result")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  {new Date(item.createdAt).toLocaleString()}
                </TableCell>
                <TableCell className="max-w-lg truncate text-muted-foreground">
                  {JSON.stringify(item.data)}
                </TableCell>
                <TableCell>{item.resultLabel ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState title={t("submissions.empty")} />
      )}
    </SectionCard>
  );
}

function KindAreaSettings({ kind }: { kind: SiteKind }) {
  const t = useTranslations("sites");
  const areaLabel = useSiteAreaLabel(kind);
  return (
    <SectionCard
      title={t("settings.areaTitle", { name: areaLabel })}
      description={t("settings.areaDescription")}
    >
      <p className="text-sm text-muted-foreground">{t("settings.areaHint")}</p>
    </SectionCard>
  );
}

function ChatWidgetAreaScreen() {
  const t = useTranslations("sites");
  const [tab, setTab] = useState("library");
  const { data: widgets } = useSuspenseQuery(orpc.widgets.list.queryOptions());
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8">
      <AreaHeader
        title={t("chat.title")}
        description={t("chat.description")}
        icon={<AreaIcon kind="chatWidget" className="size-5" />}
        actions={
          <Button render={<a href="/dashboard/agent" />} nativeButton={false}>
            <PlusIcon className="size-4" /> {t("common.create")}
          </Button>
        }
        tabs={
          <AreaTabs
            tabs={[
              { value: "widgets", label: t("chat.title") },
              { value: "library", label: t("chat.library") },
              { value: "insights", label: t("chat.insights") },
            ]}
            value={tab}
            onValueChange={setTab}
            label={t("chat.views")}
          />
        }
      />
      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("common.name")}</TableHead>
              <TableHead>{t("common.updated")}</TableHead>
              <TableHead>{t("chat.type")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {widgets.map((widget) => (
              <TableRow key={widget.id}>
                <TableCell className="font-medium">{widget.name}</TableCell>
                <TableCell
                  className="text-muted-foreground"
                  title={t("chat.updateTimeNote")}
                >
                  —
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">{t("extras.chatAllInOne")}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {widgets.length === 0 ? (
          <EmptyState
            title={t("chat.emptyTitle")}
            description={t("chat.emptyDescription")}
            action={
              <Button
                render={<a href="/dashboard/agent" />}
                nativeButton={false}
              >
                {t("common.create")}
              </Button>
            }
          />
        ) : null}
      </Card>
      {tab === "library" ? <ChatTypeLibrary /> : null}
      {tab === "insights" ? <AnalyticsExtras /> : null}
    </div>
  );
}

function QrAreaScreen() {
  const t = useTranslations("sites");
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 lg:px-6 lg:py-8">
      <SectionCard
        title={t("extras.qrHeroTitle")}
        description={t("extras.qrHeroDescription")}
        action={
          <CardAction>
            <QrCreateButton />
          </CardAction>
        }
      >
        <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          {[
            t("extras.qrBenefit1"),
            t("extras.qrBenefit2"),
            t("extras.qrBenefit3"),
            t("extras.qrBenefit4"),
          ].map((text) => (
            <li
              key={text}
              className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 ring-1 ring-foreground/5"
            >
              <CheckIcon className="size-4 shrink-0 text-brand" /> {text}
            </li>
          ))}
        </ul>
      </SectionCard>
      <QrList />
      <AreaExtras kind="qrCodes" />
    </div>
  );
}

function PortalAreaScreen() {
  const t = useTranslations("sites");
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8">
      <AreaHeader
        title={t("portal.title")}
        description={t("portal.description")}
        icon={<AreaIcon kind="clientPortal" className="size-5" />}
      />
      <div className="flex flex-col gap-4">
        <ListShell kind="clientPortal" chromeHidden />
        <ClientPortalExtras />
      </div>
    </div>
  );
}
