"use client";

import { Button } from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { SettingsRow } from "@/components/dashboard/settings-section";
import { Link } from "@/i18n/navigation";
import { settingsSectionRoute } from "@/lib/routes";
import type { ChannelState } from "./channel-state";

/** Email lives in mailboxes: several providers and addresses, managed in Settings. */
export function EmailChannel({ state }: { state: ChannelState }) {
  const t = useTranslations("channels");
  const manage = (
    <Button
      size="sm"
      variant={state.mailboxes.length ? "outline" : "default"}
      nativeButton={false}
      render={<Link href={settingsSectionRoute("email-services")} />}
    >
      {state.mailboxes.length
        ? t("email.openMailboxes")
        : t("email.addMailbox")}
    </Button>
  );

  if (state.mailboxes.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="max-w-[60ch] text-sm text-muted-foreground">
          {t("email.movedToMailboxes")}
        </p>
        {manage}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="@container divide-y overflow-hidden rounded-xl ring-1 ring-foreground/10">
        {state.mailboxes.map((mailbox) => (
          <SettingsRow
            key={mailbox.id}
            label={mailbox.address}
            description={t(`email.mailboxStatus.${mailbox.status}`)}
          >
            <p className="text-sm text-muted-foreground">
              {mailbox.canReceive
                ? (mailbox.inboundFolderName ?? t("email.noFolder"))
                : t("email.sendOnly")}
            </p>
          </SettingsRow>
        ))}
      </div>
      <div>{manage}</div>
    </div>
  );
}
