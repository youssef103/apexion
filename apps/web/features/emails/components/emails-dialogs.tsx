"use client";

import { useTranslations } from "next-intl";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@systemcraft/design-system/components";
import {
  MarketingEmailProvider,
  type MailboxCampaignPlan,
} from "@systemcraft/shared";
import {
  GENERIC_MERGE_CONTACT,
  resolveMergeTokensInHtml,
} from "@systemcraft/shared";
import {
  CodeIcon,
  PenLineIcon,
  RefreshCwIcon,
  SendIcon,
  TypeIcon,
} from "lucide-react";
import { MergeInput } from "@/components/ui/merge-fields";
import { EmailPreviewLink } from "./email-preview-link";
import {
  AutosaveConflictBanner,
  AutosaveStatus,
  EmailVersionHistoryDialog,
  VersionHistoryButton,
} from "./email-autosave-ui";
import { EmailActivationNote, EmailModeSettings } from "./email-send-settings";
import {
  AudienceKind,
  SendTab,
  PROVIDER_LABELS,
  ProviderLabel,
  ErrorNote,
} from "./emails-shared";
import type { useEmailsScreen } from "./use-emails-screen";

export function EmailsDialogsA({
  ctx,
}: {
  ctx: ReturnType<typeof useEmailsScreen>;
}) {
  const {
    t,
    editorChoice,
    setEditorChoice,
    editing,
    setEditing,
    editingFields,
    setEditingFields,
    updateCampaign,
    openEditor,
    saveEditor,
    campaignAutosave,
    loadCampaignRecord,
    historyOpen,
    setHistoryOpen,
  } = ctx;
  return (
    <>
      <Dialog
        open={editorChoice !== null}
        onOpenChange={(open) => !open && setEditorChoice(null)}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("emails.editorChoiceTitle")}</DialogTitle>
            <DialogDescription>
              {t("emails.editorChoiceDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              {
                kind: "design" as const,
                title: t("emails.designEditor"),
                description: t("emails.designEditorDescription"),
                icon: PenLineIcon,
              },
              {
                kind: "code" as const,
                title: t("emails.codeEditor"),
                description: t("emails.codeEditorDescription"),
                icon: CodeIcon,
              },
              {
                kind: "plain" as const,
                title: t("emails.plainEditor"),
                description: t("emails.plainEditorDescription"),
                icon: TypeIcon,
              },
            ].map((option) => (
              <div
                key={option.kind}
                className="flex flex-col items-center gap-3 rounded-xl border p-5 text-center"
              >
                <option.icon className="size-7 text-muted-foreground" />
                <div>
                  <p className="text-sm font-semibold">{option.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {option.description}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    editorChoice && openEditor(editorChoice, option.kind)
                  }
                >
                  {t("common.select")}
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pe-8">
              <DialogTitle>{t("emails.editCampaign")}</DialogTitle>
              <div className="flex items-center gap-3">
                <AutosaveStatus
                  state={campaignAutosave.state}
                  savedAt={campaignAutosave.savedAt}
                />
                <VersionHistoryButton onClick={() => setHistoryOpen("campaign")} />
              </div>
            </div>
            <DialogDescription>
              {editing?.editor === "design"
                ? t("emails.editDesignDescription")
                : editing?.editor === "code"
                  ? t("emails.editCodeDescription")
                  : t("emails.editPlainDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {campaignAutosave.conflict ? (
              <AutosaveConflictBanner
                busy={campaignAutosave.state === "saving"}
                onReload={() =>
                  campaignAutosave.conflict &&
                  loadCampaignRecord(campaignAutosave.conflict, "adopt")
                }
                onKeepMine={() => void campaignAutosave.keepMine().catch(() => undefined)}
              />
            ) : null}
            <Field>
              <FieldLabel>{t("common.title")}</FieldLabel>
              <Input
                value={editingFields.name}
                onChange={(event) =>
                  setEditingFields({
                    ...editingFields,
                    name: event.target.value,
                  })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("emails.subjectLine")}</FieldLabel>
              <MergeInput
                value={editingFields.subject}
                maxLength={300}
                onValueChange={(subject) =>
                  setEditingFields({ ...editingFields, subject })
                }
              />
            </Field>
            {editing?.editor !== "plain" ? (
              <Field>
                <FieldLabel>{t("common.html")}</FieldLabel>
                <Textarea
                  rows={8}
                  value={editingFields.html}
                  onChange={(event) =>
                    setEditingFields({
                      ...editingFields,
                      html: event.target.value,
                    })
                  }
                />
              </Field>
            ) : null}
            {editing?.editor !== "code" ? (
              <Field>
                <FieldLabel>{t("common.plainText")}</FieldLabel>
                <Textarea
                  rows={5}
                  value={editingFields.text}
                  onChange={(event) =>
                    setEditingFields({
                      ...editingFields,
                      text: event.target.value,
                    })
                  }
                />
              </Field>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={
                !editingFields.name.trim() ||
                !editingFields.subject.trim() ||
                updateCampaign.isPending ||
                campaignAutosave.state === "saving"
              }
              onClick={() => void saveEditor()}
            >
              {t("emails.saveCampaign")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <EmailVersionHistoryDialog
        target={
          historyOpen === "campaign" && editing
            ? { kind: "campaign" as const, id: editing.campaign.id }
            : null
        }
        open={historyOpen === "campaign" && editing !== null}
        onOpenChange={(open) => !open && setHistoryOpen(null)}
        beforeRestore={() => campaignAutosave.flush(false).catch(() => undefined)}
        onRestored={(record) => loadCampaignRecord(record, "rebase")}
      />
    </>
  );
}

export function EmailsEditorDialog({
  ctx,
}: {
  ctx: ReturnType<typeof useEmailsScreen>;
}) {
  const {
    t,
    readableError,
    audienceItems,
    sendTabs,
    error,
    sendFor,
    setSendFor,
    sendTab,
    setSendTab,
    provider,
    setProvider,
    mailboxId,
    setMailboxId,
    mailboxesQuery,
    campaignPlanQuery,
    audienceKind,
    setAudienceKind,
    contactIds,
    setContactIds,
    listOrSegmentId,
    setListOrSegmentId,
    scheduleAt,
    setScheduleAt,
    reviewing,
    setReviewing,
    providersQuery,
    contactsQuery,
    smartListsQuery,
    updateCampaign,
    sendCampaign,
    providers,
    sendSupported,
    activates,
    hasAbTest,
    activateCampaign,
    canSend,
    confirmSend,
  } = ctx;
  const sendChannel = mailboxId ? "mailbox" : provider || null;
  const modeTab =
    sendTab === "batch" || sendTab === "rss" || sendTab === "smart";
  const pending =
    sendCampaign.isPending ||
    updateCampaign.isPending ||
    activateCampaign.isPending;
  const sendingMailboxes = (mailboxesQuery.data?.items ?? []).filter(
    (mailbox) => mailbox.status === "connected",
  );
  const senderItems = [
    ...providers.map((value) => ({
      value,
      label: <ProviderLabel provider={value} />,
    })),
    ...sendingMailboxes.map((mailbox) => ({
      value: `mailbox:${mailbox.id}`,
      label: t("emails.mailboxSender", { address: mailbox.address }),
    })),
  ];
  return (
    <>
      <Dialog
        open={sendFor !== null}
        onOpenChange={(open) => !open && setSendFor(null)}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>
              {sendFor?.name ?? t("emails.sendCampaign")}
            </DialogTitle>
            <DialogDescription>{t("emails.sendDescription")}</DialogDescription>
          </DialogHeader>
          {error ? <ErrorNote message={error} /> : null}
          <Tabs
            value={sendTab}
            onValueChange={(value) => {
              setSendTab(value as SendTab);
              setReviewing(false);
            }}
          >
            <TabsList variant="line" className="flex-wrap">
              {sendTabs.map((item) => (
                <TabsTrigger key={item.value} value={item.value}>
                  {item.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          {sendSupported ? (
            <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
              <div className="flex flex-col gap-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>{t("emails.senderName")}</FieldLabel>
                    <Input
                      placeholder={t("emails.senderNameExample")}
                      value={sendFor?.senderName ?? ""}
                      onChange={(event) =>
                        sendFor &&
                        setSendFor({
                          ...sendFor,
                          senderName: event.target.value,
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>{t("emails.senderEmail")}</FieldLabel>
                    <Input
                      type="email"
                      placeholder={t("emails.senderEmailExample")}
                      value={sendFor?.senderEmail ?? ""}
                      onChange={(event) =>
                        sendFor &&
                        setSendFor({
                          ...sendFor,
                          senderEmail: event.target.value,
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>{t("emails.subjectLine")}</FieldLabel>
                    <MergeInput
                      value={sendFor?.subject ?? ""}
                      maxLength={300}
                      onValueChange={(subject) =>
                        sendFor && setSendFor({ ...sendFor, subject })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>{t("emails.previewText")}</FieldLabel>
                    <MergeInput
                      placeholder={t("emails.previewTextHint")}
                      value={sendFor?.previewText ?? ""}
                      maxLength={300}
                      onValueChange={(previewText) =>
                        sendFor && setSendFor({ ...sendFor, previewText })
                      }
                    />
                  </Field>
                </div>

                <Field>
                  <FieldLabel>{t("emails.emailProvider")}</FieldLabel>
                  {providersQuery.isLoading || mailboxesQuery.isLoading ? (
                    <Skeleton className="h-9 w-full" />
                  ) : providersQuery.isError ? (
                    <ErrorNote message={readableError(providersQuery.error)} />
                  ) : senderItems.length === 0 ? (
                    <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                      {t("emails.noProvider")}
                    </p>
                  ) : (
                    <Select
                      value={mailboxId ? `mailbox:${mailboxId}` : provider}
                      items={senderItems}
                      onValueChange={(value) => {
                        if (!value) return;
                        if (value.startsWith("mailbox:")) {
                          setMailboxId(value.slice("mailbox:".length));
                        } else {
                          setMailboxId("");
                          setProvider(value as MarketingEmailProvider);
                        }
                      }}
                    >
                      <SelectTrigger
                        className="w-full"
                        aria-label={t("emails.emailProvider")}
                      >
                        <SelectValue placeholder={t("emails.selectProvider")} />
                      </SelectTrigger>
                      <SelectContent>
                        {senderItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {mailboxId ? (
                    <MailboxPlanNote
                      recipients={contactIds.length}
                      audienceIsList={audienceKind !== "contacts"}
                      plan={campaignPlanQuery.data ?? null}
                    />
                  ) : null}
                </Field>

                {sendFor && modeTab ? (
                  <EmailModeSettings
                    campaign={sendFor}
                    mode={sendTab}
                    channel={sendChannel}
                  />
                ) : null}
                {activates ? (
                  <EmailActivationNote
                    abTest={hasAbTest}
                    mode={modeTab ? sendTab : null}
                    channel={sendChannel}
                    contactsOnly={audienceKind !== "contacts"}
                  />
                ) : null}

                {sendTab === "schedule" ? (
                  <Field>
                    <FieldLabel>{t("emails.scheduleTime")}</FieldLabel>
                    <Input
                      type="datetime-local"
                      value={scheduleAt}
                      onChange={(event) => setScheduleAt(event.target.value)}
                    />
                  </Field>
                ) : null}

                <div className="flex flex-col gap-3 rounded-xl border p-4">
                  <div>
                    <p className="text-sm font-medium">
                      {t("emails.recipient")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("emails.recipientHint")}
                    </p>
                  </div>
                  <RadioGroup
                    value={audienceKind}
                    onValueChange={(value) =>
                      value && setAudienceKind(value as AudienceKind)
                    }
                    className="flex flex-wrap gap-x-5 gap-y-2"
                  >
                    {audienceItems.map((item) => (
                      <label
                        key={item.value}
                        className="flex cursor-pointer items-center gap-2 text-sm"
                      >
                        <RadioGroupItem value={item.value} />
                        {item.label}
                      </label>
                    ))}
                  </RadioGroup>

                  {audienceKind === "contacts" ? (
                    <div className="max-h-44 overflow-y-auto rounded-lg border">
                      {contactsQuery.isLoading ? (
                        <div className="flex flex-col gap-2 p-3">
                          <Skeleton className="h-5 w-full" />
                          <Skeleton className="h-5 w-full" />
                          <Skeleton className="h-5 w-2/3" />
                        </div>
                      ) : contactsQuery.isError ? (
                        <p className="p-3 text-sm text-destructive">
                          {readableError(contactsQuery.error)}
                        </p>
                      ) : !contactsQuery.data?.contacts.length ? (
                        <p className="p-3 text-sm text-muted-foreground">
                          {t("emails.noContacts")}
                        </p>
                      ) : (
                        contactsQuery.data.contacts.map((contact) => (
                          <label
                            key={contact.id}
                            className="flex cursor-pointer items-center gap-2 border-b px-3 py-2 text-sm last:border-b-0"
                          >
                            <Checkbox
                              checked={contactIds.includes(contact.id)}
                              onCheckedChange={(checked) =>
                                setContactIds((current) =>
                                  checked
                                    ? [...current, contact.id]
                                    : current.filter((id) => id !== contact.id),
                                )
                              }
                            />
                            {contact.name}
                          </label>
                        ))
                      )}
                    </div>
                  ) : audienceKind === "smartList" ? (
                    smartListsQuery.isLoading ? (
                      <Skeleton className="h-9 w-full" />
                    ) : smartListsQuery.data?.smartLists.length ? (
                      <Select
                        value={listOrSegmentId}
                        onValueChange={(value) =>
                          setListOrSegmentId(value ?? "")
                        }
                      >
                        <SelectTrigger
                          className="w-full"
                          aria-label={t("emails.smartList")}
                        >
                          <SelectValue
                            placeholder={t("emails.selectSmartList")}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {smartListsQuery.data.smartLists.map((list) => (
                            <SelectItem key={list.id} value={list.id}>
                              {list.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {t("emails.noSmartLists")}
                      </p>
                    )
                  ) : (
                    <Field>
                      <FieldLabel>
                        {
                          audienceItems.find(
                            (item) => item.value === audienceKind,
                          )?.label
                        }{" "}
                        id
                      </FieldLabel>
                      <Input
                        value={listOrSegmentId}
                        onChange={(event) =>
                          setListOrSegmentId(event.target.value)
                        }
                        placeholder={t("emails.enterId")}
                      />
                      <p className="text-xs text-muted-foreground">
                        Enter the id of the{" "}
                        {audienceItems
                          .find((item) => item.value === audienceKind)
                          ?.label.toLowerCase()}{" "}
                        to send to.
                      </p>
                    </Field>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold">
                    {t("emails.preview")}
                  </h4>
                  {sendFor ? (
                    <EmailPreviewLink
                      getHtml={() =>
                        resolveMergeTokensInHtml(sendFor.html, {
                          contact: GENERIC_MERGE_CONTACT,
                        })
                      }
                    />
                  ) : null}
                </div>
                <div className="rounded-lg border bg-background p-4">
                  <p className="text-sm font-medium">
                    {sendFor?.subject || t("emails.yourSubjectLine")}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {sendFor?.previewText || t("emails.previewTextPlaceholder")}
                  </p>
                  <div className="mt-4 space-y-2">
                    <div className="h-2 rounded bg-muted" />
                    <div className="h-2 rounded bg-muted" />
                    <div className="h-2 w-2/3 rounded bg-muted" />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {activates
                    ? t("emails.dispatch.previewNote")
                    : sendTab === "schedule"
                      ? t("emails.scheduleNote")
                      : t("emails.sendNote")}
                </p>
              </div>
            </div>
          ) : null}

          {reviewing ? (
            <div className="rounded-xl border bg-muted/40 p-4 text-sm">
              <p className="font-medium">{t("emails.reviewSend")}</p>
              <ul className="mt-2 flex flex-col gap-1 text-muted-foreground">
                <li>
                  Campaign:{" "}
                  <span className="text-foreground">{sendFor?.name}</span>
                </li>
                <li>
                  Provider:{" "}
                  <span className="text-foreground">
                    {mailboxId
                      ? (sendingMailboxes.find((m) => m.id === mailboxId)
                          ?.address ?? "—")
                      : provider
                        ? PROVIDER_LABELS[provider]
                        : "—"}
                  </span>
                </li>
                <li>
                  Timing:{" "}
                  <span className="text-foreground">
                    {modeTab
                      ? (sendTabs.find((item) => item.value === sendTab)?.label ?? "")
                      : sendTab === "schedule"
                        ? scheduleAt
                          ? new Date(scheduleAt).toLocaleString()
                          : t("emails.notSet")
                        : t("emails.sendNow")}
                    {hasAbTest ? ` · ${t("emails.abTest.title")}` : null}
                  </span>
                </li>
                <li>
                  Recipients:{" "}
                  <span className="text-foreground">
                    {audienceKind === "contacts"
                      ? t("emails.contactsCount", { count: contactIds.length })
                      : listOrSegmentId || "—"}
                  </span>
                </li>
              </ul>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setSendFor(null)}>
              {t("common.cancel")}
            </Button>
            {reviewing ? (
              <>
                <Button variant="outline" onClick={() => setReviewing(false)}>
                  {t("common.back")}
                </Button>
                <Button
                  disabled={pending}
                  onClick={() => void confirmSend()}
                >
                  {pending ? (
                    <RefreshCwIcon className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <SendIcon className="size-4" />
                  )}
                  {activates
                    ? hasAbTest
                      ? t("emails.dispatch.startAb")
                      : t("emails.dispatch.start")
                    : sendTab === "schedule"
                      ? t("emails.scheduleCampaign")
                      : t("emails.sendNow")}
                </Button>
              </>
            ) : (
              <Button disabled={!canSend} onClick={() => setReviewing(true)}>
                {t("emails.reviewAndSend")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** How a campaign through a mailbox will be paced under its daily limit. */
function MailboxPlanNote({
  recipients,
  audienceIsList,
  plan,
}: {
  recipients: number;
  audienceIsList: boolean;
  plan: MailboxCampaignPlan | null;
}) {
  const t = useTranslations("marketing");
  if (audienceIsList) {
    return (
      <p className="text-sm text-destructive">
        {t("emails.mailboxNeedsContacts")}
      </p>
    );
  }
  if (!plan || recipients === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("emails.mailboxPaced")}
      </p>
    );
  }
  if (plan.perDay === 0) {
    return (
      <p className="text-sm text-destructive">{t("emails.mailboxNoShare")}</p>
    );
  }
  return (
    <p
      role="status"
      className={
        plan.throttled
          ? "rounded-md bg-amber-500/10 px-3 py-2 text-sm text-warning-text"
          : "text-sm text-muted-foreground"
      }
    >
      {plan.throttled
        ? t("emails.mailboxThrottled", {
            recipients: plan.recipients,
            now: plan.availableNow,
            perDay: plan.perDay,
            days: plan.days,
          })
        : t("emails.mailboxFitsToday", { recipients: plan.recipients })}
    </p>
  );
}
