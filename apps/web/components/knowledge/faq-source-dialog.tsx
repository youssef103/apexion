"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  faqSourceSchema,
  type FaqSourceInput,
  type Source,
} from "@systemcraft/shared";
import { safe } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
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
  Textarea,
} from "@systemcraft/design-system/components";
import { client } from "@/lib/orpc/client";
import { failureMessage, invalidateKnowledge } from "./parity-helpers";

const SAVE_FAILED = "Couldn't save this question. Try again.";

/** Adds or edits one question and answer pair in a named knowledge base. */
export function FaqSourceDialog({
  open,
  onOpenChange,
  knowledgeBaseId,
  source,
  prefillQuestion,
  title,
  description,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  knowledgeBaseId: string;
  source?: Source | null;
  /** Starts the question field from an unanswered gap question. */
  prefillQuestion?: string;
  title?: string;
  description?: string;
  /** Called after a successful save, so a caller can mark its gap answered. */
  onSaved?: () => void;
}) {
  const editing = source !== null && source !== undefined;
  const queryClient = useQueryClient();
  const form = useForm<FaqSourceInput>({
    resolver: zodResolver(faqSourceSchema),
    defaultValues: {
      knowledgeBaseId,
      question: "",
      answer: "",
    },
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (!open) return;
    form.reset({
      knowledgeBaseId,
      question: source?.question ?? prefillQuestion ?? "",
      answer: source?.answer ?? "",
    });
  }, [open, knowledgeBaseId, source, prefillQuestion, form]);

  const save = useMutation({
    mutationFn: async (values: FaqSourceInput) => {
      const [error, result] = editing
        ? await safe(
            client.knowledgeParity.updateFaq({
              id: source.id,
              ...values,
            }),
          )
        : await safe(client.knowledgeParity.createFaq(values));
      if (error) throw error;
      return result;
    },
    onSuccess: () => {
      invalidateKnowledge(queryClient, knowledgeBaseId);
      form.reset();
      onOpenChange(false);
      onSaved?.();
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    save.reset();
    await save.mutateAsync(values).catch((error: unknown) => {
      form.setError("root", { message: failureMessage(error, SAVE_FAILED) });
    });
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (save.isPending) return;
        if (next) save.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {title ?? (editing ? "Edit question" : "Add a question")}
          </DialogTitle>
          <DialogDescription>
            {description ??
              "Write the question as a visitor would ask it, then the answer the agent should give."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field data-invalid={!!errors.question}>
            <FieldLabel htmlFor="faq-question">Question</FieldLabel>
            <Input
              id="faq-question"
              size="lg"
              placeholder="How long does shipping take?"
              aria-invalid={!!errors.question}
              {...form.register("question")}
            />
            <FieldError errors={[errors.question]} />
          </Field>
          <Field data-invalid={!!errors.answer}>
            <FieldLabel htmlFor="faq-answer">Answer</FieldLabel>
            <Textarea
              id="faq-answer"
              className="min-h-40 resize-y"
              placeholder="Orders usually ship within two business days."
              aria-invalid={!!errors.answer}
              {...form.register("answer")}
            />
            <FieldError errors={[errors.answer]} />
          </Field>
          <FieldError errors={[errors.root]} />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={isSubmitting || save.isPending}>
              {isSubmitting || save.isPending ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : null}
              {editing ? "Save" : "Add question"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
