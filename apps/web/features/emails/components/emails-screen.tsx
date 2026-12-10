"use client";

import { ErrorNote } from "./emails-shared";
import { useEmailsScreen } from "./use-emails-screen";
import { EmailsHeader } from "./emails-sections";
import {
  EmailsStatisticsTab,
  EmailsCampaignsTab,
  EmailsTemplatesTab,
} from "./emails-tabs";
import { EmailsDialogsA, EmailsEditorDialog } from "./emails-dialogs";
import { EmailsDialogsB } from "./emails-dialogs-more";
import { EmailCampaignReport } from "./email-campaign-report";
import { EmailsDeliverabilityTab } from "./email-deliverability";
import { MoveToFolderDialog } from "./email-folders";
import { EmailAbTestDialog, EmailResendDialog } from "./email-send-settings";

export function EmailsScreen() {
  const ctx = useEmailsScreen();
  const { error, tab, moveTarget, setMoveTarget, abTestFor, setAbTestFor, resendFor, setResendFor } = ctx;
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <EmailsHeader ctx={ctx} />

      {error ? <ErrorNote message={error} /> : null}

      <EmailsStatisticsTab ctx={ctx} />

      <EmailsCampaignsTab ctx={ctx} />

      <EmailsTemplatesTab ctx={ctx} />

      {tab === "deliverability" ? <EmailsDeliverabilityTab /> : null}

      <EmailsDialogsA ctx={ctx} />

      <EmailsEditorDialog ctx={ctx} />

      <EmailsDialogsB ctx={ctx} />

      <EmailCampaignReport ctx={ctx} />

      <MoveToFolderDialog target={moveTarget} onClose={() => setMoveTarget(null)} />

      <EmailAbTestDialog campaign={abTestFor} onClose={() => setAbTestFor(null)} />

      <EmailResendDialog campaign={resendFor} onClose={() => setResendFor(null)} />
    </div>
  );
}
