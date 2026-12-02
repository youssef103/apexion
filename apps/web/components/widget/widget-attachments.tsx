"use client";

import type { Attachment } from "@systemcraft/shared";
import { useQuery } from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { visitorOrpc } from "@/lib/widget/visitor-client";

/** One private object, resolved to a short-lived URL for this visitor only. */
function AttachmentItem({ attachment }: { attachment: Attachment }) {
  const t = useTranslations("widget");
  const { data, isLoading } = useQuery(
    visitorOrpc.widget.getAttachmentUrl.queryOptions({
      input: { key: attachment.key },
      staleTime: 30 * 60_000,
      retry: false,
    }),
  );
  if (isLoading || !data) {
    return (
      <span className="inline-flex size-24 items-center justify-center rounded-lg bg-foreground/10 text-xs text-muted-foreground">
        …
      </span>
    );
  }
  const image = attachment.mime.startsWith("image/");
  const label = image
    ? t("chat.previewAttachment", { name: attachment.name })
    : t("chat.downloadAttachment", { name: attachment.name });
  return (
    <a
      href={data.url}
      target="_blank"
      rel="noreferrer"
      download={image ? undefined : attachment.name}
      title={label}
      aria-label={label}
      className="block overflow-hidden rounded-lg ring-1 ring-foreground/10 hover:ring-foreground/25"
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={data.url}
          alt={attachment.name}
          loading="lazy"
          decoding="async"
          className="size-24 bg-foreground/5 object-contain"
        />
      ) : (
        <span className="flex h-20 w-28 flex-col items-center justify-center gap-1 bg-foreground/5 px-2 text-center">
          <DownloadIcon className="size-4" aria-hidden />
          <span className="line-clamp-2 text-[11px] break-all">
            {attachment.name}
          </span>
        </span>
      )}
    </a>
  );
}

export function WidgetAttachments({
  attachments,
}: {
  attachments?: readonly Attachment[];
}) {
  if (!attachments?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {attachments.map((attachment) => (
        <AttachmentItem key={attachment.key} attachment={attachment} />
      ))}
    </div>
  );
}
