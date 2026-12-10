"use client";

import { useMutation } from "@tanstack/react-query";
import type { MarketingSocialAccount, MarketingSocialPost } from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { client } from "@/lib/orpc/client";
import { unwrap, useReadableError, useRefreshSocial } from "./social-shared";

type UpdateInput = Parameters<
  typeof client.marketing.socialPlanner.posts.update
>[0];

/** Shared publish / delete / update actions used by the list and calendar. */
export function usePostActions(
  accounts: MarketingSocialAccount[],
  onError: (message: string | null) => void,
) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const refresh = useRefreshSocial();

  const update = useMutation({
    mutationFn: (input: UpdateInput) =>
      unwrap(client.marketing.socialPlanner.posts.update(input)),
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(client.marketing.socialPlanner.posts.remove({ id })),
  });
  const publish = useMutation({
    mutationFn: (id: string) =>
      unwrap(client.marketing.socialPlanner.posts.publish({ id })),
  });
  const approval = useMutation({
    mutationFn: (input: Parameters<typeof client.marketing.socialPlanner.posts.decide>[0]) =>
      unwrap(client.marketing.socialPlanner.posts.decide(input)),
    onSuccess: refresh,
    onError: (error) => onError(readableError(error)),
  });

  async function updatePost(input: UpdateInput, quiet = false): Promise<boolean> {
    onError(null);
    try {
      await update.mutateAsync(input);
      await refresh();
      if (!quiet) toast.success(t("social.postUpdated"));
      return true;
    } catch (err) {
      onError(readableError(err));
      return false;
    }
  }

  async function removePost(id: string, quiet = false): Promise<boolean> {
    onError(null);
    try {
      await remove.mutateAsync(id);
      await refresh();
      if (!quiet) toast.success(t("social.postDeleted"));
      return true;
    } catch (err) {
      onError(readableError(err));
      return false;
    }
  }

  async function publishPost(
    post: MarketingSocialPost,
    quiet = false,
  ): Promise<boolean> {
    onError(null);
    const connected = accounts.some(
      (account) => account.id === post.accountId && account.status === "connected",
    );
    if (!connected) {
      onError(t("social.accountGone"));
      return false;
    }
    try {
      const result = await publish.mutateAsync(post.id);
      await refresh();
      if (result.lastError) {
        onError(result.lastError);
        if (!quiet) toast.error(t("social.postNotPublished"));
        return false;
      }
      if (!quiet) {
        toast.success(
          result.status === "scheduled"
            ? t("social.postPublishedOnPlatform")
            : t("social.postPublished"),
        );
      }
      return true;
    } catch (err) {
      onError(readableError(err));
      return false;
    }
  }

  return {
    updatePost,
    removePost,
    publishPost,
    decideApproval: approval.mutate,
    busy: update.isPending || remove.isPending || publish.isPending || approval.isPending,
  };
}
