"use client";

import { useQuery } from "@tanstack/react-query";
import { BellIcon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { localizedHref } from "@/i18n/links";
import { orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

export function NotificationBell() {
  const t = useTranslations("nav");
  const locale = useLocale();
  const { data } = useQuery(orpc.notifications.unreadCount.queryOptions());
  const count = data?.count ?? 0;

  return (
    <Link
      href={localizedHref(routes.notifications, locale)}
      aria-label={`${t("notifications")}${count > 0 ? ` (${count})` : ""}`}
      className="relative grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <BellIcon className="size-4" />
      {count > 0 ? (
        <span
          className={cn(
            "text-destructive-foreground absolute -end-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold",
          )}
        >
          {count > 9 ? "9+" : count}
        </span>
      ) : null}
    </Link>
  );
}
