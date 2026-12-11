"use client";

import { useTranslations } from "next-intl";

import type { ConversationDetail } from "@systemcraft/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { SendHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { Badge, Button } from "@systemcraft/design-system/components";
import {
  MemberAvatar,
  useOwner,
} from "@/features/inbox/components/participant-avatar";
import { RelativeTime } from "@/features/inbox/components/relative-time";
import {
  RichTextContent,
  RichTextEditor,
} from "@/components/ui/rich-text/rich-text-editor";
import { client, orpc } from "@/lib/orpc/client";
import { internalCommentDomId } from "./message-thread";

/** Workspace-member-only comments, shown in the details sidebar. */
export function CommentsPanel({
  conversation,
}: {
  conversation: ConversationDetail;
}) {
  const tA11y = useTranslations("a11y");
  const queryClient = useQueryClient();
  const owner = useOwner();
  const [draft, setDraft] = useState("");
  const comments = conversation.messages.filter(
    (message): message is Extract<typeof message, { author: "internal" }> =>
      message.author === "internal",
  );

  const mutation = useMutation({
    mutationFn: (body: string) =>
      client.inbox.comment({ id: conversation.id, body }),
    onSuccess: (detail) => {
      queryClient.setQueryData(
        orpc.inbox.get.queryKey({ input: { id: conversation.id } }),
        detail,
      );
      setDraft("");
    },
  });

  function submit() {
    if (!draft.trim() || mutation.isPending) return;
    mutation.mutate(draft.trim());
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          <span>
            Internal comments are visible only to your team. The visitor and
            connected channels never see them.
          </span>
        </div>
        {comments.length === 0 ? (
          <p className="px-1 py-6 text-center text-sm text-muted-foreground">
            No internal comments yet. Leave a note for your team below.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {comments.map((comment) => (
              <li key={comment.id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    document
                      .getElementById(internalCommentDomId(comment.id))
                      ?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    document
                      .getElementById(internalCommentDomId(comment.id))
                      ?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                  aria-label={tA11y("showCommentInConversation")}
                  className="w-full cursor-pointer rounded-xl border border-amber-500/30 bg-amber-500/15 p-3 text-sm wrap-anywhere transition-colors hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <MemberAvatar member={comment.member} />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {comment.member.id === owner.id
                        ? `${comment.member.name} (you)`
                        : comment.member.name}
                    </span>
                    <RelativeTime iso={comment.createdAt} />
                  </div>
                  <RichTextContent html={comment.body} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="shrink-0 border-t bg-amber-500/5 p-3">
        <RichTextEditor
          ai="note"
          value={draft}
          onChange={setDraft}
          ariaLabel="Write an internal comment"
          placeholder="Write a note for your team…"
          minHeight="4rem"
        />
        {mutation.error ? (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {mutation.error instanceof Error
              ? mutation.error.message
              : "Could not add the comment."}
          </p>
        ) : null}
        <div className="mt-2 flex items-center justify-end gap-2">
          <Badge variant="outline">Internal</Badge>
          <Button
            size="sm"
            onClick={submit}
            disabled={!draft.trim() || mutation.isPending}
          >
            Comment
            <SendHorizontalIcon data-icon="inline-end" />
          </Button>
        </div>
      </div>
    </div>
  );
}
