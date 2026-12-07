"use client";

import { useTranslations } from "next-intl";

import { zodResolver } from "@hookform/resolvers/zod";
import { tableSourceSchema, type TableSourceInput } from "@systemcraft/shared";
import { safe } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileUpIcon, Loader2Icon } from "lucide-react";
import { useRef } from "react";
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

const SAVE_FAILED = "Couldn't add this table. Try again.";

/** Adds a CSV table, pasted or uploaded, as a source the agent can query. */
export function TableSourceDialog({
  open,
  onOpenChange,
  knowledgeBaseId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  knowledgeBaseId: string;
}) {
  const tA11y = useTranslations("a11y");
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const form = useForm<TableSourceInput>({
    resolver: zodResolver(tableSourceSchema),
    defaultValues: { knowledgeBaseId, name: "", csv: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const save = useMutation({
    mutationFn: async (values: TableSourceInput) => {
      const [error, result] = await safe(
        client.knowledgeParity.createTable(values),
      );
      if (error) throw error;
      return result;
    },
    onSuccess: () => {
      invalidateKnowledge(queryClient, knowledgeBaseId);
      form.reset({ knowledgeBaseId, name: "", csv: "" });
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
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add a table</DialogTitle>
          <DialogDescription>
            Paste CSV with a header row, or upload a .csv file. Each row becomes
            something the agent can answer from.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={onSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col gap-4"
        >
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="table-name">Name</FieldLabel>
            <Input
              id="table-name"
              size="lg"
              placeholder="Shipping rates"
              aria-invalid={!!errors.name}
              {...form.register("name")}
            />
            <FieldError errors={[errors.name]} />
          </Field>
          <Field
            data-invalid={!!errors.csv}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="table-csv">CSV</FieldLabel>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileRef.current?.click()}
              >
                <FileUpIcon data-icon="inline-start" aria-hidden />
                Upload .csv
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                aria-label={tA11y("uploadCsvFile")}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const csv = await file.text();
                  form.setValue("csv", csv, {
                    shouldValidate: true,
                    shouldDirty: true,
                  });
                  if (!form.getValues("name")) {
                    form.setValue("name", file.name.replace(/\.csv$/i, ""), {
                      shouldValidate: true,
                    });
                  }
                  event.target.value = "";
                }}
              />
            </div>
            <Textarea
              id="table-csv"
              className="field-sizing-fixed min-h-60 flex-1 resize-y font-mono text-xs"
              placeholder={"Country,Cost\nUS,5\nUK,8"}
              aria-invalid={!!errors.csv}
              {...form.register("csv")}
            />
            <FieldError errors={[errors.csv]} />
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
              Add table
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
