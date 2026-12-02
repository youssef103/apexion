"use client";

import { useState } from "react";
import type { MediaFile } from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { inlinePreviewKind } from "@/lib/media/preview-kind";
import { MediaKindIcon } from "./media-shared";

type Variant = "tile" | "row";

/**
 * The grid never downloads a file to invent a thumbnail. Photos already are
 * an image, so they can show. Everything else uses the file-type icon until
 * a stored thumbnail exists.
 */
export function FileThumbnail({
  file,
  variant,
}: {
  file: MediaFile;
  variant: Variant;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const kind = inlinePreviewKind(file);
  const frame =
    variant === "tile"
      ? "size-full object-cover"
      : "size-10 rounded object-cover";

  if (kind === "image" && !imageFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={file.downloadUrl}
        alt=""
        loading="lazy"
        decoding="async"
        className={frame}
        onError={() => setImageFailed(true)}
      />
    );
  }

  return <KindMark kind={file.kind} variant={variant} />;
}

function KindMark({
  kind,
  variant,
}: {
  kind: MediaFile["kind"];
  variant: Variant;
}) {
  return (
    <span
      className={cn(
        "grid place-items-center text-muted-foreground",
        variant === "tile" ? "size-full" : "size-10 rounded bg-muted",
      )}
    >
      <MediaKindIcon
        kind={kind}
        className={variant === "tile" ? "size-10" : "size-5"}
      />
    </span>
  );
}
