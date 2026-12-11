"use client";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@systemcraft/design-system/components";
import {
  BarChart3Icon,
  BlocksIcon,
  CircleHelpIcon,
  ClipboardListIcon,
  FileTextIcon,
  FilterIcon,
  GlobeIcon,
  ListChecksIcon,
  MessageCircleIcon,
  PresentationIcon,
  QrCodeIcon,
  ShoppingBagIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import type { SiteKind } from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { cn } from "@/lib/utils";

/** Press, focus, and easing for the custom controls sites pages own. */
export const sitesPressClass =
  "outline-none transition-[color,background-color,border-color,box-shadow,scale] duration-150 ease-out-expo focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.98] disabled:pointer-events-none motion-reduce:transition-none";

export const AREA_ICONS = {
  funnels: FilterIcon,
  websites: GlobeIcon,
  stores: ShoppingBagIcon,
  webinars: PresentationIcon,
  analytics: BarChart3Icon,
  blogs: FileTextIcon,
  wordpress: BlocksIcon,
  clientPortal: UsersIcon,
  forms: ClipboardListIcon,
  surveys: ListChecksIcon,
  quizzes: CircleHelpIcon,
  chatWidget: MessageCircleIcon,
  qrCodes: QrCodeIcon,
} as const satisfies Record<SiteKind, LucideIcon>;

export function useSiteAreaLabel(kind: SiteKind): string {
  const t = useTranslations("sites");
  return t(`areas.${kind}`);
}

export function useSiteAreaSingular(kind: SiteKind): string {
  const t = useTranslations("sites");
  return t(`areaSingular.${kind}`);
}

export function AreaIcon({
  kind,
  className,
}: {
  kind: SiteKind;
  className?: string;
}) {
  if (kind === "wordpress") {
    return (
      <ProviderLogo provider="wordpress" className={cn("size-4", className)} />
    );
  }
  const Icon = AREA_ICONS[kind];
  return <Icon className={cn("size-4", className)} aria-hidden="true" />;
}

export function AreaHeader({
  title,
  description,
  icon,
  actions,
  tabs,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          {icon ? (
            <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground ring-1 ring-foreground/5">
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <h1 className="font-display text-2xl tracking-[-0.03em] text-balance">
              {title}
            </h1>
            {description ? (
              <p className="mt-1 text-sm text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      {tabs}
    </div>
  );
}

export function AreaTabs({
  tabs,
  value,
  onValueChange,
  label,
}: {
  tabs: { value: string; label: string }[];
  value: string;
  onValueChange: (value: string) => void;
  label: string;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1 border-b">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          onClick={() => onValueChange(tab.value)}
          // An in-page view switch, not navigation: "true" rather than "page".
          aria-current={value === tab.value ? "true" : undefined}
          className={cn(
            sitesPressClass,
            "relative px-3 py-2.5 text-sm whitespace-nowrap",
            value === tab.value
              ? "text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
          {value === tab.value ? (
            <span
              className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary"
              aria-hidden="true"
            />
          ) : null}
        </button>
      ))}
    </nav>
  );
}

export function SectionCard({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="gap-0.5">
        <CardTitle className="text-sm font-medium text-balance">
          {title}
        </CardTitle>
        {description ? (
          <CardDescription className="text-sm">{description}</CardDescription>
        ) : null}
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="rounded-lg bg-muted/40 px-3 py-3 ring-1 ring-foreground/5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {hint ? (
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
      <p className="text-sm font-medium">{title}</p>
      {description ? (
        <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      ) : null}
      {action}
    </div>
  );
}
