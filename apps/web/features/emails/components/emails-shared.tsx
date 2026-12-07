"use client";

import { useTranslations } from "next-intl";
import {
  MarketingEmailCampaign,
  MarketingEmailProvider,
} from "@systemcraft/shared";
import { type EmailTemplateDocument } from "@systemcraft/shared";
import { CircleAlertIcon, FileTextIcon, MailIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type EmailTab = "statistics" | "campaigns" | "templates";
export type EditorKind = "design" | "code" | "plain";
export type AudienceKind =
  "contacts" | "smartList" | "tags" | "segments" | "buildSegments";
export type SendTab = "now" | "schedule" | "batch" | "rss" | "smart";
export type EmailRange = "7d" | "30d" | "90d";

export const PROVIDER_LABELS: Record<MarketingEmailProvider, string> = {
  loops: "Loops",
  brevo: "Brevo",
  customerio: "Customer.io",
  mailchimp: "Mailchimp",
};

export const CHART_COLORS = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
];

export function useReadableError() {
  const t = useTranslations("marketing");
  return (error: unknown): string =>
    error instanceof Error && error.message
      ? error.message
      : t("common.somethingWrong");
}

export function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

export function statusVariant(
  status: MarketingEmailCampaign["status"],
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "sent":
      return "default";
    case "sending":
    case "scheduled":
      return "secondary";
    case "failed":
      return "destructive";
    case "draft":
      return "outline";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

export function snapshotTemplate(
  fields: { name: string; subject: string; html: string; text: string },
  doc: EmailTemplateDocument | null,
): string {
  return JSON.stringify({ fields, doc });
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <p
      className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
      role="alert"
    >
      <CircleAlertIcon className="size-4 shrink-0" /> {message}
    </p>
  );
}

export function SideNav() {
  const t = useTranslations("marketing");
  const items = [
    t("common.email"),
    t("emails.sideWorkflow"),
    t("emails.sideBulkAction"),
    t("emails.sideSequences"),
  ];
  return (
    <nav aria-label={t("emails.navAria")} className="w-40 shrink-0">
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => (
          <li key={item}>
            <span
              aria-current={item === items[0] ? "page" : undefined}
              aria-disabled={item !== items[0] ? true : undefined}
              title={
                item === items[0]
                  ? undefined
                  : t("emails.notAvailableYet", { item })
              }
              className={cn(
                "flex items-center gap-2 rounded-md px-2.5 py-2 text-sm",
                item === items[0]
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground opacity-70",
              )}
            >
              {item === items[0] ? (
                <MailIcon className="size-4" />
              ) : (
                <FileTextIcon className="size-4" />
              )}
              {item}
            </span>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function EngagementBar({
  label,
  value,
  percent,
}: {
  label: string;
  value: string;
  percent: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="grid grid-cols-[5.5rem_1fr_4rem] items-center gap-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="h-3 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="text-end text-sm font-medium tabular-nums">{value}</span>
    </div>
  );
}
