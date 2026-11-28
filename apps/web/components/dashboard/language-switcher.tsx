"use client";

import { LanguagesIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/components";
import { getPathname, usePathname } from "@/i18n/navigation";
import { locales, type Locale } from "@/i18n/locales";

export function LanguageSwitcher() {
  const locale = useLocale();
  const pathname = usePathname();
  const t = useTranslations("nav");

  function select(next: Locale) {
    if (next === locale) return;
    const target = pathname.startsWith("/widget/")
      ? window.location.href
      : `${getPathname({ href: pathname, locale: next })}${window.location.search}`;
    // A full document load is required: the locale lives in a proxy-set header
    // on the root layout, which a client-side RSC navigation does not re-run.
    window.location.assign(target);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label={t("switchLanguage")}
          />
        }
      >
        <LanguagesIcon className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        {locales.map((option) => (
          <DropdownMenuItem
            key={option}
            disabled={option === locale}
            onSelect={() => select(option)}
          >
            {t(`languageName.${option}`)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
