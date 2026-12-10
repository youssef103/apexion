"use client";

import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Checkbox,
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
import {
  ImagePlusIcon,
  RefreshCwIcon,
  SendIcon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { putFile } from "@/components/widget-settings/put-file";
import { mediaUploadMime } from "@/lib/media/upload-mime";
import { client, orpc } from "@/lib/orpc/client";
import {
  DEFAULT_LIMITS,
  ErrorNote,
  PlatformIcon,
  browserTimeZone,
  isSocialPlatform,
  isValidTimeZone,
  usePlatformLabel,
  unwrap,
  useReadableError,
  useFormatDateTime,
  useRefreshSocial,
  zonedLocalToIso,
} from "./social-shared";
import { socialHref } from "./social-nav";

type Mode = "draft" | "scheduled" | "queue";

const FIRST_COMMENT_PLATFORMS = new Set(["facebook", "instagram", "linkedin"]);

const RECURRENCE: { value: string; key: string }[] = [
  { value: "none", key: "none" },
  { value: "FREQ=DAILY", key: "daily" },
  { value: "FREQ=WEEKLY", key: "weekly" },
  { value: "FREQ=MONTHLY", key: "monthly" },
  { value: "custom", key: "custom" },
];

export function SocialComposerScreen() {
  const platformLabel = usePlatformLabel();
  const t = useTranslations("marketing");
  const ts = useTranslations("marketing.socialPlanner");
  const readableError = useReadableError();
  const refresh = useRefreshSocial();
  const router = useRouter();
  const formatDateTime = useFormatDateTime();
  const fileRef = useRef<HTMLInputElement>(null);

  const accountsQuery = useSuspenseQuery(
    orpc.marketing.socialPlanner.accounts.list.queryOptions({ input: {} }),
  );
  const profileQuery = useQuery(orpc.workspace.get.queryOptions());
  const categoriesQuery = useQuery(
    orpc.marketing.socialPlanner.categories.list.queryOptions({ input: {} }),
  );
  const providersQuery = useQuery(
    orpc.marketing.socialPlanner.providers.queryOptions({ input: {} }),
  );

  const connected = accountsQuery.data.filter((a) => a.status === "connected");
  const workspaceZone = profileQuery.data?.timeZone ?? browserTimeZone();

  const [selected, setSelected] = useState<string[]>(() =>
    connected[0] ? [connected[0].id] : [],
  );
  const [content, setContent] = useState("");
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [media, setMedia] = useState<string[]>([]);
  const [mediaUrl, setMediaUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [firstComment, setFirstComment] = useState("");
  const [mode, setMode] = useState<Mode>("draft");
  const [when, setWhen] = useState("");
  const [zone, setZone] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState("none");
  const [recurrence, setRecurrence] = useState("none");
  const [customRule, setCustomRule] = useState("");
  const [requireApproval, setRequireApproval] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timeZone = zone ?? workspaceZone;
  const selectedAccounts = connected.filter((a) => selected.includes(a.id));
  const limitFor = (platform: string) => {
    const live = providersQuery.data?.find((p) => p.platform === platform);
    if (live) {
      return {
        maxContentLength: live.maxContentLength,
        maxMedia: live.maxMedia,
        requiresMedia: live.requiresMedia,
      };
    }
    return isSocialPlatform(platform)
      ? DEFAULT_LIMITS[platform]
      : { maxContentLength: 10000, maxMedia: 10, requiresMedia: false };
  };

  const issues: string[] = [];
  for (const account of selectedAccounts) {
    const limit = limitFor(account.platform);
    const text = overrides[account.id] || content;
    if (text.length > limit.maxContentLength) {
      issues.push(
        ts("composer.tooLong", {
          network: platformLabel(account.platform),
          max: limit.maxContentLength,
        }),
      );
    }
    if (limit.requiresMedia && media.length === 0) {
      issues.push(
        ts("composer.needsMedia", { network: platformLabel(account.platform) }),
      );
    }
    if (media.length > limit.maxMedia) {
      issues.push(
        ts("composer.tooMuchMedia", {
          network: platformLabel(account.platform),
          max: limit.maxMedia,
        }),
      );
    }
  }
  const rule = recurrence === "custom" ? customRule.trim() : recurrence;
  const needsWhen = mode === "scheduled";
  const valid =
    selected.length > 0 &&
    content.trim().length > 0 &&
    (!needsWhen || (when && isValidTimeZone(timeZone))) &&
    (mode !== "queue" || categoryId !== "none") &&
    (recurrence !== "custom" || /^(RRULE:)?FREQ=/i.test(customRule.trim())) &&
    issues.length === 0;

  const submit = useMutation({
    mutationFn: async () => {
      const base = {
        content: content.trim(),
        mediaUrls: media,
      };
      if (mode === "queue") {
        return unwrap(
          client.marketing.socialPlanner.posts.enqueue({
            ...base,
            categoryId,
            accountIds: selected,
          }),
        );
      }
      const customised = Object.fromEntries(
        Object.entries(overrides)
          .filter(([id, text]) => selected.includes(id) && text.trim())
          .map(([id, text]) => [id, { content: text.trim() }]),
      );
      return unwrap(
        client.marketing.socialPlanner.posts.createMany({
          ...base,
          accountIds: selected,
          status: mode === "scheduled" ? "scheduled" : "draft",
          scheduledAt:
            mode === "scheduled" ? zonedLocalToIso(when, timeZone) : null,
          timezone: mode === "scheduled" ? timeZone : null,
          firstComment: firstComment.trim() || null,
          categoryId: null,
          recurrenceRule: mode === "scheduled" && rule !== "none" ? rule : null,
          requireApproval,
          overrides: customised,
        }),
      );
    },
  });

  async function onSubmit() {
    setError(null);
    try {
      const saved = await submit.mutateAsync();
      await refresh();
      if (mode === "queue") {
        // The server gives each queued post its slot right away; say when.
        const lines = saved.map((post) => {
          const account = connected.find((a) => a.id === post.accountId);
          const label = account ? `${platformLabel(account.platform)} · ${account.name}` : "";
          const when =
            post.status === "scheduled" && post.scheduledAt
              ? ts("composer.queuedAt", { time: formatDateTime(post.scheduledAt) })
              : ts("composer.queuedWaiting");
          return label ? `${label}: ${when}` : when;
        });
        toast.success(ts("composer.queued"), { description: lines.join("\n") });
      } else {
        toast.success(mode === "scheduled" ? t("social.postScheduled") : t("social.draftSaved"));
      }
      router.push(socialHref(""));
    } catch (err) {
      setError(readableError(err));
    }
  }

  async function uploadFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const mime = mediaUploadMime(file);
        if (!mime) throw new Error(ts("composer.unsupportedFile", { name: file.name }));
        const upload = await unwrap(
          client.media.createUpload({ name: file.name, mime, size: file.size }),
        );
        const stored = await putFile(upload.uploadUrl, upload.headers, file, () => undefined);
        if (!stored) throw new Error(ts("composer.uploadFailed", { name: file.name }));
        const saved = await unwrap(
          client.media.confirmUpload({
            key: upload.key,
            name: file.name,
            mime,
            size: file.size,
          }),
        );
        const link = await unwrap(client.media.getLink({ id: saved.id }));
        setMedia((current) => [...current, link.url]);
      }
    } catch (err) {
      setError(readableError(err));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (connected.length === 0) {
    return (
      <Card className="flex flex-col items-start gap-3 p-6">
        <p className="text-sm text-muted-foreground">{t("social.noAccount")}</p>
        <Button size="sm" onClick={() => router.push(socialHref("accounts"))}>
          {ts("posts.goToAccounts")}
        </Button>
      </Card>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex flex-col gap-5">
        {error ? <ErrorNote message={error} /> : null}

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{ts("composer.accounts")}</legend>
          <div className="flex flex-wrap gap-2">
            {connected.map((account) => {
              const on = selected.includes(account.id);
              return (
                <label
                  key={account.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                    on ? "border-primary bg-primary/10" : ""
                  }`}
                >
                  <Checkbox
                    checked={on}
                    onCheckedChange={(next) =>
                      setSelected((current) =>
                        next === true
                          ? [...current, account.id]
                          : current.filter((id) => id !== account.id),
                      )
                    }
                  />
                  <PlatformIcon platform={account.platform} />
                  <span>{account.name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <Field>
          <FieldLabel>{t("common.content")}</FieldLabel>
          <Textarea
            rows={6}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder={t("social.sharePrompt")}
          />
          <p className="text-xs text-muted-foreground">
            {ts("composer.characters", { count: content.length })}
          </p>
        </Field>

        {mode !== "queue" && selectedAccounts.length > 1 ? (
          <details className="rounded-lg border px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium">
              {ts("composer.customise")}
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              {selectedAccounts.map((account) => (
                <Field key={account.id}>
                  <FieldLabel>
                    {platformLabel(account.platform)} · {account.name}
                  </FieldLabel>
                  <Textarea
                    rows={3}
                    value={overrides[account.id] ?? ""}
                    placeholder={ts("composer.overridePlaceholder")}
                    onChange={(event) =>
                      setOverrides((current) => ({
                        ...current,
                        [account.id]: event.target.value,
                      }))
                    }
                  />
                </Field>
              ))}
            </div>
          </details>
        ) : null}

        <section className="flex flex-col gap-2" aria-label={ts("composer.media")}>
          <p className="text-sm font-medium">{ts("composer.media")}</p>
          {media.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {media.map((url) => (
                <li key={url} className="flex max-w-xs items-center gap-1 rounded border px-2 py-1 text-xs">
                  <span className="truncate">{url}</span>
                  <button
                    type="button"
                    aria-label={ts("composer.removeMedia")}
                    className="rounded p-0.5 hover:bg-muted"
                    onClick={() => setMedia((current) => current.filter((u) => u !== url))}
                  >
                    <XIcon className="size-3" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/*,video/*"
              className="sr-only"
              aria-label={ts("composer.upload")}
              onChange={(event) => void uploadFiles(event.target.files)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? (
                <RefreshCwIcon className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <ImagePlusIcon className="size-4" />
              )}
              {ts("composer.upload")}
            </Button>
            <Input
              className="w-64"
              value={mediaUrl}
              aria-label={ts("composer.mediaUrl")}
              placeholder={ts("composer.mediaUrl")}
              onChange={(event) => setMediaUrl(event.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!/^https?:\/\//i.test(mediaUrl.trim())}
              onClick={() => {
                setMedia((current) => [...current, mediaUrl.trim()]);
                setMediaUrl("");
              }}
            >
              {ts("composer.addUrl")}
            </Button>
          </div>
        </section>

        {mode !== "queue" &&
        selectedAccounts.some((a) => FIRST_COMMENT_PLATFORMS.has(a.platform)) ? (
          <Field>
            <FieldLabel>{ts("composer.firstComment")}</FieldLabel>
            <Input
              value={firstComment}
              onChange={(event) => setFirstComment(event.target.value)}
              placeholder={ts("composer.firstCommentHint")}
            />
          </Field>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel>{t("common.when")}</FieldLabel>
            <Select
              value={mode}
              items={[
                { value: "draft", label: t("common.saveAsDraft") },
                { value: "scheduled", label: t("common.schedule") },
                { value: "queue", label: ts("composer.addToQueue") },
              ]}
              onValueChange={(value) => value && setMode(value as Mode)}
            >
              <SelectTrigger className="w-full" aria-label={t("common.when")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">{t("common.saveAsDraft")}</SelectItem>
                <SelectItem value="scheduled">{t("common.schedule")}</SelectItem>
                <SelectItem value="queue">{ts("composer.addToQueue")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {mode === "queue" ? (
          <Field>
            <FieldLabel>{ts("composer.category")}</FieldLabel>
            <Select
              value={categoryId}
              items={[
                { value: "none", label: ts("composer.noCategory") },
                ...(categoriesQuery.data ?? []).map((c) => ({ value: c.id, label: c.name })),
              ]}
              onValueChange={(value) => value && setCategoryId(value)}
            >
              <SelectTrigger className="w-full" aria-label={ts("composer.category")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{ts("composer.noCategory")}</SelectItem>
                {(categoriesQuery.data ?? []).map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          ) : null}
        </div>

        {mode === "scheduled" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>{t("emails.scheduleTime")}</FieldLabel>
              <Input
                type="datetime-local"
                value={when}
                onChange={(event) => setWhen(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>{ts("composer.timezone")}</FieldLabel>
              <Input
                value={timeZone}
                aria-invalid={!isValidTimeZone(timeZone)}
                onChange={(event) => setZone(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">{ts("composer.timezoneHint")}</p>
            </Field>
            <Field>
              <FieldLabel>{ts("composer.repeat")}</FieldLabel>
              <Select
                value={recurrence}
                items={RECURRENCE.map((o) => ({ value: o.value, label: ts(`composer.recurrence.${o.key}`) }))}
                onValueChange={(value) => value && setRecurrence(value)}
              >
                <SelectTrigger className="w-full" aria-label={ts("composer.repeat")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RECURRENCE.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {ts(`composer.recurrence.${option.key}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {recurrence === "custom" ? (
              <Field>
                <FieldLabel>{ts("composer.customRule")}</FieldLabel>
                <Input
                  value={customRule}
                  placeholder="FREQ=WEEKLY;BYDAY=MO,WE"
                  onChange={(event) => setCustomRule(event.target.value)}
                />
              </Field>
            ) : null}
          </div>
        ) : null}

        {mode !== "queue" ? (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={requireApproval}
            onCheckedChange={(next) => setRequireApproval(next === true)}
          />
          {ts("composer.requireApproval")}
        </label>
        ) : null}

        {issues.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm text-destructive" role="alert">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => router.push(socialHref(""))}>
            {t("common.cancel")}
          </Button>
          <Button disabled={!valid || submit.isPending} onClick={() => void onSubmit()}>
            {submit.isPending ? (
              <RefreshCwIcon className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <SendIcon className="size-4" />
            )}
            {mode === "scheduled"
              ? t("social.schedulePost")
              : mode === "queue"
                ? ts("composer.addToQueue")
                : t("social.saveDraft")}
          </Button>
        </div>
      </div>

      <aside className="flex flex-col gap-3" aria-label={ts("composer.preview")}>
        <h2 className="text-sm font-medium">{ts("composer.preview")}</h2>
        {selectedAccounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{ts("composer.previewEmpty")}</p>
        ) : (
          selectedAccounts.map((account) => {
            const limit = limitFor(account.platform);
            const text = overrides[account.id] || content;
            const over = text.length > limit.maxContentLength;
            return (
              <Card key={account.id} className="flex flex-col gap-2 p-4">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <PlatformIcon platform={account.platform} />
                  <span className="truncate">{account.name}</span>
                </div>
                <p className="text-sm break-words whitespace-pre-wrap">
                  {text.slice(0, limit.maxContentLength) || (
                    <span className="text-muted-foreground">{ts("composer.previewPlaceholder")}</span>
                  )}
                  {over ? (
                    <mark className="bg-destructive/20 text-destructive">
                      {text.slice(limit.maxContentLength)}
                    </mark>
                  ) : null}
                </p>
                {media[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={media[0]} alt="" className="max-h-40 w-full rounded object-cover" />
                ) : null}
                <p className={`text-xs ${over ? "text-destructive" : "text-muted-foreground"}`}>
                  {text.length} / {limit.maxContentLength}
                  {media.length > 0 ? ` · ${t("social.mediaCount", { count: media.length })}` : ""}
                </p>
              </Card>
            );
          })
        )}
      </aside>
    </div>
  );
}
