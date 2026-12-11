"use client";

import { ProviderLogo } from "@/components/ui/provider-logo";
import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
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
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { useMoney } from "./marketing-shared";

function Note({ children }: { children: string }) {
  return <p className="text-muted-foreground py-3 text-sm">{children}</p>;
}

/** ROI, pixels and server-side conversions for the Ad Manager. */
export function AdGrowthPanels() {
  const money = useMoney();
  const t = useTranslations("growth.ads");
  const queryClient = useQueryClient();
  const roi = useQuery(orpc.marketing.adManager.roi.queryOptions({ input: {} }));
  const pixels = useQuery(
    orpc.marketing.adManager.pixels.list.queryOptions({ input: {} }),
  );
  const accounts = useQuery(
    orpc.marketing.adManager.accounts.list.queryOptions({ input: {} }),
  );
  const conversions = useQuery(
    orpc.marketing.adManager.conversions.list.queryOptions({ input: { limit: 20 } }),
  );
  const [accountId, setAccountId] = useState("");
  const [pixelId, setPixelId] = useState("");
  const [name, setName] = useState("");

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: orpc.marketing.adManager.key() });
  const addPixel = useMutation({
    mutationFn: async () => {
      const [err] = await safe(
        client.marketing.adManager.pixels.create({ accountId, pixelId, name }),
      );
      if (err) throw err;
    },
    onSuccess: async () => {
      setPixelId("");
      setName("");
      await refresh();
      toast.success(t("pixelAdded"));
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("error")),
  });
  const removePixel = useMutation({
    mutationFn: async (id: string) => {
      const [err] = await safe(client.marketing.adManager.pixels.remove({ id }));
      if (err) throw err;
    },
    onSuccess: refresh,
    onError: (e) => toast.error(e instanceof Error ? e.message : t("error")),
  });

  const accountList = accounts.data ?? [];
  return (
    <div className="mt-8 space-y-6">
      <Card className="space-y-3 p-4">
        <h2 className="font-medium">{t("roiTitle")}</h2>
        {roi.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : roi.error ? (
          <Note>{t("error")}</Note>
        ) : (roi.data?.rows.length ?? 0) === 0 ? (
          <Note>{t("roiEmpty")}</Note>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("campaign")}</TableHead>
                <TableHead>{t("spend")}</TableHead>
                <TableHead>{t("revenue")}</TableHead>
                <TableHead>{t("conversions")}</TableHead>
                <TableHead>{t("roas")}</TableHead>
                <TableHead>{t("cpa")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roi.data?.rows.map((row) => (
                <TableRow key={row.campaignId}>
                  <TableCell>{row.name}</TableCell>
                  <TableCell>{money(row.spendMinor, row.currency)}</TableCell>
                  <TableCell>{money(row.revenueMinor, row.currency)}</TableCell>
                  <TableCell>{row.conversions}</TableCell>
                  <TableCell>{row.roas === null ? "–" : `${row.roas}x`}</TableCell>
                  <TableCell>
                    {row.cpaMinor === null ? "–" : money(row.cpaMinor, row.currency)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="font-medium">{t("pixelsTitle")}</h2>
        {accountList.length === 0 ? (
          <Note>{t("pixelsNoAccount")}</Note>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Select
              value={accountId}
              onValueChange={(value) => value !== null && setAccountId(value)}
            >
              <SelectTrigger className="w-48">
                <SelectValue placeholder={t("account")}>
                  {accountList.find((a) => a.id === accountId)?.name}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {accountList.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              className="w-40"
              placeholder={t("pixelName")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              className="w-40"
              placeholder={t("pixelId")}
              value={pixelId}
              onChange={(e) => setPixelId(e.target.value)}
            />
            <Button
              disabled={!accountId || !name.trim() || !pixelId.trim() || addPixel.isPending}
              onClick={() => addPixel.mutate()}
            >
              {t("addPixel")}
            </Button>
          </div>
        )}
        {pixels.isLoading ? (
          <Skeleton className="h-12 w-full" />
        ) : (pixels.data?.length ?? 0) === 0 ? (
          <Note>{t("pixelsEmpty")}</Note>
        ) : (
          <ul className="divide-y text-sm">
            {pixels.data?.map((pixel) => (
              <li key={pixel.id} className="flex items-center justify-between py-2">
                <span className="flex items-center gap-2">
                  <ProviderLogo provider={pixel.platform} size={16} />
                  <span>
                    {pixel.name} · <code>{pixel.pixelId}</code> · {t(`platform.${pixel.platform}`)}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={removePixel.isPending}
                  onClick={() => removePixel.mutate(pixel.id)}
                >
                  {t("remove")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="font-medium">{t("conversionsTitle")}</h2>
        <Note>{t("conversionsNote")}</Note>
        {conversions.isLoading ? (
          <Skeleton className="h-12 w-full" />
        ) : (conversions.data?.length ?? 0) === 0 ? (
          <Note>{t("conversionsEmpty")}</Note>
        ) : (
          <ul className="divide-y text-sm">
            {conversions.data?.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2">
                <span className="flex items-center gap-2">
                  <ProviderLogo provider={c.platform} size={16} />
                  <span>
                    {c.eventName} · {t(`platform.${c.platform}`)} · {money(c.valueMinor, c.currency)}
                  </span>
                </span>
                <Badge variant={c.status === "blocked_no_consent" ? "outline" : "secondary"}>
                  {t(`conversionStatus.${c.status}`)}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
