"use client";

import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@systemcraft/design-system/components";
import type { MarketingSocialPost } from "@systemcraft/shared";
import { PlusIcon, RepeatIcon, TrashIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { client, orpc } from "@/lib/orpc/client";
import { useConfirm } from "../marketing-shared";
import { socialHref } from "./social-nav";
import {
  ErrorNote,
  PlatformIcon,
  StatusBadge,
  usePlatformLabel,
  unwrap,
  useFormatDateTime,
} from "./social-shared";
import { usePostActions } from "./use-post-actions";

const BYDAY: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function describeRule(rule: string, ts: ReturnType<typeof useTranslations>, locale: string): string {
  const parts = Object.fromEntries(
    rule
      .replace(/^RRULE:/i, "")
      .split(";")
      .map((part) => part.split("=") as [string, string]),
  );
  const freq = (parts["FREQ"] ?? "").toUpperCase();
  const interval = Number(parts["INTERVAL"] ?? 1) || 1;
  const days = (parts["BYDAY"] ?? "")
    .split(",")
    .filter(Boolean)
    .map((d) => {
      const index = BYDAY[d.toUpperCase().slice(-2)];
      return index === undefined
        ? d
        : new Date(2024, 0, 7 + index).toLocaleDateString(locale, { weekday: "short" });
    })
    .join(", ");
  const unit = ({ DAILY: "daily", WEEKLY: "weekly", MONTHLY: "monthly", YEARLY: "yearly" } as Record<
    string,
    string
  >)[freq];
  if (!unit) return rule;
  const base = ts(`recurring.every.${unit}`, { count: interval });
  return days ? `${base} · ${days}` : base;
}

export function SocialRecurringScreen() {
  const platformLabel = usePlatformLabel();
  const t = useTranslations("marketing");
  const ts = useTranslations("marketing.socialPlanner");
  const locale = useLocale();
  const formatDate = useFormatDateTime();
  const [error, setError] = useState<string | null>(null);
  const accounts = useSuspenseQuery(
    orpc.marketing.socialPlanner.accounts.list.queryOptions({ input: {} }),
  ).data;
  const actions = usePostActions(accounts, setError);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const posts = useQuery({
    queryKey: [...orpc.marketing.socialPlanner.key(), "recurring"],
    queryFn: async () => {
      const items: MarketingSocialPost[] = [];
      for (let page = 1; page <= 5; page++) {
        const result = await unwrap(
          client.marketing.socialPlanner.posts.list({ page, pageSize: 100 }),
        );
        items.push(...result.items);
        if (page * 100 >= result.total) break;
      }
      return items.filter((post) => post.recurrenceRule);
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-sm text-muted-foreground">{ts("recurring.intro")}</p>
      {error ? <ErrorNote message={error} /> : null}
      {posts.isError ? (
        <ErrorNote message={t("common.somethingWrong")} />
      ) : posts.isPending ? (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {ts("loading")}
        </p>
      ) : (posts.data ?? []).length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <RepeatIcon />
            </EmptyMedia>
            <EmptyTitle>{ts("recurring.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{ts("recurring.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button size="sm" render={<Link href={socialHref("compose")} />} nativeButton={false}>
              <PlusIcon className="size-4" /> {t("social.newPost")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <Card className="overflow-hidden p-0">
          {(posts.data ?? []).map((post) => {
            const account = accounts.find((a) => a.id === post.accountId);
            return (
              <div key={post.id} className="flex items-start gap-3 border-b px-4 py-3 last:border-b-0">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                  <PlatformIcon platform={account?.platform ?? ""} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm break-words whitespace-pre-wrap">{post.content}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1 font-medium text-foreground">
                      <RepeatIcon className="size-3" aria-hidden />
                       {describeRule(post.recurrenceRule ?? "", ts, locale)}
                    </span>
                    <span>
                      {account ? `${platformLabel(account.platform)} · ${account.name}` : t("common.unknownAccount")}
                    </span>
                    <span>
                      {ts("recurring.next", {
                        date: post.scheduledAt ? formatDate(post.scheduledAt) : t("common.noSchedule"),
                      })}
                    </span>
                  </p>
                </div>
                <StatusBadge status={post.status} />
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={ts("recurring.stop")}
                  className="text-muted-foreground hover:text-destructive"
                  disabled={actions.busy}
                  onClick={async () => {
                    if (!(await confirm({ name: post.content.slice(0, 60) }))) return;
                    if (await actions.removePost(post.id)) await posts.refetch();
                  }}
                >
                  <TrashIcon className="size-4" />
                </Button>
                {confirmDialog}
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
