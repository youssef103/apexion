"use client";

import {
  attachmentMimeSchema,
  type AttachmentInput,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { client } from "@/lib/orpc/client";

/** Files picked for a reply: uploaded straight to storage, then sent by key. */
export function useAttachmentUploads() {
  const t = useTranslations("inbox");
  const [attachments, setAttachments] = useState<AttachmentInput[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      for (const file of files) {
        const mime = attachmentMimeSchema.safeParse(file.type);
        if (!mime.success) {
          throw new Error(t("composer.uploadType", { name: file.name }));
        }
        const upload = await client.channels.createAttachmentUpload({
          name: file.name,
          mime: mime.data,
          size: file.size,
        });
        const response = await fetch(upload.uploadUrl, {
          method: "PUT",
          headers: upload.headers,
          body: file,
        });
        if (!response.ok) {
          throw new Error(t("composer.uploadFailed", { name: file.name }));
        }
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
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t("composer.uploadGenericFailed"),
      );
    } finally {
      setUploading(false);
    }
  }

  return {
    attachments,
    uploading,
    error,
    addFiles,
    remove: (key: string) =>
      setAttachments((current) => current.filter((file) => file.key !== key)),
    /** Drops the files that were just sent, keeping any picked since. */
    removeSent: (sent: readonly AttachmentInput[]) =>
      setAttachments((current) =>
        current.filter((file) => !sent.some((item) => item.key === file.key)),
      ),
    clear: () => {
      setAttachments([]);
      setError(null);
    },
  };
}
