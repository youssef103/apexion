"use client";

import { useConfirm } from "../marketing-shared";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldLabel,
  Input,
  Switch,
} from "@systemcraft/design-system/components";
import { PlusIcon, RssIcon, TrashIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import {
  ErrorNote,
  PlatformIcon,
  unwrap,
  useFormatDateTime,
  useReadableError,
  useRefreshSocial,
} from "./social-shared";

export function SocialRssScreen() {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const t = useTranslations("marketing");
  const ts = useTranslations("marketing.socialPlanner");
  const readableError = useReadableError();
  const formatDate = useFormatDateTime();
  const refresh = useRefreshSocial();
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [template, setTemplate] = useState("{{title}} {{link}}");
  const [selected, setSelected] = useState<string[]>([]);

  const accounts = useSuspenseQuery(
    orpc.marketing.socialPlanner.accounts.list.queryOptions({ input: {} }),
  ).data.filter((a) => a.status === "connected");
  const feeds = useQuery(orpc.marketing.socialPlanner.rss.list.queryOptions({ input: {} }));

  const create = useMutation({
    mutationFn: () =>
      unwrap(
        client.marketing.socialPlanner.rss.create({
          url: url.trim(),
          accountIds: selected,
          template: template.trim() || "{{title}} {{link}}",
        }),
      ),
  });
  const setActive = useMutation({
    mutationFn: (input: { id: string; active: boolean }) =>
      unwrap(client.marketing.socialPlanner.rss.setActive(input)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(client.marketing.socialPlanner.rss.remove({ id })),
  });

  async function run<T>(action: () => Promise<T>, message?: string) {
    setError(null);
    try {
      await action();
      await refresh();
      if (message) toast.success(message);
    } catch (err) {
      setError(readableError(err));
    }
  }

  const validUrl = /^https?:\/\//i.test(url.trim());

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-3xl text-sm text-muted-foreground">{ts("rss.intro")}</p>
      {error ? <ErrorNote message={error} /> : null}

      <Card className="flex flex-col gap-4 p-4">
        <Field>
          <FieldLabel>{ts("rss.feedUrl")}</FieldLabel>
          <Input
            type="url"
            value={url}
            placeholder="https://example.com/feed.xml"
            aria-invalid={url.length > 0 && !validUrl}
            onChange={(event) => setUrl(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel>{ts("rss.template")}</FieldLabel>
          <Input value={template} onChange={(event) => setTemplate(event.target.value)} />
          <p className="text-xs text-muted-foreground">{ts("rss.templateHint")}</p>
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{ts("rss.postTo")}</legend>
          {accounts.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("social.noAccount")}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {accounts.map((account) => (
                <label key={account.id} className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm">
                  <Checkbox
                    checked={selected.includes(account.id)}
                    onCheckedChange={(on) =>
                      setSelected((c) =>
                        on === true ? [...c, account.id] : c.filter((id) => id !== account.id),
                      )
                    }
                  />
                  <PlatformIcon platform={account.platform} />
                  {account.name}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <div>
          <Button
            disabled={!validUrl || selected.length === 0 || create.isPending}
            onClick={() =>
              void run(async () => {
                await create.mutateAsync();
                setUrl("");
                setSelected([]);
              }, ts("rss.added"))
            }
          >
            <PlusIcon className="size-4" /> {ts("rss.addFeed")}
          </Button>
        </div>
      </Card>

      {feeds.isError ? (
        <ErrorNote message={t("common.somethingWrong")} />
      ) : feeds.isPending ? (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {ts("loading")}
        </p>
      ) : (feeds.data ?? []).length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <RssIcon />
            </EmptyMedia>
            <EmptyTitle>{ts("rss.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{ts("rss.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Card className="overflow-hidden p-0">
          {(feeds.data ?? []).map((feed) => (
            <div key={feed.id} className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{feed.url}</p>
                <p className="text-xs text-muted-foreground">
                  {ts("rss.lastChecked", {
                    date: feed.lastCheckedAt ? formatDate(feed.lastCheckedAt) : ts("rss.never"),
                  })}
                  {" · "}
                  {ts("rss.accountsCount", { count: feed.accountIds.length })}
                </p>
                {feed.lastError ? <p className="text-xs text-destructive">{feed.lastError}</p> : null}
              </div>
              <Badge variant={feed.active ? "default" : "outline"}>
                {feed.active ? t("common.active") : t("common.paused")}
              </Badge>
              <Switch
                checked={feed.active}
                aria-label={ts("rss.toggle")}
                onCheckedChange={(active) =>
                  void run(() => setActive.mutateAsync({ id: feed.id, active }))
                }
              />
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={ts("rss.delete")}
                className="text-muted-foreground hover:text-destructive"
                onClick={async () => {
                  if (!(await confirm({ name: feed.url }))) return;
                  await run(() => remove.mutateAsync(feed.id), ts("rss.deleted"));
                }}
              >
                <TrashIcon className="size-4" />
              </Button>
              {confirmDialog}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
