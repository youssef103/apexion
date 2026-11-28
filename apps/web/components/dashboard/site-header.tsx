"use client";

import { SearchIcon } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  Badge,
  ModeToggle,
  Separator,
  SidebarTrigger,
} from "@systemcraft/design-system/components";
import { CommandPalette } from "@/components/dashboard/command-palette";
import { LanguageSwitcher } from "@/components/dashboard/language-switcher";
import { NotificationBell } from "@/components/dashboard/notification-bell";
import { PageTitle } from "@/components/dashboard/page-title";

const environmentLabel =
  process.env.NEXT_PUBLIC_ENVIRONMENT_LABEL ??
  (process.env.NODE_ENV === "development" ? "Development" : null);

export function SiteHeader() {
  const t = useTranslations("nav");
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-5">
        <SidebarTrigger className="-ms-1 text-muted-foreground hover:text-foreground" />
        <Separator
          orientation="vertical"
          className="mx-2 h-4 data-vertical:self-auto"
        />
        <PageTitle />
        <div className="ms-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-9 w-52 items-center gap-2 rounded-lg border bg-muted/40 px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:w-64"
          >
            <SearchIcon className="size-4 shrink-0" />
            <span className="truncate">{t("search")}</span>
            <kbd className="ms-auto rounded border px-1.5 py-0.5 text-[10px]">
              ⌘K
            </kbd>
          </button>
          {environmentLabel ? (
            <Badge variant="outline" className="hidden gap-1.5 sm:flex">
              <span className="size-1.5 rounded-full bg-amber-500" />
              {environmentLabel}
            </Badge>
          ) : null}
          <NotificationBell />
          <LanguageSwitcher />
          <ModeToggle />
        </div>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </header>
  );
}
