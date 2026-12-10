"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  isLocationFeatureEnabled,
  messagingProviderFeatures,
  type ChannelAccount,
  type Mailbox,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { CHANNELS, type Channel } from "./channel-meta";

export type ChannelStatus =
  "live" | "paused" | "attention" | "reconnect" | "notConnected";

export type ChannelState = {
  channel: Channel;
  status: ChannelStatus;
  /** Bot id, phone number id, Page id, number or mailbox address. */
  detail: string | null;
  lastMessageAt: string | null;
  account: ChannelAccount | undefined;
  /** Email only: the mailboxes behind the channel. */
  mailboxes: readonly Mailbox[];
};

/** Statuses that need the owner to act, so the list sorts and tints them first. */
export function needsAction(status: ChannelStatus): boolean {
  return status === "attention" || status === "reconnect";
}

function emailState(mailboxes: readonly Mailbox[]): ChannelState {
  const receiving = mailboxes.filter(
    (mailbox) => mailbox.status === "connected" && mailbox.canReceive,
  );
  const needsReconnect = mailboxes.some(
    (mailbox) => mailbox.status === "needs_reconnect",
  );
  const status: ChannelStatus = needsReconnect
    ? "reconnect"
    : receiving.length > 0
      ? "live"
      : mailboxes.length > 0
        ? "paused"
        : "notConnected";
  const first = (receiving[0] ?? mailboxes[0])?.address ?? null;
  return {
    channel: "email",
    status,
    detail:
      first && mailboxes.length > 1
        ? `${first} +${mailboxes.length - 1}`
        : first,
    lastMessageAt: null,
    account: undefined,
    mailboxes,
  };
}

/**
 * One state per channel. Email comes from mailboxes, since the legacy email
 * account no longer reflects whether mail is flowing.
 */
export function useChannelStates(): ChannelState[] {
  const { data } = useSuspenseQuery(orpc.channels.list.queryOptions());
  const { data: mailboxData } = useSuspenseQuery(
    orpc.mailboxes.list.queryOptions(),
  );
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const accounts = new Map(
    data.accounts.map((account) => [account.channel, account]),
  );

  return CHANNELS.filter((channel) =>
    isLocationFeatureEnabled(features, messagingProviderFeatures[channel]),
  ).map((channel): ChannelState => {
    if (channel === "email") return emailState(mailboxData.items);
    const account = accounts.get(channel);
    return {
      channel,
      status: !account
        ? "notConnected"
        : account.warning
          ? "attention"
          : account.enabled
            ? "live"
            : "paused",
      detail: account?.identifier ?? null,
      lastMessageAt: account?.lastMessageAt ?? null,
      account,
      mailboxes: [],
    };
  });
}
