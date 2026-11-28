"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { EllipsisIcon, LogOutIcon, SettingsIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@systemcraft/design-system/components";

import { safe } from "@orpc/client";
import { authRequest } from "@/components/auth/auth-error";
import { localizedHref } from "@/i18n/links";
import { authClient } from "@/lib/auth/client";
import { client, orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";

function initialsFor(name: string, email: string): string {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();
  return initials || email.charAt(0).toUpperCase();
}

export function NavUser({
  variant = "sidebar",
}: {
  variant?: "sidebar" | "header";
}) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const { isMobile } = useSidebar();
  const router = useRouter();
  const {
    data: { owner, role },
  } = useSuspenseQuery(orpc.owner.getCurrent.queryOptions());
  const [signingOut, setSigningOut] = useState(false);
  const signOutStarted = useRef(false);

  const initials = initialsFor(owner.name, owner.email);

  async function signOut() {
    if (signOutStarted.current) return;
    signOutStarted.current = true;
    setSigningOut(true);

    await safe(client.tenant.exit());
    const error = await authRequest(() => authClient.signOut());
    if (error) {
      signOutStarted.current = false;
      setSigningOut(false);
      return;
    }
    router.replace(routes.signIn);
    router.refresh();
  }

  const menu = (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="p-0 font-normal text-foreground">
          <div className="flex items-center gap-2 px-1 py-1.5 text-start text-sm">
            <Avatar className="size-8">
              <AvatarImage src={owner.avatarUrl} alt={owner.name} />
              <AvatarFallback className="rounded-lg text-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="grid min-w-0 flex-1 text-start text-sm leading-tight">
              <span className="truncate font-medium">{owner.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {owner.email}
              </span>
            </div>
            <Badge variant="secondary" className="shrink-0">
              {role}
            </Badge>
          </div>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        nativeButton={false}
        render={<Link href={localizedHref(routes.settings, locale)} />}
      >
        <SettingsIcon className="size-4" />
        {t("settings")}
      </DropdownMenuItem>
      <DropdownMenuItem
        closeOnClick={false}
        disabled={signingOut}
        onClick={() => void signOut()}
      >
        <LogOutIcon className="size-4" />
        {t(signingOut ? "signingOut" : "signOut")}
      </DropdownMenuItem>
    </>
  );

  if (variant === "header") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="flex items-center gap-1.5 rounded-full p-0.5 transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              aria-label={owner.name}
            />
          }
        >
          <Avatar className="size-8">
            <AvatarImage src={owner.avatarUrl} alt={owner.name} />
            <AvatarFallback className="rounded-full text-xs font-medium">
              {initials}
            </AvatarFallback>
          </Avatar>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className="w-64"
          side={isMobile ? "bottom" : "bottom"}
          align="end"
          sideOffset={8}
        >
          {menu}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                className="group-data-[collapsible=icon]:size-11! aria-expanded:bg-muted"
              />
            }
          >
            <Avatar className="size-9 rounded-lg group-data-[collapsible=icon]:size-10">
              <AvatarImage src={owner.avatarUrl} alt={owner.name} />
              <AvatarFallback className="rounded-lg text-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-start text-sm leading-tight">
              <span className="truncate font-medium">{owner.name}</span>
              <span className="truncate text-xs text-foreground/80">
                {owner.email}
              </span>
            </div>
            <EllipsisIcon className="ms-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-56"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            {menu}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
