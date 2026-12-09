"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Channel } from "./channel-meta";

/** How many numbered steps a channel's setup has; the copy lives in channels.json. */
export const SETUP_STEPS: Record<Exclude<Channel, "email">, number> = {
  telegram: 2,
  whatsapp: 3,
  messenger: 3,
  sms: 3,
};

/**
 * Numbered because setup really is a sequence. `current` is the step the owner
 * is on; `content` renders under that step (the form), `after` under the last.
 */
export function SetupSteps({
  channel,
  current,
  content,
  after,
}: {
  channel: Exclude<Channel, "email">;
  current: number;
  content?: ReactNode;
  after?: ReactNode;
}) {
  const t = useTranslations("channels");
  const count = SETUP_STEPS[channel];

  return (
    <ol className="flex flex-col">
      {Array.from({ length: count }, (_, index) => {
        const step = index + 1;
        const done = step < current;
        const active = step === current;
        const last = step === count;
        return (
          <li key={step} className="flex gap-4">
            <div className="flex flex-col items-center">
              <span
                aria-hidden
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                  active
                    ? "bg-primary text-primary-foreground"
                    : done
                      ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {step}
              </span>
              {last ? null : (
                <span aria-hidden className="my-1 w-px flex-1 bg-border" />
              )}
            </div>
            <div className={cn("min-w-0 flex-1", last ? "pb-0" : "pb-6")}>
              <h3
                className={cn(
                  "text-sm leading-6 font-medium",
                  !active && !done && "text-muted-foreground",
                )}
              >
                <span className="sr-only">{t("stepOf", { step, count })} </span>
                {t(`${channel}.step${step}Title`)}
              </h3>
              <p className="mt-0.5 max-w-[60ch] text-sm text-muted-foreground">
                {t(`${channel}.step${step}Body`)}
              </p>
              {active ? <div className="mt-4">{content}</div> : null}
              {last ? after : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
