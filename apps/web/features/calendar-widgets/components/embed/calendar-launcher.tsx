"use client";

import { CalendarDaysIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Ref } from "react";
import { cn } from "@/lib/utils";

/** The pill that opens the floating booking panel. */
export function CalendarLauncher({
  open,
  label,
  controls,
  onToggle,
  ref,
}: {
  open: boolean;
  /** The owner's button label; the translated default when empty. */
  label: string | null;
  controls: string;
  onToggle: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const t = useTranslations("calendarEmbed");
  const text = open
    ? t("launcher.close")
    : label?.trim() || t("launcher.label");
  return (
    <button
      ref={ref}
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      className={cn(
        "inline-flex h-12 max-w-[18rem] items-center gap-2 rounded-full bg-(--widget-accent) px-5 text-sm font-medium text-(--widget-accent-foreground) shadow-[0_8px_28px_-4px_color-mix(in_oklch,var(--widget-accent)_65%,transparent)] transition-transform outline-none hover:scale-[1.03] focus-visible:ring-4 focus-visible:ring-(--widget-accent)/40 active:scale-[0.97] motion-reduce:transition-none",
      )}
    >
      {open ? (
        <XIcon className="size-5 shrink-0" aria-hidden />
      ) : (
        <CalendarDaysIcon className="size-5 shrink-0" aria-hidden />
      )}
      <span className="truncate">{text}</span>
    </button>
  );
}
