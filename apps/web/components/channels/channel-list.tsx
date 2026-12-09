"use client";

import { useFormatter, useNow, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { CHANNEL_ICONS } from "./channel-meta";
import { StatusDot } from "./status-dot";
import type { ChannelState } from "./channel-state";
import type { Channel } from "./channel-meta";

/** Every channel with its state and last message, so none needs opening to be read. */
export function ChannelList({
  states,
  selected,
  onSelect,
}: {
  states: readonly ChannelState[];
  selected: Channel;
  onSelect: (channel: Channel) => void;
}) {
  const t = useTranslations("channels");
  const format = useFormatter();
  const now = useNow();

  return (
    <nav aria-label={t("listLabel")}>
      <ul className="flex flex-col gap-1">
        {states.map((state) => {
          const Icon = CHANNEL_ICONS[state.channel];
          const active = state.channel === selected;
          return (
            <li key={state.channel}>
              <button
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => onSelect(state.channel)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start transition-colors outline-none",
                  "focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "bg-muted" : "hover:bg-muted/60",
                )}
              >
                <span
                  aria-hidden
                  className="text-muted-foreground [&_svg]:size-[18px]"
                >
                  <Icon />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">
                      {t(`${state.channel}.title`)}
                    </span>
                    <StatusDot status={state.status} />
                  </span>
                  <span
                    className="truncate text-xs text-muted-foreground"
                    dir="auto"
                  >
                    {state.status === "notConnected"
                      ? t("status.notConnected")
                      : [
                          state.detail,
                          state.lastMessageAt
                            ? t("lastMessage", {
                                time: format.relativeTime(
                                  new Date(state.lastMessageAt),
                                  now,
                                ),
                              })
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
