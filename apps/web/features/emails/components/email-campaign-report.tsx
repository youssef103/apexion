"use client";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import { RefreshCwIcon } from "lucide-react";
import { useLocale } from "next-intl";
import { toast } from "sonner";
import { EngagementBar, formatDate } from "./emails-shared";
import type { useEmailsScreen } from "./use-emails-screen";

function rate(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0;
}

function Stat({ label, value }: { label: string; value: number }) {
  const locale = useLocale();
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">
        {new Intl.NumberFormat(locale).format(value)}
      </p>
    </div>
  );
}

/** Per-campaign delivery and engagement, opened from a campaign row's menu. */
export function EmailCampaignReport({
  ctx,
}: {
  ctx: ReturnType<typeof useEmailsScreen>;
}) {
  const {
    t,
    reportFor,
    setReportFor,
    campaigns,
    refreshStats,
    refresh,
    readableError,
  } = ctx;
  const campaign = campaigns.find((item) => item.id === reportFor) ?? null;
  const stats = campaign?.stats ?? null;
  const delivered = stats ? (stats.delivered ?? stats.sent) : 0;
  return (
    <Dialog
      open={campaign !== null}
      onOpenChange={(open) => {
        if (!open) setReportFor(null);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("emails.reportTitle")}</DialogTitle>
          <DialogDescription>
            {t("emails.reportDescription", { name: campaign?.name ?? "" })}
          </DialogDescription>
        </DialogHeader>
        {campaign ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              <span>{t(`emails.status.${campaign.status}`)}</span>
              {" · "}
              {formatDate(campaign.sentAt ?? campaign.scheduledAt)}
            </p>
            {campaign.lastError ? (
              <p
                className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {campaign.lastError}
              </p>
            ) : null}
            {stats ? (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Stat label={t("emails.statSent")} value={stats.sent} />
                  <Stat label={t("emails.statDelivered")} value={delivered} />
                  <Stat label={t("emails.statOpens")} value={stats.opens} />
                  <Stat label={t("emails.statClicks")} value={stats.clicks} />
                  <Stat
                    label={t("emails.statBounces")}
                    value={stats.bounces ?? 0}
                  />
                  <Stat
                    label={t("emails.statUnsubscribes")}
                    value={stats.unsubscribes ?? 0}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <EngagementBar
                    label={t("emails.statOpenRate")}
                    value={`${rate(stats.opens, delivered).toFixed(1)}%`}
                    percent={rate(stats.opens, delivered)}
                  />
                  <EngagementBar
                    label={t("emails.statClickRate")}
                    value={`${rate(stats.clicks, delivered).toFixed(1)}%`}
                    percent={rate(stats.clicks, delivered)}
                  />
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("emails.reportNoStats")}
              </p>
            )}
          </div>
        ) : null}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={!campaign || refreshStats.isPending}
            onClick={async () => {
              if (!campaign) return;
              try {
                await refreshStats.mutateAsync({ id: campaign.id });
                await refresh();
                toast.success(t("emails.statsRefreshed"));
              } catch (err) {
                // The dialog covers the page banner, so surface the failure here.
                toast.error(readableError(err));
              }
            }}
          >
            <RefreshCwIcon className="size-4" /> {t("emails.refreshStats")}
          </Button>
          <Button onClick={() => setReportFor(null)}>
            {t("emails.reportClose")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
