"use client";

import {
  AGENT_AVATAR_MAX_BYTES,
  agentAvatarMimeTypeSchema,
  type SavedWidgetSettings,
} from "@systemcraft/shared";
import { isDefinedError, type ORPCError, safe } from "@orpc/client";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { client, orpc } from "@/lib/orpc/client";
import { putFile } from "./put-file";

const maxMegabytes = AGENT_AVATAR_MAX_BYTES / (1024 * 1024);

export type AvatarUpload = {
  /** The saved avatar's public URL, or null when the generated one is used. */
  url: string | null;
  /** 0–100 while an upload is running, otherwise null. */
  progress: number | null;
  removing: boolean;
  error: string | null;
  select: (file: File) => void;
  fail: (message: string) => void;
  remove: () => void;
};

function rejectionMessage(
  error: Error | ORPCError<string, unknown>,
  fallback: string,
): string {
  return isDefinedError(error) && error.code === "AVATAR_REJECTED"
    ? error.message
    : fallback;
}

/** Uploads the agent avatar to storage and keeps the previous one on any failure. */
export function useAvatarUpload(widgetId: string): AvatarUpload {
  const t = useTranslations("widget");
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(
    orpc.widgetSettings.get.queryOptions({ input: { widgetId } }),
  );
  const [progress, setProgress] = useState<number | null>(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function applySaved(saved: SavedWidgetSettings) {
    queryClient.setQueryData(
      orpc.widgetSettings.get.queryKey({ input: { widgetId } }),
      (current) => ({
        ...saved,
        settings: current?.settings ?? saved.settings,
      }),
    );
  }

  async function upload(file: File) {
    const contentType = agentAvatarMimeTypeSchema.safeParse(file.type);
    if (!contentType.success) {
      setError(t("settings.appearance.wrongType"));
      return;
    }
    if (file.size > AGENT_AVATAR_MAX_BYTES) {
      setError(t("settings.appearance.tooLarge", { max: maxMegabytes }));
      return;
    }

    setError(null);
    setProgress(0);
    try {
      const [presignError, target] = await safe(
        client.widgetSettings.createAvatarUpload({
          contentType: contentType.data,
          size: file.size,
          widgetId,
        }),
      );
      if (presignError) {
        setError(
          rejectionMessage(presignError, t("settings.appearance.uploadFailed")),
        );
        return;
      }

      const stored = await putFile(
        target.uploadUrl,
        target.headers,
        file,
        setProgress,
      );
      if (!stored) {
        setError(t("settings.appearance.uploadFailed"));
        return;
      }

      const [confirmError, saved] = await safe(
        client.widgetSettings.confirmAvatarUpload({
          key: target.key,
          widgetId,
        }),
      );
      if (confirmError) {
        setError(
          rejectionMessage(confirmError, t("settings.appearance.uploadFailed")),
        );
        return;
      }
      applySaved(saved);
    } finally {
      setProgress(null);
    }
  }

  async function remove() {
    setError(null);
    setRemoving(true);
    const [removeError, saved] = await safe(
      client.widgetSettings.removeAvatar({ widgetId }),
    );
    setRemoving(false);
    if (removeError) {
      setError(t("settings.appearance.removeFailed"));
      return;
    }
    applySaved(saved);
  }

  return {
    url: data.agentAvatarUrl,
    progress,
    removing,
    error,
    select: (file) => {
      if (progress === null) void upload(file);
    },
    fail: setError,
    remove: () => void remove(),
  };
}
