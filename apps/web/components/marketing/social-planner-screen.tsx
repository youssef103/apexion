"use client";

import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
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
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@systemcraft/design-system/components";
import type { MarketingSocialPost } from "@systemcraft/shared";
import {
  AtSignIcon,
  BirdIcon,
  CalendarDaysIcon,
  CameraIcon,
  CircleAlertIcon,
  EllipsisIcon,
  MapPinIcon,
  Music2Icon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SendIcon,
  TrashIcon,
  UsersRoundIcon,
  VideoIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";

const MAJOR_NETWORKS = [
  { platform: "facebook", label: "Facebook", icon: CameraIcon },
  { platform: "instagram", label: "Instagram", icon: AtSignIcon },
  { platform: "linkedin", label: "LinkedIn", icon: UsersRoundIcon },
  { platform: "tiktok", label: "TikTok", icon: Music2Icon },
  { platform: "youtube", label: "YouTube", icon: VideoIcon },
] as const;

const OTHER_NETWORKS = [
  { platform: "pinterest", label: "Pinterest", icon: CameraIcon },
  { platform: "threads", label: "Threads", icon: AtSignIcon },
  { platform: "bluesky", label: "Bluesky", icon: BirdIcon },
  { platform: "gbp", label: "GBP", icon: MapPinIcon },
  { platform: "community", label: "Community", icon: UsersRoundIcon },
] as const;

type SocialPlatform =
  | (typeof MAJOR_NETWORKS)[number]["platform"]
  | (typeof OTHER_NETWORKS)[number]["platform"];

const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  youtube: "YouTube",
  pinterest: "Pinterest",
  threads: "Threads",
  bluesky: "Bluesky",
  gbp: "GBP",
  community: "Community",
};

function useReadableError() {
  const t = useTranslations("marketing");
  return (error: unknown): string =>
    error instanceof Error && error.message
      ? error.message
      : t("common.somethingWrong");
}

function useFormatDate() {
  const t = useTranslations("marketing");
  return (value: string | null): string => {
    if (!value) return t("common.noDateSet");
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? t("common.noDateSet")
      : date.toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        });
  };
}

function toLocalInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseMediaUrls(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function statusVariant(
  status: MarketingSocialPost["status"],
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "published":
      return "default";
    case "scheduled":
      return "secondary";
    case "failed":
      return "destructive";
    case "draft":
      return "outline";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function ErrorNote({ message }: { message: string }) {
  return (
    <p
      className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
      role="alert"
    >
      <CircleAlertIcon className="size-4 shrink-0" /> {message}
    </p>
  );
}

export function SocialPlannerScreen() {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const formatDate = useFormatDate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [connectPlatform, setConnectPlatform] = useState<SocialPlatform | null>(
    null,
  );
  const [connectFields, setConnectFields] = useState({
    externalId: "",
    name: "",
    accessToken: "",
  });
  const [composerOpen, setComposerOpen] = useState(false);
  const [showNetworkOptions, setShowNetworkOptions] = useState(false);
  const [draft, setDraft] = useState({
    accountId: "",
    content: "",
    mediaUrls: "",
    status: "draft" as "draft" | "scheduled",
    scheduledAt: "",
  });
  const [editingPost, setEditingPost] = useState<MarketingSocialPost | null>(
    null,
  );
  const [editFields, setEditFields] = useState({
    content: "",
    mediaUrls: "",
    scheduledAt: "",
  });

  const accountsQuery = useSuspenseQuery(
    orpc.marketing.socialPlanner.accounts.list.queryOptions({ input: {} }),
  );
  const postsQuery = useSuspenseQuery(
    orpc.marketing.socialPlanner.posts.list.queryOptions({
      input: { page: 1, pageSize: 20 },
    }),
  );

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: orpc.marketing.socialPlanner.key(),
    });
  };

  const connect = useMutation({
    mutationFn: async (
      input: Parameters<
        typeof client.marketing.socialPlanner.accounts.connect
      >[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.socialPlanner.accounts.connect(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const disconnect = useMutation({
    mutationFn: async (
      input: Parameters<
        typeof client.marketing.socialPlanner.accounts.disconnect
      >[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.socialPlanner.accounts.disconnect(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const createPost = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.socialPlanner.posts.create>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.socialPlanner.posts.create(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const updatePost = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.socialPlanner.posts.update>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.socialPlanner.posts.update(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const removePost = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.socialPlanner.posts.remove>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.socialPlanner.posts.remove(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const publish = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.socialPlanner.posts.publish>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.socialPlanner.posts.publish(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const accounts = accountsQuery.data;
  const posts = postsQuery.data.items;
  const connectedAccounts = accounts.filter(
    (account) => account.status === "connected",
  );

  function openConnect(platform: SocialPlatform) {
    setError(null);
    setConnectPlatform(platform);
    setConnectFields({
      externalId: "",
      name: PLATFORM_LABELS[platform],
      accessToken: "",
    });
  }

  async function submitConnect() {
    if (!connectPlatform) return;
    setError(null);
    try {
      await connect.mutateAsync({
        platform: connectPlatform,
        externalId: connectFields.externalId.trim(),
        name: connectFields.name.trim(),
        accessToken: connectFields.accessToken,
      });
      await refresh();
      setConnectPlatform(null);
      toast.success(
        t("social.connectedToast", { name: PLATFORM_LABELS[connectPlatform] }),
      );
    } catch (err) {
      setError(readableError(err));
    }
  }

  function openComposer() {
    setError(null);
    setDraft({
      accountId: connectedAccounts[0]?.id ?? "",
      content: "",
      mediaUrls: "",
      status: "draft",
      scheduledAt: "",
    });
    setComposerOpen(true);
  }

  async function submitPost() {
    setError(null);
    try {
      await createPost.mutateAsync({
        accountId: draft.accountId,
        content: draft.content.trim(),
        mediaUrls: parseMediaUrls(draft.mediaUrls),
        status: draft.status,
        scheduledAt:
          draft.status === "scheduled" && draft.scheduledAt
            ? new Date(draft.scheduledAt).toISOString()
            : null,
      });
      await refresh();
      setComposerOpen(false);
      toast.success(
        draft.status === "scheduled"
          ? t("social.postScheduled")
          : t("social.draftSaved"),
      );
    } catch (err) {
      setError(readableError(err));
    }
  }

  async function submitEdit() {
    if (!editingPost) return;
    setError(null);
    try {
      await updatePost.mutateAsync({
        id: editingPost.id,
        content: editFields.content.trim(),
        mediaUrls: parseMediaUrls(editFields.mediaUrls),
        scheduledAt: editFields.scheduledAt
          ? new Date(editFields.scheduledAt).toISOString()
          : null,
      });
      await refresh();
      setEditingPost(null);
      toast.success(t("social.postUpdated"));
    } catch (err) {
      setError(readableError(err));
    }
  }

  async function publishPost(post: MarketingSocialPost) {
    setError(null);
    if (!connectedAccounts.some((account) => account.id === post.accountId)) {
      setError(t("social.accountGone"));
      return;
    }
    try {
      const result = await publish.mutateAsync({ id: post.id });
      await refresh();
      if (result.lastError) {
        setError(result.lastError);
        toast.error(t("social.postNotPublished"));
      } else {
        toast.success(
          result.status === "scheduled"
            ? t("social.postPublishedOnPlatform")
            : t("social.postPublished"),
        );
      }
    } catch (err) {
      setError(readableError(err));
    }
  }

  const connectCard = ({
    platform,
    label,
    icon: Icon,
  }: {
    platform: SocialPlatform;
    label: string;
    icon: typeof CameraIcon;
  }) => {
    const account = accounts.find(
      (item) => item.platform === platform && item.status === "connected",
    );
    return (
      <div
        key={platform}
        className="flex flex-col items-center gap-3 rounded-xl border bg-card p-5 text-center"
      >
        <span className="flex size-11 items-center justify-center rounded-xl bg-muted">
          <Icon className="size-5" />
        </span>
        <p className="text-sm font-medium">{label}</p>
        {account ? (
          <>
            <p className="max-w-full truncate text-xs text-muted-foreground">
              {account.name}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                setError(null);
                try {
                  await disconnect.mutateAsync({ id: account.id });
                  await refresh();
                  toast.success(t("social.disconnectToast", { name: label }));
                } catch (err) {
                  setError(readableError(err));
                }
              }}
            >
              {t("common.disconnect")}
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => openConnect(platform)}
          >
            <PlusIcon className="size-4" /> {t("common.connect")}
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      {error ? <ErrorNote message={error} /> : null}

      {accounts.length === 0 ? (
        <div className="flex flex-col gap-10">
          <div className="flex flex-col items-center gap-3 pt-6 text-center">
            <h1 className="font-display text-2xl tracking-[-0.03em]">
              {t("social.heroTitle")}
            </h1>
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
              {t("social.heroSubtitle")}
            </p>
          </div>

          <div className="flex flex-col items-center gap-1 text-center">
            <h2 className="text-lg font-semibold">
              {t("social.connectAccountsTitle")}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t("social.connectAccountsDescription")}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              {t("social.majorNetworks")}
            </p>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {MAJOR_NETWORKS.map((network) => connectCard(network))}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              {t("social.alsoAvailable")}
            </p>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {OTHER_NETWORKS.map((network) => connectCard(network))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="font-display text-2xl tracking-[-0.03em]">
                {t("social.heading")}
              </h1>
              <p className="text-sm text-muted-foreground">
                {t("social.subtitle")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refresh()}
              >
                <RefreshCwIcon className="size-4" /> {t("common.refresh")}
              </Button>
              <Button
                size="sm"
                disabled={connectedAccounts.length === 0}
                onClick={openComposer}
              >
                <PlusIcon className="size-4" /> {t("social.newPost")}
              </Button>
            </div>
          </div>

          {connectedAccounts.length === 0 ? (
            <ErrorNote message={t("social.noAccount")} />
          ) : null}

          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">
              {t("social.connectedAccounts")}
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {accounts.map((account) => (
                <Card
                  key={account.id}
                  className="flex flex-row items-center gap-3 p-3"
                >
                  <span className="flex size-9 items-center justify-center rounded-lg bg-muted">
                    <CameraIcon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {account.name}
                    </p>
                    <p className="text-xs text-muted-foreground capitalize">
                      {account.platform} · {account.status}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("common.disconnect")}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={async () => {
                      setError(null);
                      try {
                        await disconnect.mutateAsync({ id: account.id });
                        await refresh();
                        toast.success(t("social.accountDisconnected"));
                      } catch (err) {
                        setError(readableError(err));
                      }
                    }}
                  >
                    <TrashIcon className="size-4" />
                  </Button>
                </Card>
              ))}
            </div>
          </div>

          {composerOpen ? (
            <Card className="flex flex-col gap-4 p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">
                  {t("social.newPost")}
                </h2>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setComposerOpen(false)}
                >
                  {t("common.close")}
                </Button>
              </div>
              <Field>
                <FieldLabel>{t("common.account")}</FieldLabel>
                <Select
                  value={draft.accountId}
                  onValueChange={(value) =>
                    setDraft({ ...draft, accountId: value ?? "" })
                  }
                >
                  <SelectTrigger
                    className="w-full"
                    aria-label={t("common.account")}
                  >
                    <SelectValue placeholder={t("social.selectAccount")} />
                  </SelectTrigger>
                  <SelectContent>
                    {connectedAccounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        {account.name} · {account.platform}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>{t("common.content")}</FieldLabel>
                <Textarea
                  rows={5}
                  value={draft.content}
                  onChange={(event) =>
                    setDraft({ ...draft, content: event.target.value })
                  }
                  placeholder={t("social.sharePrompt")}
                />
              </Field>
              <Field>
                <FieldLabel>{t("social.mediaUrls")}</FieldLabel>
                <Textarea
                  rows={3}
                  value={draft.mediaUrls}
                  onChange={(event) =>
                    setDraft({ ...draft, mediaUrls: event.target.value })
                  }
                  placeholder={t("social.oneUrlPerLine")}
                />
              </Field>
              <Field>
                <FieldLabel>{t("common.when")}</FieldLabel>
                <Select
                  value={draft.status}
                  items={[
                    { value: "draft", label: t("common.saveAsDraft") },
                    { value: "scheduled", label: t("common.schedule") },
                  ]}
                  onValueChange={(value) =>
                    value &&
                    setDraft({
                      ...draft,
                      status: value as "draft" | "scheduled",
                    })
                  }
                >
                  <SelectTrigger className="w-48" aria-label={t("common.when")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">
                      {t("common.saveAsDraft")}
                    </SelectItem>
                    <SelectItem value="scheduled">
                      {t("common.schedule")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {draft.status === "scheduled" ? (
                <Field>
                  <FieldLabel>{t("emails.scheduleTime")}</FieldLabel>
                  <Input
                    type="datetime-local"
                    value={draft.scheduledAt}
                    onChange={(event) =>
                      setDraft({ ...draft, scheduledAt: event.target.value })
                    }
                  />
                </Field>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setComposerOpen(false)}
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  disabled={
                    !draft.accountId ||
                    !draft.content.trim() ||
                    (draft.status === "scheduled" && !draft.scheduledAt) ||
                    createPost.isPending
                  }
                  onClick={() => void submitPost()}
                >
                  {draft.status === "scheduled"
                    ? t("social.schedulePost")
                    : t("social.saveDraft")}
                </Button>
              </div>
            </Card>
          ) : null}

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{t("social.posts")}</h2>
              <span className="text-sm text-muted-foreground">
                {t("common.totalCount", { count: postsQuery.data.total })}
              </span>
            </div>
            {posts.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <CalendarDaysIcon />
                  </EmptyMedia>
                  <EmptyTitle>{t("social.noPosts")}</EmptyTitle>
                  <EmptyDescription>
                    {t("social.noPostsDescription")}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    size="sm"
                    disabled={connectedAccounts.length === 0}
                    onClick={openComposer}
                  >
                    <PlusIcon className="size-4" /> {t("social.newPost")}
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <Card className="overflow-hidden p-0">
                {posts.map((post) => {
                  const account = accounts.find(
                    (item) => item.id === post.accountId,
                  );
                  return (
                    <div
                      key={post.id}
                      className="flex items-start gap-3 border-b px-4 py-3 last:border-b-0"
                    >
                      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                        <CameraIcon className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm break-words whitespace-pre-wrap">
                          {post.content}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {account
                            ? (PLATFORM_LABELS[
                                account.platform as SocialPlatform
                              ] ?? account.platform)
                            : t("common.unknownAccount")}
                          {" · "}
                          {post.scheduledAt
                            ? formatDate(post.scheduledAt)
                            : t("common.noSchedule")}
                          {post.mediaUrls.length > 0
                            ? ` · ${t("social.mediaCount", { count: post.mediaUrls.length })}`
                            : ""}
                        </p>
                        {post.lastError ? (
                          <p className="mt-1 text-xs text-destructive">
                            {post.lastError}
                          </p>
                        ) : null}
                      </div>
                      <Badge
                        variant={statusVariant(post.status)}
                        className="capitalize"
                      >
                        {post.status}
                      </Badge>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Actions for post`}
                            />
                          }
                        >
                          <EllipsisIcon className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {post.status === "draft" ||
                          post.status === "failed" ? (
                            <DropdownMenuItem
                              disabled={
                                !connectedAccounts.some(
                                  (item) => item.id === post.accountId,
                                )
                              }
                              onSelect={() => void publishPost(post)}
                            >
                              <SendIcon className="size-4" />{" "}
                              {t("common.publish")}
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem
                            onSelect={() => {
                              setError(null);
                              setEditingPost(post);
                              setEditFields({
                                content: post.content,
                                mediaUrls: post.mediaUrls.join("\n"),
                                scheduledAt: toLocalInput(post.scheduledAt),
                              });
                            }}
                          >
                            <PencilIcon className="size-4" /> {t("common.edit")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive"
                            onSelect={async () => {
                              setError(null);
                              try {
                                await removePost.mutateAsync({ id: post.id });
                                await refresh();
                                toast.success(t("social.postDeleted"));
                              } catch (err) {
                                setError(readableError(err));
                              }
                            }}
                          >
                            <TrashIcon className="size-4" />{" "}
                            {t("common.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  );
                })}
              </Card>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {t("social.addAnotherNetwork")}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowNetworkOptions((visible) => !visible)}
              >
                <PlusIcon className="size-4" />
                {showNetworkOptions
                  ? t("common.close")
                  : t("social.addAnotherNetwork")}
              </Button>
            </div>
            {showNetworkOptions ? (
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {[...MAJOR_NETWORKS, ...OTHER_NETWORKS].map((network) =>
                  connectCard(network),
                )}
              </div>
            ) : null}
          </div>
        </>
      )}

      <Dialog
        open={connectPlatform !== null}
        onOpenChange={(open) => !open && setConnectPlatform(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("social.connectPlatform", {
                platform: connectPlatform
                  ? PLATFORM_LABELS[connectPlatform]
                  : t("social.connectAccountFallback"),
              })}
            </DialogTitle>
            <DialogDescription>
              {t("social.connectDescription")}
            </DialogDescription>
          </DialogHeader>
          {error ? <ErrorNote message={error} /> : null}
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel>{t("social.accountId")}</FieldLabel>
              <Input
                value={connectFields.externalId}
                onChange={(event) =>
                  setConnectFields({
                    ...connectFields,
                    externalId: event.target.value,
                  })
                }
                placeholder={t("social.accountIdHint")}
              />
            </Field>
            <Field>
              <FieldLabel>{t("social.displayName")}</FieldLabel>
              <Input
                value={connectFields.name}
                onChange={(event) =>
                  setConnectFields({
                    ...connectFields,
                    name: event.target.value,
                  })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("social.accessToken")}</FieldLabel>
              <Input
                type="password"
                value={connectFields.accessToken}
                onChange={(event) =>
                  setConnectFields({
                    ...connectFields,
                    accessToken: event.target.value,
                  })
                }
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConnectPlatform(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={
                !connectFields.externalId.trim() ||
                !connectFields.name.trim() ||
                !connectFields.accessToken ||
                connect.isPending
              }
              onClick={() => void submitConnect()}
            >
              {connect.isPending ? (
                <RefreshCwIcon className="size-4 animate-spin" />
              ) : (
                <PlusIcon className="size-4" />
              )}
              Connect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editingPost !== null}
        onOpenChange={(open) => !open && setEditingPost(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("social.editPost")}</DialogTitle>
            <DialogDescription>
              {t("social.editPostDescription")}
            </DialogDescription>
          </DialogHeader>
          {error ? <ErrorNote message={error} /> : null}
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel>{t("common.content")}</FieldLabel>
              <Textarea
                rows={5}
                value={editFields.content}
                onChange={(event) =>
                  setEditFields({ ...editFields, content: event.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("social.mediaUrls")}</FieldLabel>
              <Textarea
                rows={3}
                value={editFields.mediaUrls}
                onChange={(event) =>
                  setEditFields({
                    ...editFields,
                    mediaUrls: event.target.value,
                  })
                }
                placeholder={t("social.oneUrlPerLine")}
              />
            </Field>
            <Field>
              <FieldLabel>{t("emails.scheduleTime")}</FieldLabel>
              <Input
                type="datetime-local"
                value={editFields.scheduledAt}
                onChange={(event) =>
                  setEditFields({
                    ...editFields,
                    scheduledAt: event.target.value,
                  })
                }
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingPost(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={!editFields.content.trim() || updatePost.isPending}
              onClick={() => void submitEdit()}
            >
              {t("common.saveChanges")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
