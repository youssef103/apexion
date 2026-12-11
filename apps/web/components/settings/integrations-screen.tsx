"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { KeyRoundIcon, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ProviderLogo } from "@/components/ui/provider-logo";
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
  /** Provider ids shown as the logo; a lucide icon when no brand applies. */
  providers?: readonly string[];
  icon?: LucideIcon;
};

function LogoTile({
  providers,
  icon: Icon,
}: {
  providers?: readonly string[];
  icon?: LucideIcon;
}) {
  const single = providers?.length === 1;
  return (
    <span
      aria-hidden
      className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg bg-muted px-2.5"
    >
      {providers?.map((id) => (
        <ProviderLogo key={id} provider={id} size={single ? 24 : 18} />
      ))}
      {Icon ? <Icon className="size-5 text-muted-foreground" /> : null}
    </span>
  );
}

function IntegrationCard({
  logo,
  name,
  description,
  badge,
  note,
  children,
}: {
  logo: ReactNode;
  name: string;
  description: string;
  badge?: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="flex h-full flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        {logo}
        {badge}
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{name}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
        {note}
      </div>
      <div className="mt-auto">{children}</div>
    </Card>
  );
}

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
    <IntegrationCard
      logo={<LogoTile providers={["google-calendar"]} />}
      name="Google Calendar"
      description={t("integrations.googleCalendarDescription")}
      badge={
        <Badge variant={data.connected ? "default" : "secondary"}>
          {data.connected
            ? t("integrations.connected")
            : t("integrations.notConnected")}
        </Badge>
      }
      note={
        <>
          {data.calendarSummary ? (
            <p className="text-xs text-muted-foreground">
              {data.calendarSummary}
            </p>
          ) : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </>
      }
    >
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
    </IntegrationCard>
  );
}

function GoogleDriveCard() {
  const t = useTranslations("settings");
  const { data } = useSuspenseQuery(orpc.media.driveStatus.queryOptions());
  return (
    <IntegrationCard
      logo={<LogoTile providers={["google-drive"]} />}
      name="Google Drive"
      description={t("integrations.googleDriveDescription")}
      badge={
        <Badge variant={data.connected ? "default" : "secondary"}>
          {data.connected
            ? t("integrations.connected")
            : t("integrations.notConnected")}
        </Badge>
      }
    >
      <Button
        size="sm"
        render={<a href="/auth/google-drive/start" />}
        nativeButton={false}
      >
        {data.connected
          ? t("integrations.reconnect")
          : t("integrations.connect")}
      </Button>
    </IntegrationCard>
  );
}

export function IntegrationsScreen() {
  const t = useTranslations("settings");
  const integrations: readonly Integration[] = [
    {
      name: t("integrations.items.supportChannels.name"),
      description: t("integrations.items.supportChannels.description"),
      providers: ["whatsapp", "telegram", "messenger"],
      href: routes.channels,
      kind: "manage",
    },
    {
      name: t("integrations.items.payments.name"),
      description: t("integrations.items.payments.description"),
      providers: ["stripe"],
      href: settingsSectionRoute("billing"),
      kind: "manage",
    },
    {
      name: t("integrations.items.marketing.name"),
      description: t("integrations.items.marketing.description"),
      providers: ["facebook", "instagram", "linkedin"],
      href: routes.marketing,
      kind: "manage",
    },
    {
      name: t("integrations.items.agent.name"),
      description: t("integrations.items.agent.description"),
      providers: ["openai", "gemini"],
      href: routes.agent,
      kind: "manage",
    },
    {
      name: t("integrations.items.privateIntegrations.name"),
      description: t("integrations.items.privateIntegrations.description"),
      icon: KeyRoundIcon,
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

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {!search || "google calendar".includes(search.toLowerCase()) ? (
          <GoogleCalendarCard />
        ) : null}
        {!search || "google drive".includes(search.toLowerCase()) ? (
          <GoogleDriveCard />
        ) : null}
        {visible.map((integration) => (
          <IntegrationCard
            key={integration.name}
            logo={
              <LogoTile
                providers={integration.providers}
                icon={integration.icon}
              />
            }
            name={integration.name}
            description={integration.description}
          >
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
          </IntegrationCard>
        ))}
      </div>
    </div>
  );
}
