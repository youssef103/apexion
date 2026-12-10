"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowRightIcon,
  HouseIcon,
  SearchIcon,
  Settings2Icon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type RefObject } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from "@systemcraft/design-system/components";
import { localizedHref } from "@/i18n/links";
import { usePathname } from "@/i18n/navigation";
import { agencySettingsSectionRoute, routes } from "@/lib/routes";
import {
  agencySectionCapability,
  agencySettingsGroups,
} from "@/lib/settings/sections";
import { orpc } from "@/lib/orpc/client";

import { navGroups } from "./nav-main";

import type { LucideIcon } from "lucide-react";
import { isLocationFeatureEnabled } from "@systemcraft/shared";

type Result = { label: string; href: string; group: string; icon: LucideIcon };

export function CommandPalette({
  open,
  onOpenChange,
  searchTrigger,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  searchTrigger: RefObject<HTMLButtonElement | null>;
}) {
  const t = useTranslations("nav");
  const locale = useLocale();
  const pathname = usePathname();
  const inAgency = pathname.startsWith(routes.agency);
  const [query, setQuery] = useState("");
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const { data: current } = useSuspenseQuery(
    orpc.owner.getCurrent.queryOptions(),
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (!event.repeat) onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const results = useMemo<Result[]>(() => {
    const visible = (item: (typeof navGroups)[number]["items"][number]) => {
      if (item.flag && !isLocationFeatureEnabled(features, item.flag))
        return false;
      if (
        item.flags &&
        !item.flags.some((flag) => isLocationFeatureEnabled(features, flag))
      )
        return false;
      if (
        item.capability &&
        !current.isSuperadmin &&
        !current.capabilities.includes(item.capability)
      ) {
        return false;
      }
      if (
        item.visibility === "agency" &&
        !current.agency &&
        !current.isSuperadmin
      ) {
        return false;
      }
      if (item.visibility === "superadmin" && !current.isSuperadmin) {
        return false;
      }
      return true;
    };
    const canSeeAgencySection = (slug: string) => {
      const capability = agencySectionCapability(slug);
      return (
        current.isSuperadmin ||
        (capability !== null && current.capabilities.includes(capability))
      );
    };
    const all: Result[] = inAgency
      ? [
          {
            label: t("overview"),
            href: localizedHref(routes.agency, locale),
            group: t("agency"),
            icon: HouseIcon,
          },
          {
            label: t("roles"),
            href: localizedHref(routes.agencyPermissions, locale),
            group: t("agency"),
            icon: UsersIcon,
          },
          ...agencySettingsGroups.flatMap((group) =>
            group.sections
              .filter((section) => canSeeAgencySection(section.slug))
              .map((section) => ({
                label: t(`agencySettingsSection.${section.slug}`),
                href: localizedHref(
                  agencySettingsSectionRoute(section.slug),
                  locale,
                ),
                group: t(`agencySettingsGroup.${group.key}`),
                icon: Settings2Icon,
              })),
          ),
        ]
      : navGroups.flatMap((group) =>
          group.items.filter(visible).map((item) => ({
            label: t(item.titleKey),
            href: localizedHref(item.href, locale),
            group: t(group.labelKey),
            icon: item.icon,
          })),
        );
    const needle = query.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((item) =>
      `${item.label} ${item.group}`.toLowerCase().includes(needle),
    );
  }, [query, features, current, locale, t, inAgency]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        finalFocus={searchTrigger}
        showCloseButton={false}
        overlayClassName="data-open:animate-none data-closed:animate-none"
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl data-open:animate-none data-closed:animate-none"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{t("search")}</DialogTitle>
          <DialogDescription>{t("searchHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex shrink-0 items-center gap-2 border-b px-4">
          <SearchIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={t("search")}
            placeholder={t("search")}
            className="h-12 min-w-0 border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <DialogClose
            render={
              <Button variant="ghost" size="icon-sm" aria-label={t("close")} />
            }
          >
            <XIcon aria-hidden="true" />
          </DialogClose>
        </div>
        <div className="max-h-96 overflow-y-auto p-2">
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {t("navigation")}
          </p>
          {results.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              {t("noResults")}
            </p>
          ) : (
            results.map((result) => (
              <Link
                key={result.href}
                href={result.href}
                onClick={() => onOpenChange(false)}
                className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-150 ease-out-expo outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <result.icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {result.label}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {result.group}
                </span>
                <ArrowRightIcon
                  className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                  aria-hidden="true"
                />
              </Link>
            ))
          )}
        </div>
        <div className="flex items-center gap-4 border-t px-4 py-2 text-xs text-muted-foreground">
          <span>
            <kbd className="rounded border px-1 py-0.5">↵</kbd> {t("navigate")}
          </span>
          <span>
            <kbd className="rounded border px-1 py-0.5">ESC</kbd> {t("close")}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
