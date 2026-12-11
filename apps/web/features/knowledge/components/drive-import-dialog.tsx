"use client";

import {
  knowledgeDriveImportSchema,
  type ConnectorStatus,
} from "@systemcraft/shared";
import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useState } from "react";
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
  Textarea,
} from "@systemcraft/design-system/components";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { client, orpc } from "@/lib/orpc/client";
import { failureMessage, invalidateKnowledge } from "./parity-helpers";

function fileIdsFrom(value: string): string[] {
  return value
    .split(/[\s,]+/)
    .map((entry) => {
      const match = /\/d\/([a-zA-Z0-9_-]+)/.exec(entry);
      return match?.[1] ?? entry.trim();
    })
    .filter((id) => id.length > 0);
}

/** Imports files from the connected Google Drive into one knowledge base. */
export function DriveImportDialog({
  open,
  onOpenChange,
  knowledgeBaseId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  knowledgeBaseId: string;
}) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const connectors = useQuery(
    orpc.knowledgeParity.connectorStatus.queryOptions(),
  );
  const drive: ConnectorStatus | undefined = connectors.data?.find(
    (connector) => connector.provider === "google_drive",
  );

  const importFiles = useMutation({
    mutationFn: async () => {
      const input = knowledgeDriveImportSchema.safeParse({
        knowledgeBaseId,
        fileIds: fileIdsFrom(value),
      });
      if (!input.success) {
        setError(input.error.issues[0]?.message ?? "Add at least one file.");
        return;
      }
      const [requestError, result] = await safe(
        client.knowledgeParity.importDrive(input.data),
      );
      if (requestError) throw requestError;
      return result;
    },
    onMutate: () => setError(null),
    onSuccess: () => {
      invalidateKnowledge(queryClient, knowledgeBaseId);
      setValue("");
      onOpenChange(false);
    },
    onError: (requestError: unknown) => {
      setError(failureMessage(requestError, "Couldn't import these files."));
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (importFiles.isPending) return;
        if (next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ProviderLogo provider="google-drive" size={20} />
            Import from Drive
          </DialogTitle>
          <DialogDescription>
            Paste Google Drive file links or ids, one per line. Each document
            becomes a source in this knowledge base.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {connectors.isError ? (
            <FieldError>
              {failureMessage(
                connectors.error,
                "Couldn't check the Drive connection. Try again.",
              )}
            </FieldError>
          ) : connectors.isPending ? (
            <p className="text-sm text-muted-foreground">
              Checking your connection…
            </p>
          ) : drive?.connected ? (
            <p className="text-sm text-muted-foreground">
              Connected{drive.accountEmail ? ` as ${drive.accountEmail}` : ""}.
            </p>
          ) : (
            <FieldError>
              Google Drive isn&apos;t connected for this workspace yet.
            </FieldError>
          )}
          <Field>
            <FieldLabel htmlFor="drive-files">Files</FieldLabel>
            <Textarea
              id="drive-files"
              className="min-h-32 resize-y font-mono text-xs"
              placeholder="https://drive.google.com/file/d/FILE_ID/view"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              disabled={!drive?.connected}
            />
          </Field>
          <FieldError>{error}</FieldError>
        </div>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>
            Cancel
          </DialogClose>
          <Button
            type="button"
            disabled={
              !drive?.connected || !value.trim() || importFiles.isPending
            }
            onClick={() => importFiles.mutate()}
          >
            {importFiles.isPending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}
            Import files
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
