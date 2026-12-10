"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { MARKETING_AREAS, SITE_AREAS } from "@systemcraft/shared";
import { localizedHref } from "@/i18n/links";
import { usePathname } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { orpc } from "@/lib/orpc/client";
import { marketingLandingRoute, routes, sitesLandingRoute } from "@/lib/routes";
import { Separator } from "@systemcraft/design-system/components";

type Crumb = { label: string; href?: string };

function cachedName(
  queryClient: ReturnType<typeof useQueryClient>,
  queryKey: readonly unknown[],
  fallback: string,
): string {
  const data = queryClient.getQueryData<{ name?: string }>(queryKey as never);
  return data?.name || fallback;
}

function trailFor(
  pathname: string,
  queryClient: ReturnType<typeof useQueryClient>,
  tNav: (key: string) => string = (key) => key,
): Crumb[] {
  const home: Crumb = { label: "Home", href: routes.dashboard };

  // Sites area
  if (pathname === routes.sites) return [home, { label: "Sites" }];
  if (pathname.startsWith(`${routes.sites}/`)) {
    const segments = pathname.slice(routes.sites.length + 1).split("/");
    const area = SITE_AREAS.find((candidate) => candidate.slug === segments[0]);
    const areaLabel = area?.label ?? segments[0] ?? "Sites";
    const features = queryClient.getQueryData(
      orpc.features.get.queryOptions().queryKey,
    );
    const trail: Crumb[] = [
      home,
      {
        label: "Sites",
        href: features ? sitesLandingRoute(features) : routes.sites,
      },
      { label: areaLabel },
    ];
    if (segments[1]) {
      trail[2] = { label: areaLabel, href: `${routes.sites}/${segments[0]}` };
      trail.push({
        label: cachedName(
          queryClient,
          orpc.sites.get.queryKey({ input: { id: segments[1] } }),
          "Detail",
        ),
      });
    }
    return trail;
  }

  // Marketing area
  if (pathname === routes.marketing) {
    return [home, { label: tNav("marketing") }];
  }
  if (pathname.startsWith(`${routes.marketing}/`)) {
    const slug = pathname.slice(routes.marketing.length + 1).split("/")[0];
    const area = MARKETING_AREAS.find((candidate) => candidate.slug === slug);
    const features = queryClient.getQueryData(
      orpc.features.get.queryOptions().queryKey,
    );
    return [
      home,
      {
        label: tNav("marketing"),
        href: features ? marketingLandingRoute(features) : routes.marketing,
      },
      { label: area ? tNav(`marketingArea.${area.slug}`) : (slug ?? tNav("marketing")) },
    ];
  }

  // Workflows area
  if (pathname === routes.workflows) {
    return [home, { label: "Automation" }, { label: "Workflows list" }];
  }
  if (pathname.startsWith(`${routes.workflows}/`)) {
    const tail = pathname.slice(routes.workflows.length + 1);
    const automation: Crumb = { label: "Automation", href: routes.workflows };
    if (tail === "overview") return [home, automation, { label: "Overview" }];
    if (tail === "settings")
      return [home, automation, { label: "Global Workflow Settings" }];
    const id = tail.split("/")[0];
    if (id) {
      return [
        home,
        automation,
        { label: "Workflows list", href: routes.workflows },
        {
          label: cachedName(
            queryClient,
            orpc.workflows.get.queryKey({ input: { id } }),
            "Workflow builder",
          ),
        },
      ];
    }
  }

  // Agency governance area
  if (pathname === routes.agency) return [home, { label: "Agency" }];
  if (pathname.startsWith(`${routes.agency}/`)) {
    const tail = pathname.slice(routes.agency.length + 1);
    const agency: Crumb = { label: "Agency", href: routes.agency };
    if (tail.startsWith("settings/")) {
      return [home, agency, { label: "Settings" }];
    }
    if (tail === "permissions") {
      return [home, agency, { label: "Roles and permissions" }];
    }
    return [home, agency];
  }

  // Existing single-level pages, presented as a trail starting at Home.
  const single: Record<string, string> = {
    [routes.inbox]: "Inbox",
    [routes.channels]: "Channels",
    [routes.knowledge]: "Knowledge base",
    [routes.appointments]: "Appointments",
    [routes.crmPipeline]: "Pipeline",
    [routes.crm]: "Contacts",
    [routes.crmSmartLists]: "Smart lists",
    [routes.crmBulk]: "Bulk actions",
    [routes.crmCustomFields]: "Custom fields",
    [routes.crmTasks]: "Tasks",
    [routes.crmAuditLogs]: "Audit logs",
    [routes.crmCompanies]: "Companies",
    [routes.features]: "Features",
  };
  for (const [prefix, label] of Object.entries(single)) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return [home, { label }];
    }
  }
  return [home];
}

export function PageTitle() {
  const tA11y = useTranslations("a11y");
  const tNav = useTranslations("nav");
  const pathname = usePathname();
  const locale = useLocale();
  const queryClient = useQueryClient();
  // Only a real trail earns a breadcrumb; a page that repeats its own title adds noise.
  const crumbs = trailFor(pathname, queryClient, tNav).filter(
    (crumb) => crumb.href !== routes.dashboard,
  );
  if (crumbs.length < 2) return null;

  return (
    <>
      <Separator
        orientation="vertical"
        className="mx-2 h-4 data-vertical:self-auto"
      />
      <nav
        aria-label={tA11y("breadcrumb")}
        className="flex min-w-0 items-center gap-1.5 text-sm font-medium tracking-[-0.01em]"
      >
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <span
              key={`${crumb.label}-${index}`}
              className="flex min-w-0 items-center gap-1.5"
            >
              {index > 0 ? (
                <span aria-hidden className="text-muted-foreground/60">
                  /
                </span>
              ) : null}
              {crumb.href && !last ? (
                <Link
                  href={localizedHref(crumb.href, locale)}
                  className="truncate text-muted-foreground transition-colors hover:text-foreground"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  className={
                    last
                      ? "truncate text-foreground"
                      : "truncate text-muted-foreground"
                  }
                  aria-current={last ? "page" : undefined}
                >
                  {crumb.label}
                </span>
              )}
            </span>
          );
        })}
      </nav>
    </>
  );
}
