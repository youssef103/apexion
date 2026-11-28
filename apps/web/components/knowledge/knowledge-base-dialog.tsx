"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  createKnowledgeBaseSchema,
  type CreateKnowledgeBaseInput,
  type KnowledgeBaseRecord,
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

const SAVE_FAILED = "Couldn't save this knowledge base. Try again.";

/** Creates a named knowledge base, or renames and describes an existing one. */
export function KnowledgeBaseDialog({
  open,
  onOpenChange,
  base,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  base?: KnowledgeBaseRecord | null;
}) {
  const editing = base !== null && base !== undefined;
  const queryClient = useQueryClient();
  const form = useForm<CreateKnowledgeBaseInput>({
    resolver: zodResolver(createKnowledgeBaseSchema),
    defaultValues: { name: "", description: "" },
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (!open) return;
    form.reset({
      name: base?.name ?? "",
      description: base?.description ?? "",
    });
  }, [open, base, form]);

  const save = useMutation({
    mutationFn: async (values: CreateKnowledgeBaseInput) => {
      const description = values.description?.trim() || null;
      const [error, result] = editing
        ? await safe(
            client.knowledgeParity.updateBase({
              id: base.id,
              name: values.name,
              description,
            }),
          )
        : await safe(
            client.knowledgeParity.createBase({
              name: values.name,
              description: description ?? undefined,
            }),
          );
      if (error) throw error;
      return result;
    },
    onSuccess: () => {
      invalidateKnowledge(queryClient, base?.id);
      form.reset();
      onOpenChange(false);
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {editing ? "Edit knowledge base" : "New knowledge base"}
          </DialogTitle>
          <DialogDescription>
            {editing
              ? "Give this knowledge base a name your team will recognise."
              : "Group related sources so each widget can answer from the right ones."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="kb-name">Name</FieldLabel>
            <Input
              id="kb-name"
              size="lg"
              autoComplete="off"
              placeholder="Product handbook"
              aria-invalid={!!errors.name}
              {...form.register("name")}
            />
            <FieldError errors={[errors.name]} />
          </Field>
          <Field data-invalid={!!errors.description}>
            <FieldLabel htmlFor="kb-description">Description</FieldLabel>
            <Textarea
              id="kb-description"
              className="min-h-20 resize-y"
              placeholder="What this knowledge base covers"
              aria-invalid={!!errors.description}
              {...form.register("description")}
            />
            <FieldError errors={[errors.description]} />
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
              {editing ? "Save changes" : "Create knowledge base"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
