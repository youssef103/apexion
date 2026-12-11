"use client";

import { useTranslations } from "next-intl";
import {
  MarketingEmailCampaign,
  MarketingEmailProvider,
} from "@systemcraft/shared";
import { type EmailTemplateDocument } from "@systemcraft/shared";
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  FileTextIcon,
  MailIcon,
} from "lucide-react";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { cn } from "@/lib/utils";

export type EmailTab =
  "statistics" | "campaigns" | "templates" | "deliverability";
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

/** Provider name with its logo, for selects and lists. */
export function ProviderLabel({ provider }: { provider: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <ProviderLogo provider={provider} size={16} />
      {PROVIDER_LABELS[provider as MarketingEmailProvider] ?? provider}
    </span>
  );
}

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

export type CampaignKindFilter = "" | "campaign" | "sequence";

/**
 * The campaign type nav. Email and Email sequences filter the list; Workflow
 * and Bulk action are other tools' campaigns and stay greyed out. Without
 * `onChange` (the templates tab) it is a static label list.
 */
export function SideNav({
  value = "",
  onChange,
}: {
  value?: CampaignKindFilter;
  onChange?: (kind: CampaignKindFilter) => void;
}) {
  const t = useTranslations("marketing");
  const items: {
    key: string;
    label: string;
    kind: CampaignKindFilter | null;
  }[] = [
    { key: "email", label: t("common.email"), kind: "campaign" },
    { key: "workflow", label: t("emails.sideWorkflow"), kind: null },
    { key: "bulk", label: t("emails.sideBulkAction"), kind: null },
    { key: "sequence", label: t("emails.sideSequences"), kind: "sequence" },
  ];
  return (
    <nav aria-label={t("emails.navAria")} className="w-40 shrink-0">
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const interactive = onChange !== undefined && item.kind !== null;
          const active = onChange
            ? item.kind !== null && item.kind === value
            : item.key === "email";
          const className = cn(
            "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-start text-sm",
            active
              ? "bg-primary/10 font-medium text-primary"
              : "text-muted-foreground",
            interactive
              ? "transition-colors duration-150 ease-out-expo outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
              : item.kind === null
                ? "opacity-70"
                : "",
          );
          const icon =
            item.key === "email" ? (
              <MailIcon className="size-4" />
            ) : (
              <FileTextIcon className="size-4" />
            );
          return (
            <li key={item.key}>
              {interactive ? (
                <button
                  type="button"
                  aria-pressed={active}
                  className={className}
                  // Clicking the active type again clears the filter.
                  onClick={() => onChange(active ? "" : (item.kind ?? ""))}
                >
                  {icon}
                  {item.label}
                </button>
              ) : (
                <span
                  aria-current={active ? "page" : undefined}
                  aria-disabled={item.kind === null ? true : undefined}
                  title={
                    item.kind === null
                      ? t("emails.notAvailableYet", { item: item.label })
                      : undefined
                  }
                  className={className}
                >
                  {icon}
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function PagerFooter({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  const t = useTranslations("marketing");
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="mt-auto flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3 text-sm">
      <span className="text-muted-foreground">{t("common.rowsPerPage")}</span>
      <Select
        value={String(pageSize)}
        items={[
          { value: "10", label: "10" },
          { value: "20", label: "20" },
          { value: "50", label: "50" },
        ]}
        onValueChange={(value) => value && onPageSize(Number(value))}
      >
        <SelectTrigger
          className="w-16"
          aria-label={t("common.rowsPerPageNoColon")}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="10">10</SelectItem>
          <SelectItem value="20">20</SelectItem>
          <SelectItem value="50">50</SelectItem>
        </SelectContent>
      </Select>
      <span className="text-muted-foreground" aria-live="polite">
        {t("emails.showingRange", { from, to, total })}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeftIcon className="size-4" /> {t("common.previous")}
      </Button>
      <Button variant="outline" size="sm" disabled aria-current="page">
        {page} / {pages}
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        {t("common.next")} <ChevronRightIcon className="size-4" />
      </Button>
    </div>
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
