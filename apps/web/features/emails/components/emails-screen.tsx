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

export function EmailsScreen() {
  const ctx = useEmailsScreen();
  const { error } = ctx;
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <EmailsHeader ctx={ctx} />

      {error ? <ErrorNote message={error} /> : null}

      <EmailsStatisticsTab ctx={ctx} />

      <EmailsCampaignsTab ctx={ctx} />

      <EmailsTemplatesTab ctx={ctx} />

      <EmailsDialogsA ctx={ctx} />

      <EmailsEditorDialog ctx={ctx} />

      <EmailsDialogsB ctx={ctx} />
    </div>
  );
}
