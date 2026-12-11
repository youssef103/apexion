"use client";

import { useTranslations } from "next-intl";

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
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import type { MarketingAdCampaign } from "@systemcraft/shared";
import {
  EllipsisIcon,
  Link2Icon,
  MegaphoneIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  RocketIcon,
  TrashIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { client, orpc } from "@/lib/orpc/client";
import { AdGrowthPanels } from "./ad-growth-panels";
import { useReadableError, ErrorNote } from "./marketing-shared";

const AD_PLATFORMS = [
  { platform: "meta", label: "Meta", logo: "meta" },
  { platform: "google", label: "Google", logo: "google" },
  { platform: "linkedin", label: "LinkedIn", logo: "linkedin" },
] as const;

type AdPlatform = (typeof AD_PLATFORMS)[number]["platform"];

const PLATFORM_LABELS: Record<AdPlatform, string> = {
  meta: "Meta",
  google: "Google",
  linkedin: "LinkedIn",
};

function formatNumber(value: number): string {
  return new Intl.NumberFormat().format(value);
}

function formatMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

function statusVariant(
  status: MarketingAdCampaign["status"],
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "active":
      return "default";
    case "paused":
      return "secondary";
    case "draft":
      return "outline";
    case "removed":
      return "destructive";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

export function AdManagerScreen() {
  const t = useTranslations("marketing");
  const cols = useTableColumns("marketing-ad-campaigns", [
    { id: "name", label: t("common.name"), locked: true },
    { id: "objective", label: t("common.objective") },
    { id: "status", label: t("common.status") },
    { id: "budget", label: t("common.budget") },
    { id: "impressions", label: t("common.impressions") },
    { id: "clicks", label: t("common.clicks") },
    { id: "spend", label: t("common.spend") },
  ]);
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [connectPlatform, setConnectPlatform] = useState<AdPlatform | null>(
    null,
  );
  const [connectFields, setConnectFields] = useState({
    externalId: "",
    name: "",
    accessToken: "",
    refreshToken: "",
  });
  const [campaignEditor, setCampaignEditor] = useState<
    MarketingAdCampaign | "new" | null
  >(null);
  const [campaignFields, setCampaignFields] = useState({
    accountId: "",
    name: "",
    objective: "",
    status: "draft" as "draft" | "active" | "paused",
    budget: "",
    currency: "USD",
  });

  const statusQuery = useSuspenseQuery(
    orpc.marketing.adManager.status.queryOptions({ input: {} }),
  );
  const accountsQuery = useSuspenseQuery(
    orpc.marketing.adManager.accounts.list.queryOptions({ input: {} }),
  );
  const campaignsQuery = useSuspenseQuery(
    orpc.marketing.adManager.campaigns.list.queryOptions({
      input: { page: 1, pageSize: 20 },
    }),
  );
  const credentialsQuery = useQuery(
    orpc.marketing.credentials.list.queryOptions({ input: {} }),
  );

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: orpc.marketing.adManager.key(),
    });
    await queryClient.invalidateQueries({
      queryKey: orpc.marketing.credentials.key(),
    });
  };

  const activate = useMutation({
    mutationFn: async () => {
      const [err, data] = await safe(client.marketing.adManager.activate({}));
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const connect = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.adManager.accounts.connect>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.adManager.accounts.connect(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const disconnect = useMutation({
    mutationFn: async (
      input: Parameters<
        typeof client.marketing.adManager.accounts.disconnect
      >[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.adManager.accounts.disconnect(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const createCampaign = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.adManager.campaigns.create>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.adManager.campaigns.create(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const updateCampaign = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.adManager.campaigns.update>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.adManager.campaigns.update(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const removeCampaign = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.adManager.campaigns.remove>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.adManager.campaigns.remove(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const syncCampaign = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.adManager.campaigns.sync>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.adManager.campaigns.sync(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const removeCredential = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.credentials.remove>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.credentials.remove(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const accounts = accountsQuery.data;
  const campaigns = campaignsQuery.data.items;
  const connectedAccounts = accounts.filter(
    (account) => account.status === "connected",
  );
  const adCredentials = (credentialsQuery.data ?? []).filter(
    (credential) => credential.kind === "ads",
  );

  function openConnect(platform: AdPlatform) {
    setError(null);
    setConnectPlatform(platform);
    setConnectFields({
      externalId: "",
      name: PLATFORM_LABELS[platform],
      accessToken: "",
      refreshToken: "",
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
        refreshToken: connectFields.refreshToken || undefined,
      });
      await refresh();
      setConnectPlatform(null);
      toast.success(
        t("ads.accountConnectedToast", {
          name: PLATFORM_LABELS[connectPlatform],
        }),
      );
    } catch (err) {
      setError(readableError(err));
    }
  }

  function openCampaignEditor(campaign: MarketingAdCampaign | "new") {
    setError(null);
    setCampaignFields(
      campaign === "new"
        ? {
            accountId: connectedAccounts[0]?.id ?? "",
            name: "",
            objective: "",
            status: "draft",
            budget: "",
            currency: "USD",
          }
        : {
            accountId: campaign.accountId,
            name: campaign.name,
            objective: campaign.objective,
            status:
              campaign.status === "paused"
                ? "paused"
                : campaign.status === "active"
                  ? "active"
                  : "draft",
            budget: campaign.budget === null ? "" : String(campaign.budget),
            currency: campaign.currency,
          },
    );
    setCampaignEditor(campaign);
  }

  async function saveCampaign() {
    if (!campaignEditor) return;
    setError(null);
    const budget = campaignFields.budget.trim();
    try {
      if (campaignEditor === "new") {
        await createCampaign.mutateAsync({
          accountId: campaignFields.accountId,
          name: campaignFields.name.trim(),
          objective: campaignFields.objective.trim(),
          status: campaignFields.status,
          budget: budget ? Number(budget) : null,
          currency: campaignFields.currency.trim(),
        });
      } else {
        await updateCampaign.mutateAsync({
          id: campaignEditor.id,
          accountId: campaignFields.accountId,
          name: campaignFields.name.trim(),
          objective: campaignFields.objective.trim(),
          status: campaignFields.status,
          budget: budget ? Number(budget) : null,
          currency: campaignFields.currency.trim(),
        });
      }
      await refresh();
      setCampaignEditor(null);
      toast.success(t("emails.campaignSaved"));
    } catch (err) {
      setError(readableError(err));
    }
  }

  async function syncCampaignStats(campaign: MarketingAdCampaign) {
    setError(null);
    if (adCredentials.length === 0) {
      setError(t("ads.noCredentials"));
      return;
    }
    if (!campaign.providerCampaignId) {
      setError(t("ads.notLinked"));
      return;
    }
    try {
      const result = await syncCampaign.mutateAsync({ id: campaign.id });
      await refresh();
      if (result.lastError) {
        setError(result.lastError);
        toast.error(t("ads.statsFailed"));
      } else {
        toast.success(t("emails.statsRefreshed"));
      }
    } catch (err) {
      setError(readableError(err));
    }
  }

  if (!statusQuery.data.activated) {
    return (
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 lg:px-6 lg:py-10">
        {error ? <ErrorNote message={error} /> : null}
        <div className="flex max-w-2xl flex-col gap-3">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("ads.heading")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("ads.subtitle")} {t("ads.noCampaignsDescription")}
          </p>
          <Button
            className="mt-2 w-fit"
            disabled={activate.isPending}
            onClick={async () => {
              setError(null);
              try {
                await activate.mutateAsync();
                await refresh();
                toast.success(t("ads.activated"));
              } catch (err) {
                setError(readableError(err));
              }
            }}
          >
            {activate.isPending ? (
              <RefreshCwIcon className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <RocketIcon className="size-4" />
            )}
            {t("ads.activate")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      {error ? <ErrorNote message={error} /> : null}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("ads.heading")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("ads.subtitle")}</p>
        </div>
        <Button
          size="sm"
          disabled={connectedAccounts.length === 0}
          onClick={() => openCampaignEditor("new")}
        >
          <PlusIcon className="size-4" /> {t("ads.newCampaign")}
        </Button>
      </div>

      {credentialsQuery.isSuccess && adCredentials.length === 0 ? (
        <ErrorNote message={t("ads.noCredentialsSync")} />
      ) : null}
      {credentialsQuery.isError ? (
        <ErrorNote message={readableError(credentialsQuery.error)} />
      ) : null}

      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {t("ads.connectAccounts")}
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {AD_PLATFORMS.map(({ platform, label, logo }) => {
            const account = accounts.find(
              (item) =>
                item.platform === platform && item.status === "connected",
            );
            return (
              <Card key={platform} className="flex items-center gap-3 p-4">
                <span className="flex size-10 items-center justify-center rounded-lg bg-muted">
                  <ProviderLogo provider={logo} size={22} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{label}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {account ? account.name : t("common.notConnected")}
                  </p>
                </div>
                {account ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      setError(null);
                      try {
                        await disconnect.mutateAsync({ id: account.id });
                        await refresh();
                        toast.success(
                          t("social.disconnectToast", { name: label }),
                        );
                      } catch (err) {
                        setError(readableError(err));
                      }
                    }}
                  >
                    {t("common.disconnect")}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openConnect(platform)}
                  >
                    <PlusIcon className="size-4" /> {t("common.connect")}
                  </Button>
                )}
              </Card>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">
            {t("emails.tabCampaigns")}
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">
              {t("common.totalCount", { count: campaignsQuery.data.total })}
            </span>
            <ManageFieldsButton manager={cols.managerProps} />
          </div>
        </div>
        {campaigns.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MegaphoneIcon />
              </EmptyMedia>
              <EmptyTitle>{t("ads.noCampaigns")}</EmptyTitle>
              <EmptyDescription>
                {t("ads.noCampaignsDescription")}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                size="sm"
                disabled={connectedAccounts.length === 0}
                onClick={() => openCampaignEditor("new")}
              >
                <PlusIcon className="size-4" /> {t("ads.newCampaign")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <Card className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {cols.isVisible("name") && (
                      <TableHead>{t("common.name")}</TableHead>
                    )}
                    {cols.isVisible("objective") && (
                      <TableHead>{t("common.objective")}</TableHead>
                    )}
                    {cols.isVisible("status") && (
                      <TableHead>{t("common.status")}</TableHead>
                    )}
                    {cols.isVisible("budget") && (
                      <TableHead>{t("common.budget")}</TableHead>
                    )}
                    {cols.isVisible("impressions") && (
                      <TableHead>{t("common.impressions")}</TableHead>
                    )}
                    {cols.isVisible("clicks") && (
                      <TableHead>{t("common.clicks")}</TableHead>
                    )}
                    {cols.isVisible("spend") && (
                      <TableHead>{t("common.spend")}</TableHead>
                    )}
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {campaigns.map((campaign) => (
                    <TableRow key={campaign.id}>
                      {cols.isVisible("name") && (
                        <TableCell className="font-medium">
                          {campaign.name}
                          {campaign.lastError ? (
                            <p
                              className="mt-1 max-w-56 truncate text-xs text-destructive"
                              title={campaign.lastError}
                            >
                              {campaign.lastError}
                            </p>
                          ) : null}
                        </TableCell>
                      )}
                      {cols.isVisible("objective") && (
                        <TableCell className="text-sm text-muted-foreground">
                          {campaign.objective}
                        </TableCell>
                      )}
                      {cols.isVisible("status") && (
                        <TableCell>
                          <Badge
                            variant={statusVariant(campaign.status)}
                            className="capitalize"
                          >
                            {t(`ads.campaignStatus.${campaign.status}`)}
                          </Badge>
                        </TableCell>
                      )}
                      {cols.isVisible("budget") && (
                        <TableCell className="tabular-nums">
                          {campaign.budget === null
                            ? "—"
                            : formatMoney(campaign.budget, campaign.currency)}
                        </TableCell>
                      )}
                      {cols.isVisible("impressions") && (
                        <TableCell className="tabular-nums">
                          {formatNumber(campaign.stats?.impressions ?? 0)}
                        </TableCell>
                      )}
                      {cols.isVisible("clicks") && (
                        <TableCell className="tabular-nums">
                          {formatNumber(campaign.stats?.clicks ?? 0)}
                        </TableCell>
                      )}
                      {cols.isVisible("spend") && (
                        <TableCell className="tabular-nums">
                          {formatMoney(
                            campaign.stats?.spend ?? 0,
                            campaign.currency,
                          )}
                        </TableCell>
                      )}
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Actions for ${campaign.name}`}
                              />
                            }
                          >
                            <EllipsisIcon className="size-4" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              disabled={
                                !campaign.providerCampaignId ||
                                adCredentials.length === 0
                              }
                              onSelect={() => void syncCampaignStats(campaign)}
                            >
                              <RefreshCwIcon className="size-4" />{" "}
                              {t("ads.syncStats")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => openCampaignEditor(campaign)}
                            >
                              <PencilIcon className="size-4" />{" "}
                              {t("common.edit")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive"
                              onSelect={async () => {
                                setError(null);
                                try {
                                  await removeCampaign.mutateAsync({
                                    id: campaign.id,
                                  });
                                  await refresh();
                                  toast.success(t("emails.campaignDeleted"));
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
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}
      </div>

      <Card className="flex flex-col gap-2 p-5">
        <div>
          <h3 className="text-sm font-semibold">
            {t("ads.providerCredentials")}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t("ads.providerCredentialsDescription")}
          </p>
        </div>
        {credentialsQuery.isLoading ? (
          <Skeleton className="h-9 w-full" />
        ) : credentialsQuery.isError ? (
          <ErrorNote message={readableError(credentialsQuery.error)} />
        ) : (credentialsQuery.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("ads.noProviderCredentials")}
          </p>
        ) : (
          (credentialsQuery.data ?? []).map((credential) => (
            <div
              key={credential.id}
              className="flex items-center gap-3 border-t py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">
                  {credential.accountLabel ?? credential.provider}
                </p>
                <p className="text-xs text-muted-foreground">
                  {credential.provider} · {credential.kind}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={async () => {
                  setError(null);
                  try {
                    await removeCredential.mutateAsync({ id: credential.id });
                    await refresh();
                    toast.success(t("ads.credentialRemoved"));
                  } catch (err) {
                    setError(readableError(err));
                  }
                }}
              >
                {t("common.remove")}
              </Button>
            </div>
          ))
        )}
      </Card>

      <Dialog
        open={connectPlatform !== null}
        onOpenChange={(open) => !open && setConnectPlatform(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Connect{" "}
              {connectPlatform
                ? PLATFORM_LABELS[connectPlatform]
                : t("social.connectAccountFallback")}
            </DialogTitle>
            <DialogDescription>{t("ads.connectDescription")}</DialogDescription>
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
            <Field>
              <FieldLabel>{t("ads.refreshToken")}</FieldLabel>
              <Input
                type="password"
                value={connectFields.refreshToken}
                onChange={(event) =>
                  setConnectFields({
                    ...connectFields,
                    refreshToken: event.target.value,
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
                <RefreshCwIcon className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <Link2Icon className="size-4" />
              )}
              Connect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={campaignEditor !== null}
        onOpenChange={(open) => !open && setCampaignEditor(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {campaignEditor === "new"
                ? t("ads.newAdCampaign")
                : t("ads.editAdCampaign")}
            </DialogTitle>
            <DialogDescription>{t("ads.campaignBasics")}</DialogDescription>
          </DialogHeader>
          {error ? <ErrorNote message={error} /> : null}
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel>{t("ads.adAccount")}</FieldLabel>
              {credentialsQuery.isLoading ? (
                <Skeleton className="h-9 w-full" />
              ) : connectedAccounts.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t("ads.connectFirst")}
                </p>
              ) : (
                <Select
                  value={campaignFields.accountId}
                  onValueChange={(value) =>
                    setCampaignFields({
                      ...campaignFields,
                      accountId: value ?? "",
                    })
                  }
                >
                  <SelectTrigger
                    className="w-full"
                    aria-label={t("ads.adAccount")}
                  >
                    <SelectValue placeholder={t("social.selectAccount")} />
                  </SelectTrigger>
                  <SelectContent>
                    {connectedAccounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        <span className="flex items-center gap-2">
                          <ProviderLogo provider={account.platform} size={16} />
                          {account.name} ·{" "}
                          {t(`ads.platform.${account.platform}`)}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field>
              <FieldLabel>{t("common.name")}</FieldLabel>
              <Input
                value={campaignFields.name}
                onChange={(event) =>
                  setCampaignFields({
                    ...campaignFields,
                    name: event.target.value,
                  })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("common.objective")}</FieldLabel>
              <Input
                value={campaignFields.objective}
                onChange={(event) =>
                  setCampaignFields({
                    ...campaignFields,
                    objective: event.target.value,
                  })
                }
                placeholder={t("ads.objectiveExample")}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel>{t("common.status")}</FieldLabel>
                <Select
                  value={campaignFields.status}
                  items={[
                    { value: "draft", label: t("common.draft") },
                    { value: "active", label: t("common.active") },
                    { value: "paused", label: t("common.paused") },
                  ]}
                  onValueChange={(value) =>
                    value &&
                    setCampaignFields({
                      ...campaignFields,
                      status: value as "draft" | "active" | "paused",
                    })
                  }
                >
                  <SelectTrigger
                    className="w-full"
                    aria-label={t("common.status")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">{t("common.draft")}</SelectItem>
                    <SelectItem value="active">{t("common.active")}</SelectItem>
                    <SelectItem value="paused">{t("common.paused")}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>{t("common.budget")}</FieldLabel>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={campaignFields.budget}
                  onChange={(event) =>
                    setCampaignFields({
                      ...campaignFields,
                      budget: event.target.value,
                    })
                  }
                />
              </Field>
              <Field>
                <FieldLabel>{t("common.currency")}</FieldLabel>
                <Input
                  value={campaignFields.currency}
                  maxLength={8}
                  onChange={(event) =>
                    setCampaignFields({
                      ...campaignFields,
                      currency: event.target.value,
                    })
                  }
                />
              </Field>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCampaignEditor(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={
                !campaignFields.accountId ||
                !campaignFields.name.trim() ||
                !campaignFields.objective.trim() ||
                createCampaign.isPending ||
                updateCampaign.isPending
              }
              onClick={() => void saveCampaign()}
            >
              {t("emails.saveCampaign")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AdGrowthPanels />
    </div>
  );
}
