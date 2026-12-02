"use client";

import {
  ChannelNotConnectedError,
  ChannelRejectedError,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import type { Channel } from "./channel-meta";

type ActionKey = "connectFailed" | "toggleFailed" | "disconnectFailed";

/**
 * Turns a mutation failure into copy in one place: contracted provider
 * rejections by reason, then the server's own message, then the action's
 * recovery line.
 */
export function useChannelErrorText() {
  const t = useTranslations("channels");

  return (error: unknown, channel: Channel, fallbackKey: ActionKey): string => {
    const name = t(`${channel}.title`);
    if (error instanceof ChannelRejectedError) {
      return t(
        error.data.reason === "token" ? "rejectedToken" : "rejectedOwnership",
        { name },
      );
    }
    if (error instanceof ChannelNotConnectedError) {
      return t("connectFirst", { name });
    }
    if (error instanceof Error) {
      const message = error.message.trim();
      // Unwrapped failures arrive as the framework's generic string.
      if (message && message !== "Internal Server Error") return message;
    }
    return t(fallbackKey, { name });
  };
}
