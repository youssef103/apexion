"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  knowledgeSheetsImportSchema,
  type KnowledgeSheetsImportInput,
  type Source,
} from "@systemcraft/shared";
import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
} from "@systemcraft/design-system/components";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { receiveSource } from "@/features/knowledge/cache";
import { client, orpc } from "@/lib/orpc/client";
import { failureMessage, invalidateKnowledge } from "./parity-helpers";

const IMPORT_FAILED = "Couldn't import this sheet. Try again.";

/** Imports a Google Sheets range as a table source in a knowledge base. */
export function SheetsImportDialog({
  open,
  onOpenChange,
  knowledgeBaseId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  knowledgeBaseId: string;
}) {
  const queryClient = useQueryClient();
  const connectors = useQuery(
    orpc.knowledgeParity.connectorStatus.queryOptions(),
  );
  const form = useForm<KnowledgeSheetsImportInput>({
    resolver: zodResolver(knowledgeSheetsImportSchema),
    defaultValues: { knowledgeBaseId, spreadsheetId: "", name: "" },
  });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (!open) return;
    form.reset({ knowledgeBaseId, spreadsheetId: "", name: "", range: "" });
  }, [open, knowledgeBaseId, form]);

  const save = useMutation({
    mutationFn: async (values: KnowledgeSheetsImportInput) => {
      const [error, source] = await safe<Source>(
        client.knowledgeParity.importSheets(values),
      );
      if (error) throw error;
      return source;
    },
    onSuccess: (source) => {
      receiveSource(queryClient, source);
      invalidateKnowledge(queryClient, knowledgeBaseId);
      onOpenChange(false);
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    save.reset();
    await save
      .mutateAsync({ ...values, knowledgeBaseId })
      .catch((error: unknown) => {
        form.setError("root", {
          message: failureMessage(error, IMPORT_FAILED),
        });
      });
  });

  const connected = connectors.data?.find(
    (item) => item.provider === "google_sheets",
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ProviderLogo provider="google-sheets" size={20} />
            Import from Google Sheets
          </DialogTitle>
          <DialogDescription>
            Add a spreadsheet range as a searchable table source. The agent can
            answer questions from the rows once it&apos;s ready.
          </DialogDescription>
        </DialogHeader>
        {connectors.isError ? (
          <FieldError>
            {failureMessage(
              connectors.error,
              "Couldn't check the Sheets connection.",
            )}
          </FieldError>
        ) : null}
        {!connected?.connected ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            Connect Google Drive/Sheets in your workspace settings to import a
            real spreadsheet. Until then the import uses a sample and does not
            add real content.
          </p>
        ) : null}
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field data-invalid={!!errors.spreadsheetId}>
            <FieldLabel htmlFor="sheet-id">Spreadsheet ID</FieldLabel>
            <Input
              id="sheet-id"
              size="lg"
              placeholder="1AbC...xyz"
              aria-invalid={!!errors.spreadsheetId}
              {...form.register("spreadsheetId")}
            />
            <FieldError errors={[errors.spreadsheetId]} />
          </Field>
          <Field data-invalid={!!errors.range}>
            <FieldLabel htmlFor="sheet-range">Range (optional)</FieldLabel>
            <Input
              id="sheet-range"
              placeholder="Sheet1!A1:Z1000"
              {...form.register("range")}
            />
            <FieldError errors={[errors.range]} />
          </Field>
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="sheet-name">Source name</FieldLabel>
            <Input
              id="sheet-name"
              placeholder="Pricing table"
              aria-invalid={!!errors.name}
              {...form.register("name")}
            />
            <FieldError errors={[errors.name]} />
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
              Import sheet
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
