"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ChannelList } from "./channel-list";
import type { Channel } from "./channel-meta";
import { ChannelPanel } from "./channel-panel";
import { needsAction, useChannelStates } from "./channel-state";

export function ChannelsScreen() {
  const t = useTranslations("channels");
  const states = useChannelStates();
  // Land on the channel that needs a look: a warning first, then a live one.
  const initial = (states.find((state) => needsAction(state.status)) ??
    states.find((state) => state.status === "live") ??
    states[0])!.channel;
  const [selected, setSelected] = useState<Channel>(initial);
  const state = states.find((item) => item.channel === selected)!;

  return (
    <div className="flex flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.03em]">
          {t("title")}
        </h1>
        <p className="max-w-[65ch] text-sm text-muted-foreground">
          {t("description")}
        </p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <ChannelList
          states={states}
          selected={selected}
          onSelect={setSelected}
        />
        <ChannelPanel key={selected} state={state} />
      </div>
    </div>
  );
}
