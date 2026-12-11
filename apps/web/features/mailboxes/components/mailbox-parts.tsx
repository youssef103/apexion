"use client";

import {
  OAUTH_MAILBOX_PROVIDERS,
  type Mailbox,
  type MailboxProvider,
  type OAuthMailboxProvider,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { Badge } from "@systemcraft/design-system/components";
import { ProviderLogo } from "@/components/ui/provider-logo";

export function MailboxProviderMark({
  provider,
}: {
  provider: MailboxProvider;
}) {
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted"
    >
      <ProviderLogo provider={provider} />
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
