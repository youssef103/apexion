"use client";

import {
  OAUTH_MAILBOX_PROVIDERS,
  type Mailbox,
  type MailboxProvider,
  type OAuthMailboxProvider,
} from "@systemcraft/shared";
import { MailIcon, SendIcon, ServerIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@systemcraft/design-system/components";
import { CalendarProviderIcon } from "@/components/ui/calendar-provider-icon";

export function MailboxProviderMark({
  provider,
}: {
  provider: MailboxProvider;
}) {
  const icon =
    provider === "google" ? (
      <CalendarProviderIcon provider="google" />
    ) : provider === "outlook" ? (
      <CalendarProviderIcon provider="microsoft" />
    ) : provider === "yahoo" ? (
      // Yahoo's brand purple on a generic mail glyph, not Yahoo's logo.
      <MailIcon aria-hidden className="size-5 text-[#6001d2]" />
    ) : provider === "imap" ? (
      <MailIcon aria-hidden className="size-5 text-muted-foreground" />
    ) : provider === "smtp" ? (
      <ServerIcon aria-hidden className="size-5 text-muted-foreground" />
    ) : (
      <SendIcon aria-hidden className="size-5 text-muted-foreground" />
    );
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted"
    >
      {icon}
    </span>
  );
}

export function MailboxStatusBadge({ mailbox }: { mailbox: Mailbox }) {
  const t = useTranslations("settings");
  switch (mailbox.status) {
    case "connected":
      return <Badge variant="outline">{t("mailboxes.statusConnected")}</Badge>;
    case "needs_reconnect":
      return (
        <Badge variant="destructive">
          {t("mailboxes.statusNeedsReconnect")}
        </Badge>
      );
    case "disconnected":
      return (
        <Badge variant="secondary">{t("mailboxes.statusDisconnected")}</Badge>
      );
    default: {
      const unhandled: never = mailbox.status;
      return unhandled;
    }
  }
}

/** Owner-facing reason from a MAILBOX_CONNECTION_FAILED error, if it is one. */
export function connectionFailureReason(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const { code, data } = error as { code?: unknown; data?: unknown };
  if (code !== "MAILBOX_CONNECTION_FAILED") return null;
  if (typeof data !== "object" || data === null) return null;
  const { reason } = data as { reason?: unknown };
  return typeof reason === "string" ? reason : null;
}

export const OAUTH_START: Record<OAuthMailboxProvider, string> = {
  outlook: "/auth/mailboxes/outlook/start",
  google: "/auth/mailboxes/google/start",
  yahoo: "/auth/mailboxes/yahoo/start",
};

/** True for mailboxes that reconnect through the provider's sign-in page. */
export function isOAuthMailbox(
  provider: MailboxProvider,
): provider is OAuthMailboxProvider {
  return (OAUTH_MAILBOX_PROVIDERS as readonly string[]).includes(provider);
}
