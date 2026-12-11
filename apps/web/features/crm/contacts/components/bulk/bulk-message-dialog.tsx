"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  CRM_BULK_ACTION_LIMIT,
  EMAIL_FROM_NAME_MAX_LENGTH,
  EMAIL_HTML_MAX_LENGTH,
  emailFromNameSchema,
  type CrmBulkMessageChannel,
  type CrmBulkResult,
  type CrmContact,
} from "@systemcraft/shared";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
} from "@systemcraft/design-system/components";
import { Input } from "@systemcraft/design-system/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/ui/select";
import { Textarea } from "@systemcraft/design-system/ui/textarea";
import { RichTextEditor } from "@/components/ui/rich-text/rich-text-editor";
import { emailHtmlToText, sanitizeEmailHtml } from "@/lib/email/email-html";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";
import { BulkOutcome, bulkReasonLabel } from "./bulk-outcome";

export type BulkMessageMode = CrmBulkMessageChannel | "reviews";

const CHANNEL_LABEL_KEYS: Record<CrmBulkMessageChannel, string> = {
  sms: "bulkChannelSms",
  whatsapp: "bulkChannelWhatsapp",
  email: "bulkChannelEmail",
};

const REVIEW_CHANNELS: readonly CrmBulkMessageChannel[] = [
  "sms",
  "whatsapp",
  "email",
];

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

type Props = {
  mode: BulkMessageMode | null;
  onOpenChange: (open: boolean) => void;
  selectedIds: readonly string[];
  records: ReadonlyMap<string, CrmContact>;
  /** Channels whose feature is on; the review request offers only these. */
  enabledChannels: Readonly<Record<CrmBulkMessageChannel, boolean>>;
  onFinished: (result: CrmBulkResult) => void;
};

/**
 * Composes one message for the selection on SMS, WhatsApp or email, or a
 * review request (the same message plus a review link). The server checks
 * every contact again before sending; the preview here shows who will be
 * skipped and why, so nothing is sent to a contact under Do Not Disturb, a
 * contact without an address, or on a channel that is off.
 */
export function BulkMessageDialog({
  mode,
  onOpenChange,
  selectedIds,
  records,
  enabledChannels,
  onFinished,
}: Props) {
  const open = mode !== null;
  // Remount per open so a draft never leaks between modes or selections.
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {mode !== null && (
        <BulkMessageForm
          key={`${mode}:${selectedIds.length}`}
          mode={mode}
          onOpenChange={onOpenChange}
          selectedIds={selectedIds}
          records={records}
          enabledChannels={enabledChannels}
          onFinished={onFinished}
        />
      )}
    </Dialog>
  );
}

