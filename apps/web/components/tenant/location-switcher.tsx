"use client";

import { safe } from "@orpc/client";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowLeftRightIcon,
  BuildingIcon,
  ChevronDownIcon,
  ChevronsUpDownIcon,
  MapPinIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/components";
import { localizedHref } from "@/i18n/links";
import { usePathname } from "@/i18n/navigation";
import { client, orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";

function initialsFor(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();
}

/** Switches between the current workspace, the agency and its locations. */
export function LocationSwitcher({
  variant = "header",
}: {
  variant?: "header" | "switch" | "sidebar";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations("nav");
  const inAgency = pathname.startsWith(routes.agency);
  const { data: current } = useSuspenseQuery(
    orpc.owner.getCurrent.queryOptions(),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canAccessLocations =
    current.isSuperadmin || current.capabilities.includes("workspaces.access");
  const { data: workspaces } = useQuery({
    ...orpc.agency.listWorkspaces.queryOptions(),
    enabled: current.agency !== null && canAccessLocations,
  });

  function go(path: string) {
    router.push(localizedHref(path, locale));
    router.refresh();
  }

  async function openWorkspace(workspaceId: string) {
    setPending(true);
    setError(null);
    const [failure] = await safe(client.tenant.enterWorkspace({ workspaceId }));
    setPending(false);
    if (failure) {
      setError(t("couldNotSwitch"));
      return;
    }
    go(routes.dashboard);
  }

  const locations = (workspaces ?? []).filter(
    (workspace) => inAgency || workspace.id !== current.workspace.id,
  );

  const content = (
    <DropdownMenuContent align="end" className="w-60">
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          {inAgency ? t("switchTo") : t("switchToAgencyView")}
        </DropdownMenuLabel>
        <DropdownMenuItem disabled>{current.workspace.name}</DropdownMenuItem>
      </DropdownMenuGroup>
      {current.agency && !inAgency ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("agencies")}</DropdownMenuLabel>
            <DropdownMenuItem
              onSelect={() => go(routes.agency)}
              disabled={pending}
            >
              <BuildingIcon className="size-4" />
              {current.agency.name}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      ) : null}
      {canAccessLocations ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("otherLocations")}</DropdownMenuLabel>
            {locations.length === 0 ? (
              <DropdownMenuItem disabled>
                {t("noOtherLocations")}
              </DropdownMenuItem>
            ) : (
              locations.map((workspace) => (
                <DropdownMenuItem
                  key={workspace.id}
                  disabled={pending}
                  onSelect={() => void openWorkspace(workspace.id)}
                >
                  {workspace.name}
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuGroup>
        </>
      ) : null}
      {error ? (
        <>
          <DropdownMenuSeparator />
          <p className="px-2 py-1 text-xs text-destructive" role="alert">
            {error}
          </p>
        </>
      ) : null}
    </DropdownMenuContent>
  );

  if (variant === "sidebar") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-start text-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              aria-label={t("switchLocation")}
            />
          }
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground">
            {initialsFor(current.workspace.name)}
          </span>
          <span className="min-w-0 flex-1 truncate font-medium">
            {current.workspace.name}
          </span>
          <ChevronsUpDownIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
        </DropdownMenuTrigger>
        {content}
      </DropdownMenu>
    );
  }

  if (variant === "switch") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg border bg-muted/40 px-2.5 py-2 text-start text-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              aria-label={t("clickToSwitch")}
            />
          }
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-background">
            <ArrowLeftRightIcon className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1 truncate">{t("clickToSwitch")}</span>
          <ChevronsUpDownIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
        </DropdownMenuTrigger>
        {content}
      </DropdownMenu>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="max-w-48 gap-1.5 text-muted-foreground hover:text-foreground"
            aria-label={t("switchLocation")}
          />
        }
      >
        <MapPinIcon className="size-4 shrink-0" />
        <span className="truncate">{current.workspace.name}</span>
        <ChevronDownIcon className="size-3.5 shrink-0" />
      </DropdownMenuTrigger>
      {content}
    </DropdownMenu>
  );
}
