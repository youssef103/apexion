"use client";

import {
  type AttachmentInput,
  attachmentMimeSchema,
  MESSAGE_MAX_LENGTH,
  messageBodySchema,
} from "@systemcraft/shared";
import { ArrowUpIcon, PaperclipIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { cn } from "@/lib/utils";
import { visitorClient } from "@/lib/widget/visitor-client";

export function WidgetComposer({
  onSend,
  onTyping,
  autoFocus = false,
}: {
  /** Resolves to `false` when the message wasn't sent, to put it back. */
  onSend?: (
    body: string,
    attachments?: AttachmentInput[],
  ) => Promise<boolean> | void;
  onTyping?: (typing: boolean) => void;
  autoFocus?: boolean;
}) {
  const t = useTranslations("widget");
  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState<AttachmentInput[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tooLong = body.trim().length > MESSAGE_MAX_LENGTH;
  const canSend =
    (body.trim().length > 0 || attachments.length > 0) &&
    !tooLong &&
    !uploading;
  const shownError = tooLong
    ? messageBodySchema.safeParse(body).error?.issues[0]?.message
    : error;

  async function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!files.length) return;
    setError(null);
    setUploading(true);
    try {
      for (const file of files) {
        const mime = attachmentMimeSchema.safeParse(file.type);
        if (!mime.success) {
          throw new Error(t("composer.unsupportedType", { name: file.name }));
        }
        const upload = await visitorClient.widget.createAttachmentUpload({
          name: file.name,
          mime: mime.data,
          size: file.size,
        });
        const response = await fetch(upload.uploadUrl, {
          method: "PUT",
          headers: upload.headers,
          body: file,
        });
        if (!response.ok)
          throw new Error(t("composer.uploadFailedFor", { name: file.name }));
        setAttachments((current) => [
          ...current,
          {
            key: upload.key,
            name: file.name,
            mime: mime.data,
            size: file.size,
          },
        ]);
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("composer.uploadFailed"),
      );
    } finally {
      setUploading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;
    const text = body.trim();
    onTyping?.(false);
    const sentAttachments = attachments;
    setBody("");
    setAttachments([]);
    setError(null);
    void Promise.resolve(onSend?.(text, sentAttachments)).then((sent) => {
      if (sent === false) {
        setBody((current) => (current.trim() ? current : text));
        setAttachments((current) =>
          current.length ? current : sentAttachments,
        );
      }
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      {attachments.length ? (
        <div className="flex flex-wrap gap-1.5">
          {attachments.map((file) => (
            <button
              key={file.key}
              type="button"
              onClick={() =>
                setAttachments((current) =>
                  current.filter((item) => item.key !== file.key),
                )
              }
              className="inline-flex max-w-full items-center gap-1 rounded-md bg-foreground/10 px-2 py-1 text-[11px]"
            >
              <span className="truncate">{file.name}</span>
              <XIcon className="size-3 shrink-0" aria-hidden />
              <span className="sr-only">
                {t("composer.removeAttachment", { name: file.name })}
              </span>
            </button>
          ))}
        </div>
      ) : null}
      <form
        onSubmit={submit}
        className={cn(
          "flex items-center gap-2 rounded-xl border bg-background py-1 ps-3.5 pe-1 transition-colors focus-within:border-foreground/30 dark:bg-input/30",
          shownError && "border-destructive focus-within:border-destructive",
        )}
      >
        <label htmlFor="widget-message" className="sr-only">
          {t("composer.messageLabel")}
        </label>
        <input
          id="widget-message"
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            setError(null);
            onTyping?.(event.target.value.trim().length > 0);
          }}
          onBlur={() => onTyping?.(false)}
          placeholder={t("composerPlaceholder")}
          autoComplete="off"
          autoFocus={autoFocus}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={shownError ? "widget-message-error" : undefined}
          className="h-8 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
        />
        <label
          htmlFor="widget-attach"
          className={cn(
            "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            uploading && "cursor-not-allowed text-muted-foreground/60",
          )}
        >
          <PaperclipIcon className="size-4" aria-hidden />
          <span className="sr-only">{t("composer.attachFile")}</span>
          <input
            id="widget-attach"
            type="file"
            multiple
            accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
            className="sr-only"
            onChange={onFiles}
            disabled={uploading}
            aria-label={t("composer.attachImageOrPdf")}
          />
        </label>
        <button
          type="submit"
          aria-label={t("send")}
          disabled={!canSend}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-(--widget-accent) text-(--widget-accent-foreground) transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--widget-accent)/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100!"
        >
          <ArrowUpIcon className="size-4" aria-hidden />
        </button>
      </form>
      {uploading ? (
        <p className="px-1 text-xs text-muted-foreground">
          {t("common.uploading")}
        </p>
      ) : null}
      {shownError ? (
        <p
          id="widget-message-error"
          role="alert"
          className="px-1 text-xs text-destructive"
        >
          {shownError}
        </p>
      ) : null}
    </div>
  );
}
