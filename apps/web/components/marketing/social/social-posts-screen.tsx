"use client";

import {
  keepPreviousData,
  useQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Checkbox,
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
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import type { MarketingSocialPost } from "@systemcraft/shared";
import {
  CalendarDaysIcon,
  EllipsisIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  SendIcon,
  TrashIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { orpc } from "@/lib/orpc/client";
import { PostEditDialog } from "./post-edit-dialog";
import {
  ErrorNote,
  PlatformIcon,
  StatusBadge,
  usePlatformLabel,
  useFormatDateTime,
  useRefreshSocial,
  type PostStatus,
} from "./social-shared";
import { useConfirm } from "../marketing-shared";
import { socialHref } from "./social-nav";
import { usePostActions } from "./use-post-actions";

export const POSTS_PAGE_SIZE = 50;
const STATUSES: PostStatus[] = [
  "draft",
  "scheduled",
  "publishing",
  "published",
  "failed",
];

export function SocialPostsScreen() {
  const platformLabel = usePlatformLabel();
  const t = useTranslations("marketing");
  const ts = useTranslations("marketing.socialPlanner");
  const formatDate = useFormatDateTime();
  const refresh = useRefreshSocial();
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | PostStatus>("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<MarketingSocialPost | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const accountsQuery = useSuspenseQuery(
    orpc.marketing.socialPlanner.accounts.list.queryOptions({ input: {} }),
  );
  const postsQuery = useQuery({
    ...orpc.marketing.socialPlanner.posts.list.queryOptions({
      input: {
        page,
        pageSize: POSTS_PAGE_SIZE,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(status !== "all" ? { status } : {}),
        ...(accountFilter !== "all" ? { accountId: accountFilter } : {}),
      },
    }),
    placeholderData: keepPreviousData,
  });

  const accounts = accountsQuery.data;
  const actions = usePostActions(accounts, setError);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const total = postsQuery.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / POSTS_PAGE_SIZE));

  // Status and account filters are applied by the server, so page and total agree.
  const posts = useMemo(() => postsQuery.data?.items ?? [], [postsQuery.data]);
  const connectedCount = accounts.filter((a) => a.status === "connected").length;
  const allSelected = posts.length > 0 && posts.every((p) => selected.has(p.id));

  function toggle(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function bulk(kind: "publish" | "delete") {
    if (
      kind === "delete" &&
      !(await confirm({ count: selected.size }))
    ) {
      return;
    }
    setBulkBusy(true);
    setError(null);
    const chosen = posts.filter((post) => selected.has(post.id));
    let failed = 0;
    for (const post of chosen) {
      const ok =
        kind === "delete"
          ? await actions.removePost(post.id, true)
          : post.status === "draft" || post.status === "failed"
            ? await actions.publishPost(post, true)
            : true;
      if (!ok) failed += 1;
    }
    setSelected(new Set());
    setBulkBusy(false);
    await refresh();
    if (failed > 0) setError(ts("posts.bulkPartial", { failed }));
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? <ErrorNote message={error} /> : null}
      {connectedCount === 0 ? (
        <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {t("social.noAccount")}{" "}
          <Link
            href={socialHref("accounts")}
            className="font-medium text-foreground underline"
          >
            {ts("posts.goToAccounts")}
          </Link>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <SearchIcon
            className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-muted-foreground"
            aria-hidden
          />
          <Input
            className="ps-8"
            value={search}
            aria-label={t("common.search")}
            placeholder={ts("posts.searchPlaceholder")}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <Select
          value={status}
          items={[
            { value: "all", label: ts("posts.allStatuses") },
            ...STATUSES.map((v) => ({ value: v, label: ts(`status.${v}`) })),
          ]}
          onValueChange={(value) => {
            if (!value) return;
            setStatus(value as "all" | PostStatus);
            setPage(1);
            setSelected(new Set());
          }}
        >
          <SelectTrigger className="w-40" aria-label={t("common.status")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{ts("posts.allStatuses")}</SelectItem>
            {STATUSES.map((value) => (
              <SelectItem key={value} value={value}>
                {ts(`status.${value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={accountFilter}
          items={[
            { value: "all", label: ts("posts.allAccounts") },
            ...accounts.map((a) => ({ value: a.id, label: a.name })),
          ]}
          onValueChange={(value) => {
            if (!value) return;
            setAccountFilter(value);
            setPage(1);
            setSelected(new Set());
          }}
        >
          <SelectTrigger className="w-48" aria-label={t("common.account")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{ts("posts.allAccounts")}</SelectItem>
            {accounts.map((account) => (
              <SelectItem key={account.id} value={account.id}>
                {account.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={() => void refresh()}>
          <RefreshCwIcon className="size-4" /> {t("common.refresh")}
        </Button>
        <Button
          size="sm"
          render={<Link href={socialHref("compose")} />}
          nativeButton={false}
        >
          <PlusIcon className="size-4" /> {t("social.newPost")}
        </Button>
      </div>

      {selected.size > 0 ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2"
          role="region"
          aria-label={ts("posts.bulkActions")}
        >
          <span className="text-sm font-medium">
            {ts("posts.selected", { count: selected.size })}
          </span>
          <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => void bulk("publish")}>
            <SendIcon className="size-4" /> {t("common.publish")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-destructive"
            disabled={bulkBusy}
            onClick={() => void bulk("delete")}
          >
            <TrashIcon className="size-4" /> {t("common.delete")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            {ts("posts.clearSelection")}
          </Button>
        </div>
      ) : null}

      {postsQuery.isError ? (
        <div className="flex flex-col items-start gap-2">
          <ErrorNote message={t("common.somethingWrong")} />
          <Button size="sm" variant="outline" onClick={() => void postsQuery.refetch()}>
            {t("common.tryAgain")}
          </Button>
        </div>
      ) : postsQuery.isPending ? (
        <Card className="p-6 text-sm text-muted-foreground" aria-busy="true">
          {ts("loading")}
        </Card>
      ) : posts.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CalendarDaysIcon />
            </EmptyMedia>
            <EmptyTitle>{t("social.noPosts")}</EmptyTitle>
            <EmptyDescription>{t("social.noPostsDescription")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              size="sm"
              disabled={connectedCount === 0}
              render={<Link href={socialHref("compose")} />}
              nativeButton={false}
            >
              <PlusIcon className="size-4" /> {t("social.newPost")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="flex items-center gap-3 border-b bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
            <Checkbox
              checked={allSelected}
              aria-label={ts("posts.selectAll")}
              onCheckedChange={(on) =>
                setSelected(on ? new Set(posts.map((p) => p.id)) : new Set())
              }
            />
            <span>{t("common.totalCount", { count: total })}</span>
          </div>
          {posts.map((post) => {
            const account = accounts.find((item) => item.id === post.accountId);
            const awaitingApproval = post.approvalState === "pending";
            const canPublish = (post.status === "draft" || post.status === "failed") && !awaitingApproval && post.approvalState !== "rejected";
            return (
              <div
                key={post.id}
                className="flex items-start gap-3 border-b px-4 py-3 last:border-b-0"
              >
                <Checkbox
                  className="mt-2.5"
                  checked={selected.has(post.id)}
                  aria-label={ts("posts.selectPost")}
                  onCheckedChange={(on) => toggle(post.id, on === true)}
                />
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                  <PlatformIcon platform={account?.platform ?? ""} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm break-words whitespace-pre-wrap">{post.content}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {account
                      ? `${platformLabel(account.platform)} · ${account.name}`
                      : t("common.unknownAccount")}
                    {" · "}
                    {post.scheduledAt ? formatDate(post.scheduledAt) : t("common.noSchedule")}
                    {post.mediaUrls.length > 0
                      ? ` · ${t("social.mediaCount", { count: post.mediaUrls.length })}`
                      : ""}
                  </p>
                  {post.lastError ? (
                    <p className="mt-1 text-xs text-destructive">{post.lastError}</p>
                  ) : null}
                </div>
                <StatusBadge status={post.status} />
                {post.approvalState !== "none" ? (
                  <Badge variant="outline">{ts(`posts.approval.${post.approvalState}`)}</Badge>
                ) : null}
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("social.actionsForPost")}
                      />
                    }
                  >
                    <EllipsisIcon className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {awaitingApproval ? (
                      <>
                        <DropdownMenuItem disabled={actions.busy} onSelect={() => actions.decideApproval({ id: post.id, decision: "approve" })}>
                          {ts("posts.approve")}
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={actions.busy} onSelect={() => actions.decideApproval({ id: post.id, decision: "reject" })}>
                          {ts("posts.reject")}
                        </DropdownMenuItem>
                      </>
                    ) : null}
                    {post.status === "draft" && post.approvalState === "rejected" ? (
                      <DropdownMenuItem disabled={actions.busy} onSelect={() => actions.decideApproval({ id: post.id, decision: "request" })}>
                        {ts("posts.requestApproval")}
                      </DropdownMenuItem>
                    ) : null}
                    {canPublish ? (
                      <DropdownMenuItem
                        disabled={actions.busy}
                        onSelect={() => void actions.publishPost(post)}
                      >
                        <SendIcon className="size-4" /> {t("common.publish")}
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem
                      onSelect={() => {
                        setError(null);
                        setEditing(post);
                      }}
                    >
                      <PencilIcon className="size-4" /> {t("common.edit")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive"
                      onSelect={async () => {
                        if (await confirm({ name: post.content.slice(0, 60) })) {
                          await actions.removePost(post.id);
                        }
                      }}
                    >
                      <TrashIcon className="size-4" /> {t("common.delete")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          })}
        </Card>
      )}

      {pages > 1 ? (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t("common.previous")}
          </Button>
          <span className="text-muted-foreground">
            {page} / {pages}
          </span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            {t("common.next")}
          </Button>
        </div>
      ) : null}

      {confirmDialog}
      <PostEditDialog
        post={editing}
        error={error}
        pending={actions.busy}
        onClose={() => setEditing(null)}
        onSave={async (values) => {
          if (!editing) return;
          const ok = await actions.updatePost({
            id: editing.id,
            content: values.content,
            mediaUrls: values.mediaUrls,
            scheduledAt: values.scheduledAt,
          });
          if (ok) setEditing(null);
        }}
      />
    </div>
  );
}
