"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import {
  Badge,
  Button,
  Card,
  Input,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";
import { routes, settingsSectionRoute } from "@/lib/routes";

type Integration = {
  name: string;
  description: string;
  href?: string;
  kind: "connect" | "manage";
};

function GoogleCalendarCard() {
  const t = useTranslations("settings");
  const { data } = useSuspenseQuery(
    orpc.calendarConnection.getStatus.queryOptions(),
  );
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const disconnect = useMutation({
    mutationFn: async () => {
      const [mutationError] = await safe(
        client.calendarConnection.disconnect(),
      );
      if (mutationError) throw mutationError;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.calendarConnection.getStatus.queryKey(),
      });
    },
    onError: () => setError(t("integrations.disconnectFailed")),
  });

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">Google Calendar</p>
          <p className="text-sm text-muted-foreground">
            {t("integrations.googleCalendarDescription")}
          </p>
        </div>
        <Badge variant={data.connected ? "default" : "secondary"}>
          {data.connected
            ? t("integrations.connected")
            : t("integrations.notConnected")}
        </Badge>
      </div>
      {data.calendarSummary ? (
        <p className="text-xs text-muted-foreground">{data.calendarSummary}</p>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div>
        {data.connected ? (
          <Button
            variant="outline"
            size="sm"
            disabled={disconnect.isPending}
            onClick={() => disconnect.mutate()}
          >
            {t("integrations.disconnect")}
          </Button>
        ) : data.oauthConfigured ? (
          <Button
            size="sm"
            render={<a href="/auth/google-calendar/start" />}
            nativeButton={false}
          >
            {t("integrations.connect")}
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("integrations.oauthNotConfigured")}
          </p>
        )}
      </div>
    </Card>
  );
}

function GoogleDriveCard() {
  const t = useTranslations("settings");
  const { data } = useSuspenseQuery(orpc.media.driveStatus.queryOptions());
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">Google Drive</p>
        <p className="text-sm text-muted-foreground">
          {t("integrations.googleDriveDescription")}
        </p>
      </div>
      <Badge variant={data.connected ? "default" : "secondary"}>
        {data.connected
          ? t("integrations.connected")
          : t("integrations.notConnected")}
      </Badge>
      <div>
        <Button
          size="sm"
          render={<a href="/auth/google-drive/start" />}
          nativeButton={false}
        >
          {data.connected
            ? t("integrations.reconnect")
            : t("integrations.connect")}
        </Button>
      </div>
    </Card>
  );
}

export function IntegrationsScreen() {
  const t = useTranslations("settings");
  const integrations: readonly Integration[] = [
    {
      name: t("integrations.items.supportChannels.name"),
      description: t("integrations.items.supportChannels.description"),
      href: routes.channels,
      kind: "manage",
    },
    {
      name: t("integrations.items.payments.name"),
      description: t("integrations.items.payments.description"),
      href: settingsSectionRoute("billing"),
      kind: "manage",
    },
    {
      name: t("integrations.items.marketing.name"),
      description: t("integrations.items.marketing.description"),
      href: routes.marketing,
      kind: "manage",
    },
    {
      name: t("integrations.items.agent.name"),
      description: t("integrations.items.agent.description"),
      href: routes.agent,
      kind: "manage",
    },
    {
      name: t("integrations.items.privateIntegrations.name"),
      description: t("integrations.items.privateIntegrations.description"),
      href: settingsSectionRoute("private-integrations"),
      kind: "manage",
    },
  ];
  const [search, setSearch] = useState("");
  const visible = integrations.filter((integration) =>
    `${integration.name} ${integration.description}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("integrations.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("integrations.description")}
        </p>
      </div>

      <Input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t("integrations.searchPlaceholder")}
        aria-label={t("integrations.searchPlaceholder")}
      />

      <div className="grid gap-4 md:grid-cols-2">
        {!search || "google calendar".includes(search.toLowerCase()) ? (
          <GoogleCalendarCard />
        ) : null}
        {!search || "google drive".includes(search.toLowerCase()) ? (
          <GoogleDriveCard />
        ) : null}
        {visible.map((integration) => (
          <Card key={integration.name} className="flex flex-col gap-3 p-5">
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium">{integration.name}</p>
              <p className="text-sm text-muted-foreground">
                {integration.description}
              </p>
            </div>
            <div>
              <Button
                variant="outline"
                size="sm"
                render={<Link href={integration.href ?? routes.channels} />}
                nativeButton={false}
              >
                {integration.kind === "connect"
                  ? t("integrations.connect")
                  : t("integrations.manage")}
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
