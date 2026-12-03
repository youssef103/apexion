"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { MediaFile } from "@systemcraft/shared";
import { SafeStreamdown } from "@/components/chat/safe-streamdown";
import {
  inlinePreviewKind,
  TEXT_PREVIEW_MAX_BYTES,
} from "@/lib/media/preview-kind";
import { MediaKindIcon } from "./media-shared";

type TextState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; text: string }
  | { status: "error" }
  | { status: "too-large" };

export function FilePreview({ file, zoom }: { file: MediaFile; zoom: number }) {
  const t = useTranslations("media");
  const kind = inlinePreviewKind(file);
  const scale = zoom / 100;
  const [text, setText] = useState<TextState>({ status: "idle" });
  const readable = kind === "text" || kind === "markdown";
  const tooLarge = readable && file.size > TEXT_PREVIEW_MAX_BYTES;

  useEffect(() => {
    if (!readable || tooLarge) return;
    const controller = new AbortController();
    void fetch(`/api/media/${file.id}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("preview");
        setText({ status: "ready", text: await response.text() });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        setText({ status: "error" });
      });
    return () => controller.abort();
  }, [file.id, readable, tooLarge]);

  if (kind === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={file.downloadUrl}
        alt={file.altText || file.name}
        decoding="async"
        style={{ width: `${scale * 100}%`, maxWidth: "none" }}
        className="mx-auto h-auto max-h-none object-contain"
      />
    );
  }

  if (kind === "video") {
    return (
      <video
        src={file.downloadUrl}
        controls
        className="max-h-[62vh] max-w-full"
        style={{ transform: `scale(${scale})` }}
      >
        {file.name}
      </video>
    );
  }

  if (kind === "audio") {
    return (
      <audio src={file.downloadUrl} controls className="w-full max-w-md" />
    );
  }

  if (kind === "pdf") {
    return <PdfPage file={file} />;
  }

  if (kind === "text" || kind === "markdown") {
    if (tooLarge || text.status === "too-large") {
      return (
        <p className="text-sm text-muted-foreground">
          {t("dialogs.previewTooLarge")}
        </p>
      );
    }
    if (text.status === "loading" || text.status === "idle") {
      return (
        <p className="text-sm text-muted-foreground">
          {t("dialogs.previewLoading")}
        </p>
      );
    }
    if (text.status === "error") {
      return (
        <p className="text-sm text-muted-foreground">
          {t("dialogs.previewFailed")}
        </p>
      );
    }
    return (
      <div
        className="max-h-[62vh] w-full max-w-3xl overflow-auto rounded-md border border-border bg-background p-4 text-sm"
        style={{ transform: `scale(${scale})`, transformOrigin: "top center" }}
      >
        {kind === "markdown" ? (
          <SafeStreamdown>{text.text}</SafeStreamdown>
        ) : (
          <pre className="font-mono whitespace-pre-wrap">{text.text}</pre>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 text-muted-foreground">
      <MediaKindIcon kind={file.kind} className="size-20" />
      <p className="text-sm">{t("dialogs.noPreview")}</p>
    </div>
  );
}

function PdfPage({ file }: { file: MediaFile }) {
  const t = useTranslations("media");
  if (file.size > 20_000_000) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("dialogs.previewTooLarge")}
      </p>
    );
  }
  return (
    <iframe
      title={file.name}
      src={`/api/media/${file.id}#toolbar=1&navpanes=0`}
      className="h-full min-h-[62vh] w-full rounded-md border border-border bg-white"
    />
  );
}
