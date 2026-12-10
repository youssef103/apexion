"use client";

import { keepPreviousData, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  ToggleGroup,
  ToggleGroupItem,
} from "@systemcraft/design-system/components";
import type { MarketingSocialPost } from "@systemcraft/shared";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilIcon,
  PlusIcon,
  SendIcon,
  TrashIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { client, orpc } from "@/lib/orpc/client";
import { PostEditDialog } from "./post-edit-dialog";
import {
  ErrorNote,
  PlatformIcon,
  StatusBadge,
  usePlatformLabel,
  statusVariant,
  toLocalInput,
  useFormatDateTime,
  useToday,
  unwrap,
} from "./social-shared";
import { useConfirm } from "../marketing-shared";
import { socialHref } from "./social-nav";
import { usePostActions } from "./use-post-actions";

type View = "month" | "week";

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}
/** Weeks start on Monday. */
function startOfWeek(date: Date): Date {
  const day = (date.getDay() + 6) % 7;
  return addDays(startOfDay(date), -day);
}
function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}
function postDate(post: MarketingSocialPost): Date | null {
  const value = post.scheduledAt ?? post.publishedAt;
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const CHIP_TONE: Record<ReturnType<typeof statusVariant>, string> = {
  default: "bg-primary/15 text-foreground border-primary/30",
  secondary: "bg-secondary text-secondary-foreground border-border",
  destructive: "bg-destructive/10 text-destructive border-destructive/30",
  outline: "bg-background text-muted-foreground border-dashed border-border",
};

export function SocialCalendarScreen() {
  const platformLabel = usePlatformLabel();
  const t = useTranslations("marketing");
  const locale = useLocale();
  const ts = useTranslations("marketing.socialPlanner");
  const formatDate = useFormatDateTime();
  const [view, setView] = useState<View>("month");
  const todayValue = useToday();
  const [anchorOverride, setAnchor] = useState<Date | null>(null);
  const anchor = anchorOverride ?? todayValue;
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<MarketingSocialPost | null>(null);
  const [editing, setEditing] = useState<MarketingSocialPost | null>(null);
  const [reschedule, setReschedule] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);

  const accountsQuery = useSuspenseQuery(
    orpc.marketing.socialPlanner.accounts.list.queryOptions({ input: {} }),
  );
  const accounts = accountsQuery.data;
  const actions = usePostActions(accounts, setError);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const days = useMemo(() => {
    if (view === "week") {
      const start = startOfWeek(anchor);
      return Array.from({ length: 7 }, (_, i) => addDays(start, i));
    }
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const start = startOfWeek(first);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [view, anchor]);

  // Fetch only the visible range (plus a day of slack for time zones).
  const rangeFrom = addDays(days[0] ?? anchor, -1).toISOString();
  const rangeTo = addDays(days[days.length - 1] ?? anchor, 2).toISOString();
  const postsQuery = useQuery({
    queryKey: [...orpc.marketing.socialPlanner.key(), "calendar", rangeFrom, rangeTo],
    queryFn: async () => {
      const items: MarketingSocialPost[] = [];
      for (let page = 1; page <= 10; page++) {
        const result = await unwrap(
          client.marketing.socialPlanner.posts.list({
            page,
            pageSize: 100,
            from: rangeFrom,
            to: rangeTo,
          }),
        );
        items.push(...result.items);
        if (page * 100 >= result.total) break;
      }
      return items;
    },
    placeholderData: keepPreviousData,
  });

  const byDay = useMemo(() => {
    const map = new Map<string, MarketingSocialPost[]>();
    for (const post of postsQuery.data ?? []) {
      const date = postDate(post);
      if (!date) continue;
      const key = dayKey(date);
      map.set(key, [...(map.get(key) ?? []), post]);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) => (postDate(a)?.getTime() ?? 0) - (postDate(b)?.getTime() ?? 0),
      );
    }
    return map;
  }, [postsQuery.data]);

  const unscheduled = (postsQuery.data ?? []).filter((post) => !postDate(post));
  const today = todayValue;
  const weekdayNames = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) =>
        new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(locale, {
          weekday: "short",
          timeZone: "UTC",
        }),
      ),
    [locale],
  );
  const title =
    view === "month"
      ? anchor.toLocaleDateString(locale, { month: "long", year: "numeric" })
      : `${days[0]?.toLocaleDateString(locale, { month: "short", day: "numeric" })} – ${days[6]?.toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" })}`;

  function step(direction: 1 | -1) {
    setAnchor((previous) => {
      const current = previous ?? todayValue;
      return view === "month"
        ? new Date(current.getFullYear(), current.getMonth() + direction, 1)
        : addDays(current, 7 * direction);
    });
  }

  async function moveToDay(post: MarketingSocialPost, target: Date): Promise<boolean> {
    const current = postDate(post) ?? new Date();
    const next = new Date(target);
    next.setHours(current.getHours(), current.getMinutes(), 0, 0);
    if (!postDate(post)) next.setHours(9, 0, 0, 0);
    return actions.updatePost({
      id: post.id,
      scheduledAt: next.toISOString(),
    });
  }

  function openPost(post: MarketingSocialPost) {
    setError(null);
    setActive(post);
    setReschedule(toLocalInput(post.scheduledAt));
  }

  const movable = (post: MarketingSocialPost) =>
    post.status === "draft" || post.status === "scheduled" || post.status === "failed";

  return (
    <div className="flex flex-col gap-4">
      {error && !active && !editing ? <ErrorNote message={error} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            size="icon-sm"
            variant="outline"
            aria-label={ts("calendar.previous")}
            onClick={() => step(-1)}
          >
            <ChevronLeftIcon className="size-4 rtl:rotate-180" />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label={ts("calendar.next")}
            onClick={() => step(1)}
          >
            <ChevronRightIcon className="size-4 rtl:rotate-180" />
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAnchor(null)}>
            {ts("calendar.today")}
          </Button>
          <h2 className="text-base font-semibold" aria-live="polite">
            {title}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <ToggleGroup
            value={[view]}
            onValueChange={(value) => {
              const next = value[0];
              if (next === "month" || next === "week") setView(next);
            }}
            aria-label={ts("calendar.view")}
          >
            <ToggleGroupItem value="month">{ts("calendar.month")}</ToggleGroupItem>
            <ToggleGroupItem value="week">{ts("calendar.week")}</ToggleGroupItem>
          </ToggleGroup>
          <Button
            size="sm"
            render={<Link href={socialHref("compose")} />}
            nativeButton={false}
          >
            <PlusIcon className="size-4" /> {t("social.newPost")}
          </Button>
        </div>
      </div>

      {postsQuery.isError ? (
        <div className="flex flex-col items-start gap-2">
          <ErrorNote message={t("common.somethingWrong")} />
          <Button size="sm" variant="outline" onClick={() => void postsQuery.refetch()}>
            {t("common.tryAgain")}
          </Button>
        </div>
      ) : null}

      <div
        className="overflow-x-auto rounded-xl border"
        aria-busy={postsQuery.isPending}
        aria-label={title}
      >
        <div className="grid min-w-[44rem] grid-cols-7 border-b bg-muted/30 text-xs font-medium text-muted-foreground" >
          {weekdayNames.map((name) => (
            <div key={name} className="px-2 py-1.5">
              {name}
            </div>
          ))}
        </div>
        <div className="grid min-w-[44rem] grid-cols-7">
          {days.map((day) => {
            const list = byDay.get(dayKey(day)) ?? [];
            const outside = view === "month" && day.getMonth() !== anchor.getMonth();
            const isToday = dayKey(day) === dayKey(today);
            return (
              <div
                key={day.toISOString()}
                className={`flex min-h-28 flex-col gap-1 border-e border-b p-1.5 last:border-e-0 ${
                  outside ? "bg-muted/20 text-muted-foreground" : ""
                } ${view === "week" ? "min-h-64" : ""}`}
                onDragOver={(event) => dragId && event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const post = (postsQuery.data ?? []).find((p) => p.id === dragId);
                  setDragId(null);
                  if (post && movable(post)) void moveToDay(post, day);
                }}
              >
                <span
                  className={`flex size-6 items-center justify-center self-end rounded-full text-xs ${
                    isToday ? "bg-primary text-primary-foreground" : ""
                  }`}
                >
                  {day.getDate()}
                </span>
                {list.slice(0, view === "month" ? 3 : 20).map((post) => {
                  const account = accounts.find((a) => a.id === post.accountId);
                  const date = postDate(post);
                  return (
                    <button
                      key={post.id}
                      type="button"
                      draggable={movable(post)}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/plain", post.id);
                        event.dataTransfer.effectAllowed = "move";
                        setDragId(post.id);
                      }}
                      onDragEnd={() => setDragId(null)}
                      onClick={() => openPost(post)}
                      className={`flex w-full items-center gap-1 truncate rounded border px-1.5 py-1 text-start text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring ${CHIP_TONE[statusVariant(post.status)]}`}
                      aria-label={`${platformLabel(account?.platform ?? "")}, ${date?.toLocaleTimeString(locale, { timeStyle: "short" })}, ${post.content}`}
                    >
                      <PlatformIcon platform={account?.platform ?? ""} className="size-3 shrink-0" />
                      <span className="shrink-0 tabular-nums">
                        {date?.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}
                      </span>
                      <span className="truncate">{post.content}</span>
                    </button>
                  );
                })}
                {view === "month" && list.length > 3 ? (
                  <button
                    type="button"
                    className="text-start text-xs text-muted-foreground underline"
                    onClick={() => {
                      setView("week");
                      setAnchor(day);
                    }}
                  >
                    {ts("calendar.more", { count: list.length - 3 })}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {unscheduled.length > 0 ? (
        <section className="flex flex-col gap-2" aria-label={ts("calendar.unscheduled")}>
          <h3 className="text-sm font-medium text-muted-foreground">
            {ts("calendar.unscheduledCount", { count: unscheduled.length })}
          </h3>
          <div className="flex flex-wrap gap-2">
            {unscheduled.slice(0, 12).map((post) => (
              <button
                key={post.id}
                type="button"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/plain", post.id);
                  event.dataTransfer.effectAllowed = "move";
                  setDragId(post.id);
                }}
                onDragEnd={() => setDragId(null)}
                onClick={() => openPost(post)}
                className="max-w-xs truncate rounded border border-dashed px-2 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {post.content}
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <p className="text-xs text-muted-foreground">{ts("calendar.keyboardHint")}</p>

      <Dialog open={active !== null} onOpenChange={(open) => !open && setActive(null)}>
        <DialogContent>
          {active ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <PlatformIcon
                    platform={accounts.find((a) => a.id === active.accountId)?.platform ?? ""}
                  />
                  {accounts.find((a) => a.id === active.accountId)?.name ??
                    t("common.unknownAccount")}
                  <StatusBadge status={active.status} />
                </DialogTitle>
                <DialogDescription>
                  {active.scheduledAt ? formatDate(active.scheduledAt) : t("common.noSchedule")}
                </DialogDescription>
              </DialogHeader>
              {error ? <ErrorNote message={error} /> : null}
              <p className="text-sm break-words whitespace-pre-wrap">{active.content}</p>
              {movable(active) ? (
                <Field>
                  <FieldLabel>{ts("calendar.reschedule")}</FieldLabel>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      className="w-auto"
                      type="datetime-local"
                      value={reschedule}
                      onChange={(event) => setReschedule(event.target.value)}
                    />
                    <Button
                      size="sm"
                      disabled={!reschedule || actions.busy}
                      onClick={async () => {
                        const ok = await actions.updatePost({
                          id: active.id,
                          scheduledAt: new Date(reschedule).toISOString(),
                        });
                        if (ok) setActive(null);
                      }}
                    >
                      {t("common.save")}
                    </Button>
                    {([-1, 1] as const).map((delta) => (
                      <Button
                        key={delta}
                        size="sm"
                        variant="outline"
                        disabled={actions.busy}
                        onClick={async () => {
                          const base = postDate(active) ?? new Date();
                          const ok = await actions.updatePost({
                            id: active.id,
                            scheduledAt: addDays(base, delta).toISOString(),
                          });
                          if (ok) setActive(null);
                        }}
                      >
                        {delta < 0 ? ts("calendar.dayEarlier") : ts("calendar.dayLater")}
                      </Button>
                    ))}
                  </div>
                </Field>
              ) : null}
              <DialogFooter className="gap-2 sm:justify-between">
                <Button
                  variant="outline"
                  className="text-destructive"
                  onClick={async () => {
                    if (!(await confirm({ name: active.content.slice(0, 60) }))) return;
                    if (await actions.removePost(active.id)) setActive(null);
                  }}
                >
                  <TrashIcon className="size-4" /> {t("common.delete")}
                </Button>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setEditing(active);
                      setActive(null);
                    }}
                  >
                    <PencilIcon className="size-4" /> {t("common.edit")}
                  </Button>
                  {active.status === "draft" || active.status === "failed" ? (
                    <Button
                      disabled={actions.busy}
                      onClick={async () => {
                        if (await actions.publishPost(active)) setActive(null);
                      }}
                    >
                      <SendIcon className="size-4" /> {t("common.publish")}
                    </Button>
                  ) : null}
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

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
