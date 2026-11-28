"use client";

import { UserRoundPlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Ref } from "react";

/** Transient card shown once after the visitor's first message. */
export function WidgetLeadCard({
  prompt,
  onAccept,
  onDecline,
  triggerRef,
}: {
  prompt: string;
  onAccept: () => void;
  onDecline: () => void;
  triggerRef?: Ref<HTMLButtonElement>;
}) {
  const t = useTranslations("widget");
  return (
    <div className="ps-9">
      <div
        aria-label={t("lead.cardLabel")}
        className="w-full overflow-hidden rounded-xl ring-1 ring-foreground/10"
      >
        <div className="flex items-start gap-3 px-3.5 py-3">
          <UserRoundPlusIcon
            className="mt-0.5 size-4 shrink-0 text-(--widget-accent)"
            aria-hidden
          />
          <p className="min-w-0 flex-1 text-[13px] leading-snug">{prompt}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t px-3.5 py-2.5">
          <button
            ref={triggerRef}
            type="button"
            onClick={onAccept}
            className="rounded-lg bg-(--widget-accent) px-3 py-1.5 text-xs font-medium text-(--widget-accent-foreground) transition-opacity outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-(--widget-accent)/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {t("lead.getInTouch")}
          </button>
          <button
            type="button"
            onClick={onDecline}
            className="rounded-lg px-2 py-1.5 text-xs text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {t("lead.noThanks")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function WidgetLeadSubmitted() {
  const t = useTranslations("widget");
  return (
    <div className="ps-9">
      <p
        role="status"
        className="w-full rounded-xl bg-muted/60 px-3.5 py-2.5 text-[13px] text-muted-foreground"
      >
        {t("lead.submitted")}
      </p>
    </div>
  );
}
