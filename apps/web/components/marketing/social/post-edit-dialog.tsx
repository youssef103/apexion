"use client";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  Textarea,
} from "@systemcraft/design-system/components";
import type { MarketingSocialPost } from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ErrorNote, toLocalInput } from "./social-shared";

export type PostEditValues = {
  content: string;
  mediaUrls: string[];
  scheduledAt: string | null;
};

type PostEditDialogProps = {
  post: MarketingSocialPost | null;
  error: string | null;
  pending: boolean;
  onClose: () => void;
  onSave: (values: PostEditValues) => void;
};

export function PostEditDialog({ post, ...props }: PostEditDialogProps) {
  return post ? <PostEditForm key={post.id} post={post} {...props} /> : null;
}

function PostEditForm({
  post,
  error,
  pending,
  onClose,
  onSave,
}: Omit<PostEditDialogProps, "post"> & { post: MarketingSocialPost }) {
  const t = useTranslations("marketing");
  const [content, setContent] = useState(post.content);
  const [media, setMedia] = useState(post.mediaUrls.join("\n"));
  const [when, setWhen] = useState(() => toLocalInput(post.scheduledAt));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("social.editPost")}</DialogTitle>
          <DialogDescription>{t("social.editPostDescription")}</DialogDescription>
        </DialogHeader>
        {error ? <ErrorNote message={error} /> : null}
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel>{t("common.content")}</FieldLabel>
            <Textarea
              rows={5}
              value={content}
              onChange={(event) => setContent(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel>{t("social.mediaUrls")}</FieldLabel>
            <Textarea
              rows={3}
              value={media}
              onChange={(event) => setMedia(event.target.value)}
              placeholder={t("social.oneUrlPerLine")}
            />
          </Field>
          <Field>
            <FieldLabel>{t("emails.scheduleTime")}</FieldLabel>
            <Input
              type="datetime-local"
              value={when}
              onChange={(event) => setWhen(event.target.value)}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!content.trim() || pending}
            onClick={() =>
              onSave({
                content: content.trim(),
                mediaUrls: media
                  .split("\n")
                  .map((line) => line.trim())
                  .filter(Boolean),
                scheduledAt: when ? new Date(when).toISOString() : null,
              })
            }
          >
            {t("common.saveChanges")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
