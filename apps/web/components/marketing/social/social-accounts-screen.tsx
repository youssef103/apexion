"use client";

import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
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
  Field,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import type {
  MarketingSocialAccount,
  SocialProviderStatus,
} from "@systemcraft/shared";
import {
  HeartPulseIcon,
  PlusIcon,
  RefreshCwIcon,
  TrashIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import {
  ErrorNote,
  MAJOR_PLATFORMS,
  OTHER_PLATFORMS,
  PlatformIcon,
  usePlatformLabel,
  unwrap,
  useFormatDateTime,
  useReadableError,
  useRefreshSocial,
  type SocialPlatform,
} from "./social-shared";

type ManualFields = { externalId: string; name: string; accessToken: string };

export function SocialAccountsScreen() {
  const platformLabel = usePlatformLabel();
  const t = useTranslations("marketing");
  const ts = useTranslations("marketing.socialPlanner");
  const readableError = useReadableError();
  const formatDate = useFormatDateTime();
  const refresh = useRefreshSocial();
  const params = useSearchParams();
  const [openedAt] = useState(Date.now);
  const [error, setError] = useState<string | null>(null);
  const [busyPlatform, setBusyPlatform] = useState<string | null>(null);
  const [manual, setManual] = useState<SocialPlatform | null>(null);
  const [manualFields, setManualFields] = useState<ManualFields>({
    externalId: "",
    name: "",
    accessToken: "",
  });
  const [bluesky, setBluesky] = useState<{ identifier: string; appPassword: string } | null>(
    null,
  );
  const [removing, setRemoving] = useState<MarketingSocialAccount | null>(null);

  const accountsQuery = useSuspenseQuery(
    orpc.marketing.socialPlanner.accounts.list.queryOptions({ input: {} }),
  );
  const providersQuery = useQuery(
    orpc.marketing.socialPlanner.providers.queryOptions({ input: {} }),
  );
  const accounts = accountsQuery.data;
  const providers = new Map<string, SocialProviderStatus>(
    (providersQuery.data ?? []).map((p) => [p.platform, p]),
  );

  // Read the OAuth result once, then clear it from the URL so a reload or a
  // shared link doesn't replay the banner.
  const [initialParams] = useState(() => ({
    connected: params.get("connected"),
    error: params.get("error"),
  }));
  const connectedParam = initialParams.connected;
  const errorParam = initialParams.error;
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("connected") && !url.searchParams.has("error")) return;
    url.searchParams.delete("connected");
    url.searchParams.delete("error");
    window.history.replaceState(null, "", url.toString());
  }, []);
  const oauthError =
    errorParam === "cancelled" || errorParam === "state" ||
    errorParam === "exchange" || errorParam === "accounts"
      ? errorParam
      : "failed";

  const connectManual = useMutation({
    mutationFn: (input: Parameters<typeof client.marketing.socialPlanner.accounts.connect>[0]) =>
      unwrap(client.marketing.socialPlanner.accounts.connect(input)),
  });
  const connectBluesky = useMutation({
    mutationFn: (input: { identifier: string; appPassword: string }) =>
      unwrap(client.marketing.socialPlanner.oauth.connectBluesky(input)),
  });
  const disconnect = useMutation({
    mutationFn: (id: string) =>
      unwrap(client.marketing.socialPlanner.accounts.disconnect({ id })),
  });

  async function startOAuth(platform: SocialPlatform, accountId?: string) {
    setError(null);
    setBusyPlatform(platform);
    try {
      const result = await unwrap(
        client.marketing.socialPlanner.oauth.start({
          platform,
          ...(accountId ? { accountId } : {}),
        }),
      );
      window.location.assign(result.url);
    } catch (err) {
      setError(readableError(err));
      setBusyPlatform(null);
    }
  }

  async function onConnect(platform: SocialPlatform) {
    const provider = providers.get(platform);
    if (!provider?.configured) return;
    if (platform === "bluesky" || provider?.mode === "app_password") {
      setError(null);
      setBluesky({ identifier: "", appPassword: "" });
      return;
    }
    if (provider.mode === "manual") {
      setError(null);
      setManual(platform);
      setManualFields({ externalId: "", name: platformLabel(platform), accessToken: "" });
      return;
    }
    if (provider.mode === "internal") {
      setBusyPlatform(platform);
      try {
        await connectManual.mutateAsync({
          platform,
          externalId: "workspace",
          name: platformLabel(platform),
          accessToken: "internal",
        });
        await refresh();
        toast.success(t("social.connectedToast", { name: platformLabel(platform) }));
      } catch (err) {
        setError(readableError(err));
      } finally {
        setBusyPlatform(null);
      }
      return;
    }
    await startOAuth(platform);
  }

  function providerCard(platform: SocialPlatform) {
    const provider = providers.get(platform);
    if (!provider) return null;
    const mine = accounts.filter((a) => a.platform === platform);
    const unconfigured = !provider.configured;
    return (
      <div
        key={platform}
        className="flex flex-col items-center gap-2 rounded-xl border bg-card p-4 text-center"
      >
        <span className="flex size-10 items-center justify-center rounded-xl bg-muted">
          <PlatformIcon platform={platform} className="size-5" />
        </span>
        <p className="text-sm font-medium">{platformLabel(platform)}</p>
        <p className="text-xs text-muted-foreground">
          {mine.length > 0
            ? ts("accounts.connectedCount", { count: mine.length })
            : t("common.notConnected")}
        </p>
        {unconfigured ? (
          <p className="text-xs text-muted-foreground" title={provider?.missingEnv.join(", ")}>
            <Badge variant="outline">{ts("accounts.notConfigured")}</Badge>
            <span className="mt-1 block">
              {ts("accounts.missingEnv", { vars: provider?.missingEnv.join(", ") ?? "" })}
            </span>
          </p>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          disabled={unconfigured || busyPlatform === platform}
          onClick={() => void onConnect(platform)}
        >
          {busyPlatform === platform ? (
            <RefreshCwIcon className="size-4 animate-spin motion-reduce:animate-none" />
          ) : (
            <PlusIcon className="size-4" />
          )}
          {mine.length > 0 ? ts("accounts.addAnother") : t("common.connect")}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {connectedParam ? (
        <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm" role="status">
          {ts("accounts.connectedFlash", { name: platformLabel(connectedParam) })}
        </p>
      ) : null}
      {errorParam ? <ErrorNote message={ts(`accounts.oauthErrors.${oauthError}`)} /> : null}
      {error ? <ErrorNote message={error} /> : null}

      <section className="flex flex-col gap-2" aria-label={t("social.connectedAccounts")}>
        <h2 className="text-base font-semibold">{t("social.connectedAccounts")}</h2>
        {accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("social.noAccount")}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {accounts.map((account) => {
              const healthy = account.status === "connected";
              const expiring =
                account.tokenExpiresAt &&
                new Date(account.tokenExpiresAt).getTime() - openedAt < 3 * 86_400_000;
              return (
                <Card key={account.id} className="flex flex-col gap-2 p-3">
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-muted">
                      <PlatformIcon platform={account.platform} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{account.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {platformLabel(account.platform)}
                      </p>
                    </div>
                    <Badge variant={healthy ? "default" : "destructive"}>
                      <HeartPulseIcon className="size-3" aria-hidden />
                      {healthy ? ts("accounts.healthy") : ts("accounts.needsReconnect")}
                    </Badge>
                  </div>
                  {account.lastError ? (
                    <p className="text-xs text-destructive">{account.lastError}</p>
                  ) : null}
                  {account.tokenExpiresAt ? (
                    <p className={`text-xs ${expiring ? "text-destructive" : "text-muted-foreground"}`}>
                      {ts("accounts.tokenExpires", { date: formatDate(account.tokenExpiresAt) })}
                    </p>
                  ) : null}
                  <div className="flex gap-2">
                    {!healthy || expiring ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyPlatform === account.platform}
                        onClick={() => {
                          const p = account.platform as SocialPlatform;
                          if (providers.get(p)?.mode === "oauth") {
                            void startOAuth(p, account.id);
                          } else {
                            void onConnect(p);
                          }
                        }}
                      >
                        <RefreshCwIcon className="size-4" /> {ts("accounts.reconnect")}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => setRemoving(account)}
                    >
                      <TrashIcon className="size-4" /> {t("common.disconnect")}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">{ts("accounts.addNetwork")}</h2>
        {providersQuery.isError ? <ErrorNote message={t("common.somethingWrong")} /> : null}
        {providersQuery.isPending ? <p aria-busy="true">{ts("loading")}</p> : null}
        {providersQuery.isSuccess && providers.size === 0 ? (
          <p className="text-sm text-muted-foreground">{ts("accounts.noEnabledNetworks")}</p>
        ) : null}
        <p className="text-sm text-muted-foreground">{t("social.majorNetworks")}</p>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {MAJOR_PLATFORMS.map(providerCard)}
        </div>
        <p className="text-sm text-muted-foreground">{t("social.alsoAvailable")}</p>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {OTHER_PLATFORMS.map(providerCard)}
        </div>
      </section>

      <Dialog open={bluesky !== null} onOpenChange={(open) => !open && setBluesky(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("social.connectPlatform", { platform: "Bluesky" })}</DialogTitle>
            <DialogDescription>{ts("accounts.blueskyHelp")}</DialogDescription>
          </DialogHeader>
          {error ? <ErrorNote message={error} /> : null}
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel>{ts("accounts.blueskyHandle")}</FieldLabel>
              <Input
                value={bluesky?.identifier ?? ""}
                placeholder="you.bsky.social"
                onChange={(event) =>
                  setBluesky((c) => (c ? { ...c, identifier: event.target.value } : c))
                }
              />
            </Field>
            <Field>
              <FieldLabel>{ts("accounts.appPassword")}</FieldLabel>
              <Input
                type="password"
                autoComplete="off"
                value={bluesky?.appPassword ?? ""}
                onChange={(event) =>
                  setBluesky((c) => (c ? { ...c, appPassword: event.target.value } : c))
                }
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBluesky(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={!bluesky?.identifier.trim() || !bluesky.appPassword || connectBluesky.isPending}
              onClick={async () => {
                if (!bluesky) return;
                setError(null);
                try {
                  await connectBluesky.mutateAsync({
                    identifier: bluesky.identifier.trim(),
                    appPassword: bluesky.appPassword,
                  });
                  await refresh();
                  setBluesky(null);
                  toast.success(t("social.connectedToast", { name: "Bluesky" }));
                } catch (err) {
                  setError(readableError(err));
                }
              }}
            >
              {t("common.connect")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={manual !== null} onOpenChange={(open) => !open && setManual(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("social.connectPlatform", { platform: manual ? platformLabel(manual) : "" })}
            </DialogTitle>
            <DialogDescription>{t("social.connectDescription")}</DialogDescription>
          </DialogHeader>
          {error ? <ErrorNote message={error} /> : null}
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel>{t("social.accountId")}</FieldLabel>
              <Input
                value={manualFields.externalId}
                placeholder={t("social.accountIdHint")}
                onChange={(event) => setManualFields({ ...manualFields, externalId: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel>{t("social.displayName")}</FieldLabel>
              <Input
                value={manualFields.name}
                onChange={(event) => setManualFields({ ...manualFields, name: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel>{t("social.accessToken")}</FieldLabel>
              <Input
                type="password"
                autoComplete="off"
                value={manualFields.accessToken}
                onChange={(event) => setManualFields({ ...manualFields, accessToken: event.target.value })}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManual(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={
                !manualFields.externalId.trim() ||
                !manualFields.name.trim() ||
                !manualFields.accessToken ||
                connectManual.isPending
              }
              onClick={async () => {
                if (!manual) return;
                setError(null);
                try {
                  await connectManual.mutateAsync({
                    platform: manual,
                    externalId: manualFields.externalId.trim(),
                    name: manualFields.name.trim(),
                    accessToken: manualFields.accessToken,
                  });
                  await refresh();
                  toast.success(t("social.connectedToast", { name: platformLabel(manual) }));
                  setManual(null);
                } catch (err) {
                  setError(readableError(err));
                }
              }}
            >
              {t("common.connect")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ts("accounts.disconnectTitle", { name: removing?.name ?? "" })}</DialogTitle>
            <DialogDescription>{ts("accounts.disconnectBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={disconnect.isPending}
              onClick={async () => {
                if (!removing) return;
                setError(null);
                try {
                  await disconnect.mutateAsync(removing.id);
                  await refresh();
                  toast.success(t("social.accountDisconnected"));
                  setRemoving(null);
                } catch (err) {
                  setError(readableError(err));
                  setRemoving(null);
                }
              }}
            >
              {t("common.disconnect")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
