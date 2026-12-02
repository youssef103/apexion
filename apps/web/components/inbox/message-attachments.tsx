import type { Attachment } from "@systemcraft/shared";

/** Private objects are served through an owner-checked redirect. */
function attachmentUrl(key: string): string {
  return `/attachments/${key.split("/").map(encodeURIComponent).join("/")}`;
}

export function MessageAttachments({
  attachments,
}: {
  attachments: readonly Attachment[];
}) {
  if (attachments.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {attachments.map((attachment) =>
        attachment.mime.startsWith("image/") ? (
          <a
            key={attachment.key}
            href={attachmentUrl(attachment.key)}
            target="_blank"
            rel="noreferrer"
            className="block overflow-hidden rounded-lg ring-1 ring-foreground/10"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={attachmentUrl(attachment.key)}
              alt={attachment.name}
              loading="lazy"
              decoding="async"
              className="max-h-48 max-w-56 object-cover"
            />
          </a>
        ) : (
          <a
            key={attachment.key}
            href={attachmentUrl(attachment.key)}
            target="_blank"
            rel="noreferrer"
            className="rounded-md bg-foreground/10 px-2 py-1 text-xs underline"
          >
            {attachment.name}
          </a>
        ),
      )}
    </div>
  );
}
