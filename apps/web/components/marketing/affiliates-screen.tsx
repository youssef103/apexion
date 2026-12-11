"use client";

import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyDescription,
  EmptyHeader,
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { CopyIcon, PlusIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { client, orpc } from "@/lib/orpc/client";
import { ErrorNote, useConfirm, useMoney } from "./marketing-shared";

type Translate = ReturnType<typeof useTranslations>;

function useReadableError() {
  const t = useTranslations("growth.affiliates");
  return (error: unknown): string =>
    error instanceof Error && error.message ? error.message : t("common.error");
}

function ListState({
  loading,
  error,
  empty,
  emptyTitle,
  emptyHint,
  children,
}: {
  loading: boolean;
  error: unknown;
  empty: boolean;
  emptyTitle: string;
  emptyHint: string;
  children: ReactNode;
}) {
  const readable = useReadableError();
  if (loading) return <Skeleton className="h-32 w-full" />;
  if (error) return <ErrorNote message={readable(error)} />;
  if (empty) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{emptyTitle}</EmptyTitle>
          <EmptyDescription>{emptyHint}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <>{children}</>;
}

function stateVariant(
  state: string,
): "default" | "secondary" | "destructive" | "outline" {
  if (state === "approved" || state === "paid" || state === "active")
    return "default";
  if (state === "reversed" || state === "cancelled" || state === "banned") {
    return "destructive";
  }
  if (state === "pending" || state === "draft") return "outline";
  return "secondary";
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({
      queryKey: orpc.marketing.affiliates.key(),
    });
}

// ---------------------------------------------------------------------------

function Overview({ t }: { t: Translate }) {
  const money = useMoney();
  const overview = useQuery(
    orpc.marketing.affiliates.overview.queryOptions({ input: {} }),
  );
  if (overview.isLoading) return <Skeleton className="h-24 w-full" />;
  if (overview.error) {
    return <ErrorNote message={(overview.error as Error).message} />;
  }
  const data = overview.data;
  if (!data) return null;
  const stats: Array<[string, string]> = [
    [t("overview.campaigns"), String(data.activeCampaigns)],
    [t("overview.affiliates"), String(data.affiliates)],
    [t("overview.clicks"), String(data.clicks)],
    [t("overview.conversions"), String(data.conversions)],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map(([label, value]) => (
        <Card key={label} className="p-4">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-2xl font-semibold tabular-nums">{value}</p>
        </Card>
      ))}
      {data.totals.map((total) => (
        <Card key={total.currency} className="p-4 sm:col-span-2 lg:col-span-4">
          <p className="text-xs text-muted-foreground">
            {t("overview.money", { currency: total.currency })}
          </p>
          <p className="mt-1 text-sm tabular-nums">
            {t("overview.pending")}: {money(total.pendingMinor, total.currency)}{" "}
            · {t("overview.balance")}:{" "}
            {money(total.balanceMinor, total.currency)} · {t("overview.paid")}:{" "}
            {money(total.paidMinor, total.currency)}
          </p>
        </Card>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

function CampaignsTab({ t }: { t: Translate }) {
  const cols = useTableColumns("marketing-affiliate-campaigns", [
    { id: "name", label: t("campaigns.name"), locked: true },
    { id: "commission", label: t("campaigns.commission") },
    { id: "hold", label: t("campaigns.hold") },
    { id: "cookie", label: t("campaigns.cookie") },
    { id: "affiliates", label: t("campaigns.affiliates") },
  ]);
  const money = useMoney();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const readable = useReadableError();
  const invalidate = useInvalidate();
  const list = useQuery(
    orpc.marketing.affiliates.campaigns.list.queryOptions({ input: {} }),
  );
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<"percent" | "fixed">("percent");
  const [value, setValue] = useState("10");
  const [holdDays, setHoldDays] = useState("30");
  const [cookieDays, setCookieDays] = useState("30");
  const [currency, setCurrency] = useState("USD");

  const create = useMutation({
    mutationFn: async () => {
      const amount = Number(value);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error(t("campaigns.valueInvalid"));
      }
      const [err, data] = await safe(
        client.marketing.affiliates.campaigns.create({
          name,
          currency,
          holdDays: Number(holdDays),
          cookieDays: Number(cookieDays),
          rules: [
            {
              type,
              value: Math.round(amount * (type === "percent" ? 100 : 100)),
              tier: 1,
              recurringMonths: 0,
            },
          ],
        }),
      );
      if (err) throw err;
      return data;
    },
    onSuccess: async () => {
      setOpen(false);
      setName("");
      setError(null);
      await invalidate();
      toast.success(t("campaigns.created"));
    },
    onError: (err) => setError(readable(err)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const [err] = await safe(
        client.marketing.affiliates.campaigns.remove({ id }),
      );
      if (err) throw err;
    },
    onSuccess: invalidate,
    onError: (err) => toast.error(readable(err)),
  });

  const campaigns = list.data ?? [];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2">
        <ManageFieldsButton manager={cols.managerProps} />
        <Button onClick={() => setOpen(true)}>
          <PlusIcon /> {t("campaigns.new")}
        </Button>
      </div>
      <ListState
        loading={list.isLoading}
        error={list.error}
        empty={campaigns.length === 0}
        emptyTitle={t("campaigns.emptyTitle")}
        emptyHint={t("campaigns.emptyHint")}
      >
        <Table>
          <TableHeader>
            <TableRow>
              {cols.isVisible("name") && (
                <TableHead>{t("campaigns.name")}</TableHead>
              )}
              {cols.isVisible("commission") && (
                <TableHead>{t("campaigns.commission")}</TableHead>
              )}
              {cols.isVisible("hold") && (
                <TableHead>{t("campaigns.hold")}</TableHead>
              )}
              {cols.isVisible("cookie") && (
                <TableHead>{t("campaigns.cookie")}</TableHead>
              )}
              {cols.isVisible("affiliates") && (
                <TableHead>{t("campaigns.affiliates")}</TableHead>
              )}
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {campaigns.map((campaign) => (
              <TableRow key={campaign.id}>
                {cols.isVisible("name") && (
                  <TableCell>
                    <span className="font-medium">{campaign.name}</span>{" "}
                    <Badge variant={stateVariant(campaign.status)}>
                      {t(`states.${campaign.status}`)}
                    </Badge>
                  </TableCell>
                )}
                {cols.isVisible("commission") && (
                  <TableCell>
                    {campaign.rules
                      .map((rule) =>
                        rule.type === "percent"
                          ? `${rule.value / 100}%`
                          : money(rule.value, campaign.currency),
                      )
                      .join(", ")}
                  </TableCell>
                )}
                {cols.isVisible("hold") && (
                  <TableCell>
                    {t("common.days", { n: campaign.holdDays })}
                  </TableCell>
                )}
                {cols.isVisible("cookie") && (
                  <TableCell>
                    {t("common.days", { n: campaign.cookieDays })}
                  </TableCell>
                )}
                {cols.isVisible("affiliates") && (
                  <TableCell>{campaign.affiliateCount}</TableCell>
                )}
                <TableCell className="text-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={remove.isPending}
                    onClick={async () => {
                      if (await confirm({ name: campaign.name }))
                        remove.mutate(campaign.id);
                    }}
                  >
                    {t("common.delete")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ListState>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("campaigns.new")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {error ? <ErrorNote message={error} /> : null}
            <Field>
              <FieldLabel>{t("campaigns.name")}</FieldLabel>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>{t("campaigns.type")}</FieldLabel>
                <Select
                  value={type}
                  onValueChange={(v) => {
                    if (v === "percent" || v === "fixed") setType(v);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percent">
                      {t("campaigns.percent")}
                    </SelectItem>
                    <SelectItem value="fixed">
                      {t("campaigns.fixed")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>
                  {type === "percent"
                    ? t("campaigns.percentValue")
                    : t("campaigns.fixedValue")}
                </FieldLabel>
                <Input
                  inputMode="decimal"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>{t("campaigns.hold")}</FieldLabel>
                <Input
                  inputMode="numeric"
                  value={holdDays}
                  onChange={(e) => setHoldDays(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>{t("campaigns.cookie")}</FieldLabel>
                <Input
                  inputMode="numeric"
                  value={cookieDays}
                  onChange={(e) => setCookieDays(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>{t("campaigns.currency")}</FieldLabel>
                <Input
                  value={currency}
                  maxLength={3}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                />
              </Field>
            </div>
          </div>
          <DialogFooter>
            <Button
              disabled={!name.trim() || create.isPending}
              onClick={() => create.mutate()}
            >
              {t("common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}

// ---------------------------------------------------------------------------

type Balance = {
  currency: string;
  pendingMinor: number;
  balanceMinor: number;
  paidMinor: number;
};

/** One line per currency; amounts in different currencies are never added up. */
function PerCurrency({
  balances,
  pick,
  fallbackCurrency,
  money,
}: {
  balances: Balance[];
  pick: (balance: Balance) => number;
  fallbackCurrency: string;
  money: (minor: number, currency: string) => string;
}) {
  if (balances.length === 0) return <>{money(0, fallbackCurrency)}</>;
  return (
    <ul className="space-y-0.5">
      {balances.map((balance) => (
        <li key={balance.currency}>{money(pick(balance), balance.currency)}</li>
      ))}
    </ul>
  );
}

function AffiliatesTab({ t }: { t: Translate }) {
  const cols = useTableColumns("marketing-affiliates", [
    { id: "name", label: t("affiliates.name"), locked: true },
    { id: "code", label: t("affiliates.code") },
    { id: "clicks", label: t("affiliates.clicks") },
    { id: "conversions", label: t("affiliates.conversions") },
    { id: "pending", label: t("affiliates.pending") },
    { id: "balance", label: t("affiliates.balance") },
  ]);
  const money = useMoney();
  const readable = useReadableError();
  const invalidate = useInvalidate();
  const list = useQuery(
    orpc.marketing.affiliates.affiliates.list.queryOptions({ input: {} }),
  );
  const campaigns = useQuery(
    orpc.marketing.affiliates.campaigns.list.queryOptions({ input: {} }),
  );
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [campaignId, setCampaignId] = useState("");
  // Affiliates carry no currency of their own: use their first campaign's.
  const currencyFor = (campaignIds: string[]) =>
    (campaigns.data ?? []).find((c) => campaignIds.includes(c.id))?.currency ??
    campaigns.data?.[0]?.currency ??
    "USD";

  const create = useMutation({
    mutationFn: async () => {
      const [err, data] = await safe(
        client.marketing.affiliates.affiliates.create({
          name,
          email,
          campaignIds: campaignId ? [campaignId] : [],
        }),
      );
      if (err) throw err;
      return data;
    },
    onSuccess: async () => {
      setOpen(false);
      setName("");
      setEmail("");
      setError(null);
      await invalidate();
      toast.success(t("affiliates.created"));
    },
    onError: (err) => setError(readable(err)),
  });
  const setStatus = useMutation({
    mutationFn: async (input: {
      id: string;
      status: "active" | "suspended";
    }) => {
      const [err] = await safe(
        client.marketing.affiliates.affiliates.update(input),
      );
      if (err) throw err;
    },
    onSuccess: invalidate,
    onError: (err) => toast.error(readable(err)),
  });

  const affiliates = list.data ?? [];
  // The link names its campaign (`am_cid`), so the click is credited to that
  // campaign rather than whichever one happens to be live.
  const copyLink = async (
    workspaceId: string,
    code: string,
    campaign: string | null,
  ) => {
    const params = new URLSearchParams({ ws: workspaceId, am_id: code });
    if (campaign) params.set("am_cid", campaign);
    const link = `${window.location.origin}/api/marketing/affiliate-click?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("affiliates.linkCopied"));
    } catch {
      toast.error(t("common.error"));
    }
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2">
        <ManageFieldsButton manager={cols.managerProps} />
        <Button onClick={() => setOpen(true)}>
          <PlusIcon /> {t("affiliates.new")}
        </Button>
      </div>
      <ListState
        loading={list.isLoading}
        error={list.error}
        empty={affiliates.length === 0}
        emptyTitle={t("affiliates.emptyTitle")}
        emptyHint={t("affiliates.emptyHint")}
      >
        <Table>
          <TableHeader>
            <TableRow>
              {cols.isVisible("name") && (
                <TableHead>{t("affiliates.name")}</TableHead>
              )}
              {cols.isVisible("code") && (
                <TableHead>{t("affiliates.code")}</TableHead>
              )}
              {cols.isVisible("clicks") && (
                <TableHead>{t("affiliates.clicks")}</TableHead>
              )}
              {cols.isVisible("conversions") && (
                <TableHead>{t("affiliates.conversions")}</TableHead>
              )}
              {cols.isVisible("pending") && (
                <TableHead>{t("affiliates.pending")}</TableHead>
              )}
              {cols.isVisible("balance") && (
                <TableHead>{t("affiliates.balance")}</TableHead>
              )}
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {affiliates.map((affiliate) => (
              <TableRow key={affiliate.id}>
                {cols.isVisible("name") && (
                  <TableCell>
                    <div className="font-medium">{affiliate.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {affiliate.email}
                    </div>
                  </TableCell>
                )}
                {cols.isVisible("code") && (
                  <TableCell>
                    <Badge variant={stateVariant(affiliate.status)}>
                      {t(`states.${affiliate.status}`)}
                    </Badge>{" "}
                    <code>{affiliate.code}</code>
                  </TableCell>
                )}
                {cols.isVisible("clicks") && (
                  <TableCell>{affiliate.clicks}</TableCell>
                )}
                {cols.isVisible("conversions") && (
                  <TableCell>{affiliate.conversions}</TableCell>
                )}
                {cols.isVisible("pending") && (
                  <TableCell className="tabular-nums">
                    <PerCurrency
                      balances={affiliate.balances}
                      pick={(b) => b.pendingMinor}
                      fallbackCurrency={currencyFor(affiliate.campaignIds)}
                      money={money}
                    />
                  </TableCell>
                )}
                {cols.isVisible("balance") && (
                  <TableCell className="tabular-nums">
                    <PerCurrency
                      balances={affiliate.balances}
                      pick={(b) => b.balanceMinor}
                      fallbackCurrency={currencyFor(affiliate.campaignIds)}
                      money={money}
                    />
                  </TableCell>
                )}
                <TableCell className="space-x-1 text-end">
                  {(() => {
                    const enrolled = (campaigns.data ?? []).filter((c) =>
                      affiliate.campaignIds.includes(c.id),
                    );
                    if (enrolled.length <= 1) {
                      return (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={t("affiliates.copyLink")}
                          onClick={() =>
                            copyLink(
                              affiliate.workspaceId,
                              affiliate.code,
                              enrolled[0]?.id ?? null,
                            )
                          }
                        >
                          <CopyIcon />
                        </Button>
                      );
                    }
                    return (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={t("affiliates.copyLink")}
                            />
                          }
                        >
                          <CopyIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {enrolled.map((campaign) => (
                            <DropdownMenuItem
                              key={campaign.id}
                              onSelect={() =>
                                void copyLink(
                                  affiliate.workspaceId,
                                  affiliate.code,
                                  campaign.id,
                                )
                              }
                            >
                              {t("affiliates.copyLinkFor", {
                                campaign: campaign.name,
                              })}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    );
                  })()}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={setStatus.isPending}
                    onClick={() =>
                      setStatus.mutate({
                        id: affiliate.id,
                        status:
                          affiliate.status === "active"
                            ? "suspended"
                            : "active",
                      })
                    }
                  >
                    {affiliate.status === "active"
                      ? t("affiliates.suspend")
                      : t("affiliates.activate")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ListState>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("affiliates.new")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {error ? <ErrorNote message={error} /> : null}
            <Field>
              <FieldLabel>{t("affiliates.name")}</FieldLabel>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>{t("affiliates.email")}</FieldLabel>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>{t("affiliates.campaign")}</FieldLabel>
              <Select
                value={campaignId}
                onValueChange={(value) =>
                  value !== null && setCampaignId(value)
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("affiliates.noCampaign")}>
                    {
                      (campaigns.data ?? []).find((c) => c.id === campaignId)
                        ?.name
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(campaigns.data ?? []).map((campaign) => (
                    <SelectItem key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <DialogFooter>
            <Button
              disabled={!name.trim() || !email.trim() || create.isPending}
              onClick={() => create.mutate()}
            >
              {t("common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ConversionsTab({ t }: { t: Translate }) {
  const cols = useTableColumns("marketing-affiliate-conversions", [
    { id: "order", label: t("conversions.order"), locked: true },
    { id: "affiliate", label: t("conversions.affiliate") },
    { id: "amount", label: t("conversions.amount") },
    { id: "commission", label: t("conversions.commission") },
    { id: "state", label: t("conversions.state") },
  ]);
  const money = useMoney();
  const readable = useReadableError();
  const invalidate = useInvalidate();
  const list = useQuery(
    orpc.marketing.affiliates.conversions.list.queryOptions({
      input: { limit: 100 },
    }),
  );
  const campaigns = useQuery(
    orpc.marketing.affiliates.campaigns.list.queryOptions({ input: {} }),
  );
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const campaignCurrency = (campaigns.data ?? []).find(
    (c) => c.id === campaignId,
  )?.currency;
  const [orderRef, setOrderRef] = useState("");
  const [amount, setAmount] = useState("");

  const record = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!Number.isFinite(value) || value <= 0) {
        throw new Error(t("conversions.amountInvalid"));
      }
      const [err, data] = await safe(
        client.marketing.affiliates.conversions.record({
          affiliateCode: code,
          campaignId,
          orderRef,
          amountMinor: Math.round(value * 100),
          // The server prices the conversion in the campaign's currency.
          ...(campaignCurrency ? { currency: campaignCurrency } : {}),
        }),
      );
      if (err) throw err;
      return data;
    },
    onSuccess: async () => {
      setOpen(false);
      setCode("");
      setOrderRef("");
      setAmount("");
      setError(null);
      await invalidate();
      toast.success(t("conversions.recorded"));
    },
    onError: (err) => setError(readable(err)),
  });
  const act = useMutation({
    mutationFn: async (input: {
      id: string;
      action: "approve" | "reverse";
    }) => {
      const [err] = await safe(
        input.action === "approve"
          ? client.marketing.affiliates.conversions.approve({ id: input.id })
          : client.marketing.affiliates.conversions.reverse({ id: input.id }),
      );
      if (err) throw err;
    },
    onSuccess: invalidate,
    onError: (err) => toast.error(readable(err)),
  });

  const rows = list.data ?? [];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2">
        <ManageFieldsButton manager={cols.managerProps} />
        <Button onClick={() => setOpen(true)}>
          <PlusIcon /> {t("conversions.record")}
        </Button>
      </div>
      <ListState
        loading={list.isLoading}
        error={list.error}
        empty={rows.length === 0}
        emptyTitle={t("conversions.emptyTitle")}
        emptyHint={t("conversions.emptyHint")}
      >
        <Table>
          <TableHeader>
            <TableRow>
              {cols.isVisible("order") && (
                <TableHead>{t("conversions.order")}</TableHead>
              )}
              {cols.isVisible("affiliate") && (
                <TableHead>{t("conversions.affiliate")}</TableHead>
              )}
              {cols.isVisible("amount") && (
                <TableHead>{t("conversions.amount")}</TableHead>
              )}
              {cols.isVisible("commission") && (
                <TableHead>{t("conversions.commission")}</TableHead>
              )}
              {cols.isVisible("state") && (
                <TableHead>{t("conversions.state")}</TableHead>
              )}
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                {cols.isVisible("order") && (
                  <TableCell>{row.orderRef}</TableCell>
                )}
                {cols.isVisible("affiliate") && (
                  <TableCell>{row.affiliateName}</TableCell>
                )}
                {cols.isVisible("amount") && (
                  <TableCell className="tabular-nums">
                    {money(row.amountMinor, row.currency)}
                  </TableCell>
                )}
                {cols.isVisible("commission") && (
                  <TableCell className="tabular-nums">
                    {money(row.commissionMinor, row.currency)}
                  </TableCell>
                )}
                {cols.isVisible("state") && (
                  <TableCell>
                    <Badge variant={stateVariant(row.state)}>
                      {t(`states.${row.state}`)}
                    </Badge>
                  </TableCell>
                )}
                <TableCell className="space-x-1 text-end">
                  {row.state === "pending" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={act.isPending}
                      onClick={() =>
                        act.mutate({ id: row.id, action: "approve" })
                      }
                    >
                      {t("conversions.approve")}
                    </Button>
                  ) : null}
                  {row.state === "pending" || row.state === "approved" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={act.isPending}
                      onClick={() =>
                        act.mutate({ id: row.id, action: "reverse" })
                      }
                    >
                      {t("conversions.reverse")}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ListState>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("conversions.record")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {error ? <ErrorNote message={error} /> : null}
            <Field>
              <FieldLabel>{t("affiliates.code")}</FieldLabel>
              <Input value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>{t("affiliates.campaign")}</FieldLabel>
              <Select
                value={campaignId}
                onValueChange={(value) =>
                  value !== null && setCampaignId(value)
                }
              >
                <SelectTrigger>
                  <SelectValue>
                    {
                      (campaigns.data ?? []).find((c) => c.id === campaignId)
                        ?.name
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(campaigns.data ?? []).map((campaign) => (
                    <SelectItem key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("conversions.order")}</FieldLabel>
              <Input
                value={orderRef}
                onChange={(e) => setOrderRef(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>{t("conversions.amount")}</FieldLabel>
              <Input
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button
              disabled={
                !code.trim() ||
                !campaignId ||
                !orderRef.trim() ||
                record.isPending
              }
              onClick={() => record.mutate()}
            >
              {t("common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------

function PayoutsTab({ t }: { t: Translate }) {
  const cols = useTableColumns("marketing-affiliate-payouts", [
    { id: "created", label: t("payouts.created"), locked: true },
    { id: "items", label: t("payouts.items") },
    { id: "total", label: t("payouts.total") },
    { id: "state", label: t("conversions.state") },
  ]);
  const money = useMoney();
  const locale = useLocale();
  const readable = useReadableError();
  const invalidate = useInvalidate();
  const payouts = useQuery(
    orpc.marketing.affiliates.payouts.list.queryOptions({ input: {} }),
  );
  const ledger = useQuery(
    orpc.marketing.affiliates.ledger.list.queryOptions({
      input: { limit: 50 },
    }),
  );
  const campaignsQuery = useQuery(
    orpc.marketing.affiliates.campaigns.list.queryOptions({ input: {} }),
  );
  const currencies = [
    ...new Set(
      (campaignsQuery.data ?? []).map((campaign) => campaign.currency),
    ),
  ];
  const [chosenCurrency, setChosenCurrency] = useState<string | null>(null);
  const payoutCurrency =
    chosenCurrency && currencies.includes(chosenCurrency)
      ? chosenCurrency
      : (currencies[0] ?? "USD");
  const create = useMutation({
    mutationFn: async () => {
      const [err, data] = await safe(
        client.marketing.affiliates.payouts.create({
          currency: payoutCurrency,
          minimumMinor: 1000,
        }),
      );
      if (err) throw err;
      return data;
    },
    onSuccess: async () => {
      await invalidate();
      toast.success(t("payouts.created"));
    },
    onError: (err) => toast.error(readable(err)),
  });
  const act = useMutation({
    mutationFn: async (input: {
      id: string;
      action: "approve" | "markPaid" | "cancel";
    }) => {
      const api = client.marketing.affiliates.payouts;
      const [err] = await safe(api[input.action]({ id: input.id }));
      if (err) throw err;
    },
    onSuccess: invalidate,
    onError: (err) => toast.error(readable(err)),
  });

  const ledgerCols = useTableColumns("marketing-affiliate-ledger", [
    { id: "created", label: t("payouts.created"), locked: true },
    { id: "affiliate", label: t("conversions.affiliate") },
    { id: "kind", label: t("payouts.kind") },
    { id: "amount", label: t("conversions.amount") },
  ]);
  const batches = payouts.data ?? [];
  const entries = ledger.data ?? [];
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{t("payouts.manualNote")}</p>
      <div className="flex items-center justify-end gap-2">
        {currencies.length > 1 ? (
          <Select
            value={payoutCurrency}
            onValueChange={(value) => value && setChosenCurrency(value)}
          >
            <SelectTrigger
              className="w-28"
              aria-label={t("campaigns.currency")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currencies.map((code) => (
                <SelectItem key={code} value={code}>
                  {code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <ManageFieldsButton manager={cols.managerProps} />
        <Button disabled={create.isPending} onClick={() => create.mutate()}>
          <PlusIcon /> {t("payouts.new")}
        </Button>
      </div>
      <ListState
        loading={payouts.isLoading}
        error={payouts.error}
        empty={batches.length === 0}
        emptyTitle={t("payouts.emptyTitle")}
        emptyHint={t("payouts.emptyHint")}
      >
        <Table>
          <TableHeader>
            <TableRow>
              {cols.isVisible("created") && (
                <TableHead>{t("payouts.created")}</TableHead>
              )}
              {cols.isVisible("items") && (
                <TableHead>{t("payouts.items")}</TableHead>
              )}
              {cols.isVisible("total") && (
                <TableHead>{t("payouts.total")}</TableHead>
              )}
              {cols.isVisible("state") && (
                <TableHead>{t("conversions.state")}</TableHead>
              )}
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {batches.map((batch) => (
              <TableRow key={batch.id}>
                {cols.isVisible("created") && (
                  <TableCell>
                    {new Date(batch.createdAt).toLocaleDateString(locale)}
                  </TableCell>
                )}
                {cols.isVisible("items") && (
                  <TableCell>{batch.itemCount}</TableCell>
                )}
                {cols.isVisible("total") && (
                  <TableCell className="tabular-nums">
                    {money(batch.totalMinor, batch.currency)}
                  </TableCell>
                )}
                {cols.isVisible("state") && (
                  <TableCell>
                    <Badge variant={stateVariant(batch.state)}>
                      {t(`states.${batch.state}`)}
                    </Badge>
                  </TableCell>
                )}
                <TableCell className="space-x-1 text-end">
                  {batch.state === "draft" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={act.isPending}
                      onClick={() =>
                        act.mutate({ id: batch.id, action: "approve" })
                      }
                    >
                      {t("payouts.approve")}
                    </Button>
                  ) : null}
                  {batch.state === "approved" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={act.isPending}
                      onClick={() =>
                        act.mutate({ id: batch.id, action: "markPaid" })
                      }
                    >
                      {t("payouts.markPaid")}
                    </Button>
                  ) : null}
                  {batch.state === "draft" || batch.state === "approved" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={act.isPending}
                      onClick={() =>
                        act.mutate({ id: batch.id, action: "cancel" })
                      }
                    >
                      {t("payouts.cancel")}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ListState>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{t("payouts.ledger")}</h3>
        <ManageFieldsButton manager={ledgerCols.managerProps} />
      </div>
      <ListState
        loading={ledger.isLoading}
        error={ledger.error}
        empty={entries.length === 0}
        emptyTitle={t("payouts.ledgerEmpty")}
        emptyHint={t("payouts.ledgerHint")}
      >
        <Table>
          <TableHeader>
            <TableRow>
              {ledgerCols.isVisible("created") && (
                <TableHead>{t("payouts.created")}</TableHead>
              )}
              {ledgerCols.isVisible("affiliate") && (
                <TableHead>{t("conversions.affiliate")}</TableHead>
              )}
              {ledgerCols.isVisible("kind") && (
                <TableHead>{t("payouts.kind")}</TableHead>
              )}
              {ledgerCols.isVisible("amount") && (
                <TableHead className="text-end">
                  {t("conversions.amount")}
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((entry) => (
              <TableRow key={entry.id}>
                {ledgerCols.isVisible("created") && (
                  <TableCell>
                    {new Date(entry.createdAt).toLocaleDateString(locale)}
                  </TableCell>
                )}
                {ledgerCols.isVisible("affiliate") && (
                  <TableCell>{entry.affiliateName}</TableCell>
                )}
                {ledgerCols.isVisible("kind") && (
                  <TableCell>{t(`ledgerKind.${entry.kind}`)}</TableCell>
                )}
                {ledgerCols.isVisible("amount") && (
                  <TableCell className="text-end tabular-nums">
                    {money(entry.amountMinor, entry.currency)}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ListState>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function AffiliatesScreen() {
  const t = useTranslations("growth.affiliates");
  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      <Overview t={t} />
      <Tabs defaultValue="campaigns" className="gap-5">
        <TabsList>
          <TabsTrigger value="campaigns">{t("tabs.campaigns")}</TabsTrigger>
          <TabsTrigger value="affiliates">{t("tabs.affiliates")}</TabsTrigger>
          <TabsTrigger value="conversions">{t("tabs.conversions")}</TabsTrigger>
          <TabsTrigger value="payouts">{t("tabs.payouts")}</TabsTrigger>
        </TabsList>
        <TabsContent value="campaigns">
          <CampaignsTab t={t} />
        </TabsContent>
        <TabsContent value="affiliates">
          <AffiliatesTab t={t} />
        </TabsContent>
        <TabsContent value="conversions">
          <ConversionsTab t={t} />
        </TabsContent>
        <TabsContent value="payouts">
          <PayoutsTab t={t} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
