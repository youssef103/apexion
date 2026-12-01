"use client";

import { SearchIcon } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";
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

function subscribeToShortcut() {
  return () => {};
}

function shortcutModifier() {
  return /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
}

const environmentLabel =
  process.env.NEXT_PUBLIC_ENVIRONMENT_LABEL ??
  (process.env.NODE_ENV === "development" ? "Development" : null);

export function SiteHeader() {
  const t = useTranslations("nav");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const modifier = useSyncExternalStore(
    subscribeToShortcut,
    shortcutModifier,
    () => null,
  );

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b">
      <div className="flex min-w-0 flex-1 items-center gap-1 px-3 sm:px-4 lg:gap-2 lg:px-5">
        <SidebarTrigger className="-ms-1 shrink-0 text-muted-foreground hover:text-foreground" />
        <Separator
          orientation="vertical"
          className="mx-2 h-4 data-vertical:self-auto"
        />
        <PageTitle />
        <div className="ms-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            ref={searchTrigger}
            type="button"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={() => setPaletteOpen(true)}
            className="flex size-9 items-center justify-center gap-2 rounded-lg border bg-muted/40 text-sm text-muted-foreground transition-colors duration-150 ease-out-expo outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-44 sm:justify-start sm:px-3 lg:w-64"
          >
            <SearchIcon className="size-4 shrink-0" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only sm:truncate">
              {t("search")}
            </span>
            {modifier ? (
              <kbd
                aria-hidden="true"
                dir="ltr"
                className="ms-auto hidden shrink-0 rounded border px-1.5 py-0.5 font-sans text-[10px] whitespace-nowrap sm:inline"
              >
                {modifier === "Ctrl" ? "Ctrl+K" : "⌘K"}
              </kbd>
            ) : null}
          </button>
          {environmentLabel ? (
            <Badge variant="outline" className="hidden gap-1.5 sm:flex">
              <span className="size-1.5 rounded-full bg-warning" />
              {environmentLabel}
            </Badge>
          ) : null}
          <NotificationBell />
          <LanguageSwitcher />
          <ModeToggle
            labels={{
              button: t("theme.button"),
              light: t("theme.light"),
              dark: t("theme.dark"),
              system: t("theme.system"),
            }}
          />
        </div>
      </div>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        searchTrigger={searchTrigger}
      />
    </header>
  );
}
