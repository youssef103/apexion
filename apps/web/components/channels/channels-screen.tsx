"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Accordion } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { orpc } from "@/lib/orpc/client";
import { CHANNELS } from "./channel-meta";
import { ChannelPanel } from "./channel-panel";

export function ChannelsScreen() {
  const t = useTranslations("channels");
  const { data } = useSuspenseQuery(orpc.channels.list.queryOptions());
  const accounts = new Map(
    data.accounts.map((account) => [account.channel, account]),
  );
  // Land on the channel that needs a look: a warning first, then the live one.
  const openChannel =
    CHANNELS.find((channel) => accounts.get(channel)?.warning) ??
    CHANNELS.find((channel) => accounts.get(channel));

  return (
    <div className="flex flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.03em]">
          {t("title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      <Accordion
        defaultValue={openChannel ? [openChannel] : []}
        className="flex flex-col gap-3"
      >
        {CHANNELS.map((channel) => (
          <ChannelPanel
            key={channel}
            channel={channel}
            account={accounts.get(channel)}
          />
        ))}
      </Accordion>
    </div>
  );
}