function BulkMessageForm({
  mode,
  onOpenChange,
  selectedIds,
  records,
  enabledChannels,
  onFinished,
}: Omit<Props, "mode"> & { mode: BulkMessageMode }) {
  const t = useTranslations("crm");
  const isReview = mode === "reviews";
  const firstEnabled =
    REVIEW_CHANNELS.find((channel) => enabledChannels[channel]) ?? "email";
  const [reviewChannel, setReviewChannel] =
    useState<CrmBulkMessageChannel>(firstEnabled);
  const channel: CrmBulkMessageChannel = isReview ? reviewChannel : mode;
  const [subject, setSubject] = useState(
    isReview ? t("bulkReviewSubject") : "",
  );
  const [body, setBody] = useState(isReview ? t("bulkReviewBody") : "");
  // A plain email (not a review request) is written in the rich-text editor
  // and sent as HTML; the server sanitizes it and writes the text version.
  const rich = mode === "email";
  const [bodyHtml, setBodyHtml] = useState("");
  const [fromName, setFromName] = useState("");
  const { data: mailboxes } = useQuery({
    ...orpc.mailboxes.list.queryOptions(),
    enabled: rich,
    retry: false,
    staleTime: 60_000,
  });
  const defaultMailbox =
    mailboxes?.items.find(
      (mailbox) => mailbox.isDefault && mailbox.status === "connected",
    ) ?? null;
  const [reviewLink, setReviewLink] = useState("");
  const [working, setWorking] = useState(false);
  // `working` only updates on the next render, so two quick clicks could both
  // send; this flips at once.
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CrmBulkResult | null>(null);

  const overLimit = selectedIds.length > CRM_BULK_ACTION_LIMIT;
  const preview = useQuery({
    ...orpc.crm.previewBulkMessage.queryOptions({
      input: { contactIds: [...selectedIds], channel },
    }),
    enabled: !overLimit && result === null,
    staleTime: 0,
    gcTime: 0,
  });
  const ready =
    preview.data?.results.filter((item) => item.status === "ready").length ?? 0;
  const skipped =
    preview.data?.results.filter((item) => item.status === "skipped") ?? [];

  const trimmedBody = rich
    ? emailHtmlToText(sanitizeEmailHtml(bodyHtml))
    : body.trim();
  const trimmedFromName = fromName.trim();
  const fromNameOk =
    !rich ||
    trimmedFromName === "" ||
    emailFromNameSchema.safeParse(trimmedFromName).success;
  const linkOk = !isReview || isHttpUrl(reviewLink.trim());
  const subjectOk = channel !== "email" || subject.trim() !== "";
  const canSend =
    !working &&
    !overLimit &&
    ready > 0 &&
    trimmedBody !== "" &&
    linkOk &&
    subjectOk &&
    fromNameOk;

  const title =
    mode === "reviews"
      ? t("requestReviews")
      : mode === "sms"
        ? t("sendSms")
        : mode === "whatsapp"
          ? t("sendWhatsapp")
          : t("sendEmail");

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setWorking(true);
    setError(null);
    const message = isReview
      ? `${trimmedBody}\n\n${reviewLink.trim()}`
      : trimmedBody;
    const [sendError, sent] = await safe(
      client.crm.sendBulkMessage({
        contactIds: [...selectedIds],
        channel,
        ...(channel === "email" ? { subject: subject.trim() } : {}),
        ...(rich
          ? {
              body: "",
              bodyHtml,
              ...(trimmedFromName ? { fromName: trimmedFromName } : {}),
            }
          : { body: message }),
      }),
    );
    sending.current = false;
    setWorking(false);
    if (!sent) {
      setError(
        crmErrorMessage(sendError, t("theMessagesCouldnTBeSentTryAgain")),
      );
      return;
    }
    setResult(sent);
    onFinished(sent);
  };

  return (
    <DialogContent showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {t("bulkMessageDescription", { count: selectedIds.length })}
        </DialogDescription>
      </DialogHeader>
      {result !== null ? (
        <>
          <BulkOutcome result={result} records={records} />
          <p className="text-sm text-muted-foreground">
            {t("bulkMessageQueuedNote")}
          </p>
          <DialogFooter>
            <DialogClose render={<Button />}>{t("done")}</DialogClose>
          </DialogFooter>
        </>
      ) : (
        <>
          {isReview && (
            <Field>
              <FieldLabel htmlFor="bulk-message-channel">
                {t("bulkSendVia")}
              </FieldLabel>
              <Select
                value={reviewChannel}
                onValueChange={(value) => {
                  if (value !== null)
                    setReviewChannel(value as CrmBulkMessageChannel);
                }}
              >
                <SelectTrigger id="bulk-message-channel" className="w-full">
                  <SelectValue>
                    {(value: unknown) =>
                      t(CHANNEL_LABEL_KEYS[value as CrmBulkMessageChannel])
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {REVIEW_CHANNELS.map((option) => (
                    <SelectItem
                      key={option}
                      value={option}
                      disabled={!enabledChannels[option]}
                    >
                      {t(CHANNEL_LABEL_KEYS[option])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          {channel === "email" && (
            <Field>
              <FieldLabel htmlFor="bulk-message-subject">
                {t("subject")}
              </FieldLabel>
              <Input
                id="bulk-message-subject"
                value={subject}
                maxLength={300}
                onChange={(event) => setSubject(event.target.value)}
              />
            </Field>
          )}
          {rich && (
            <Field>
              <FieldLabel htmlFor="bulk-message-from-name">
                {t("bulkFromName")}
              </FieldLabel>
              <Input
                id="bulk-message-from-name"
                value={fromName}
                maxLength={EMAIL_FROM_NAME_MAX_LENGTH}
                placeholder={defaultMailbox?.displayName ?? ""}
                aria-invalid={!fromNameOk || undefined}
                onChange={(event) => setFromName(event.target.value)}
              />
              {!fromNameOk && (
                <FieldError>{t("bulkFromNameInvalid")}</FieldError>
              )}
            </Field>
          )}
          <Field>
            <FieldLabel
              htmlFor={rich ? undefined : "bulk-message-body"}
              id="bulk-message-body-label"
            >
              {t("message")}
            </FieldLabel>
            {rich ? (
              <RichTextEditor
                ai="email"
                value={bodyHtml}
                onChange={setBodyHtml}
                ariaLabel={t("message")}
                labelledBy="bulk-message-body-label"
                minHeight="9rem"
                strike={false}
                mergeFields
                maxHtmlLength={EMAIL_HTML_MAX_LENGTH}
              />
            ) : (
              <Textarea
                id="bulk-message-body"
                value={body}
                maxLength={4000}
                rows={5}
                onChange={(event) => setBody(event.target.value)}
              />
            )}
          </Field>
          {isReview && (
            <Field>
              <FieldLabel htmlFor="bulk-message-review-link">
                {t("bulkReviewLink")}
              </FieldLabel>
              <Input
                id="bulk-message-review-link"
                type="url"
                inputMode="url"
                value={reviewLink}
                placeholder="https://"
                onChange={(event) => setReviewLink(event.target.value)}
              />
            </Field>
          )}
          <div className="flex flex-col gap-1.5 text-sm" aria-live="polite">
            {overLimit ? (
              <p className="text-destructive">
                {t("bulkLimitExceeded", { limit: CRM_BULK_ACTION_LIMIT })}
              </p>
            ) : preview.isPending ? (
              <p className="text-muted-foreground">{t("bulkChecking")}</p>
            ) : preview.isError ? (
              <p className="text-destructive">{t("bulkCheckFailed")}</p>
            ) : (
              <>
                <p className="font-medium">
                  {t("bulkWillSend", {
                    ready,
                    total: selectedIds.length,
                  })}
                </p>
                {skipped.length > 0 && (
                  <ul className="flex flex-col gap-0.5 text-muted-foreground">
                    {skipped.map((item) => (
                      <li key={item.contactId}>
                        {t("bulkSkippedLine", {
                          name:
                            records.get(item.contactId)?.name ?? item.contactId,
                          reason: bulkReasonLabel(item.reason, t),
                        })}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          {error !== null && <FieldError>{error}</FieldError>}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={!canSend} onClick={() => void send()}>
              {working ? t("bulkSending") : t("send")}
            </Button>
          </DialogFooter>
        </>
      )}
    </DialogContent>
  );
}
