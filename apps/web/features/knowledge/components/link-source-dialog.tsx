"use client";

import {
  type Source,
  linkSourceSchema,
  type LinkSourceInput,
} from "@systemcraft/shared";
import { safe } from "@orpc/client";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { receiveSource } from "@/features/knowledge/cache";
import { client } from "@/lib/orpc/client";

const ADD_LINK_FAILED = "Couldn't add this link. Try again.";

/**
 * Adds a link source: a direct document or a single website page, processed
 * exactly as linked and never crawled.
 */
export function LinkSourceDialog({
  open,
  onOpenChange,
  knowledgeBaseId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  knowledgeBaseId?: string;
}) {
  const queryClient = useQueryClient();
  const form = useForm<LinkSourceInput, unknown, LinkSourceInput>({
    resolver: zodResolver(linkSourceSchema),
    defaultValues: { url: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    const [error, source] = await safe<Source>(
      client.knowledge.createLink({
        ...values,
        ...(knowledgeBaseId ? { knowledgeBaseId } : {}),
      }),
    );
    if (error) {
      form.setError("root", {
        message: error instanceof Error ? error.message : ADD_LINK_FAILED,
      });
      return;
    }
    receiveSource(queryClient, source);
    onOpenChange(false);
    form.reset({ url: "" });
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add link</DialogTitle>
          <DialogDescription>
            A direct document (PDF, Word, Markdown or text) or one website page.
            The page is processed exactly as linked — links on it aren&apos;t
            followed.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field data-invalid={!!errors.url}>
            <FieldLabel htmlFor="link-source-url">Link</FieldLabel>
            <Input
              id="link-source-url"
              size="lg"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://example.com/handbook.pdf"
              aria-invalid={!!errors.url}
              {...form.register("url")}
            />
            <FieldError errors={[errors.url]} />
          </Field>
          <FieldError errors={[errors.root]} />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : null}
              Generate knowledge base
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
