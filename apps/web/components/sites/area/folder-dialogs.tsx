"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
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
} from "@systemcraft/design-system/components";
import { FolderIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import type { SiteFolder } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";

export function CreateFolderDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (folder: SiteFolder) => void;
}) {
  const t = useTranslations("sites");
  const queryClient = useQueryClient();
  const nameId = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const close = (next: boolean) => {
    if (!next) {
      setName("");
      setError(null);
    }
    onOpenChange(next);
  };
  const create = useMutation({
    mutationFn: () => client.sites.createFolder({ name }),
    onSuccess: async (folder) => {
      await queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
      onCreated?.(folder);
      close(false);
    },
    onError: (err: Error) => setError(err.message || t("folder.createFailed")),
  });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim() && !create.isPending) create.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("folder.create")}</DialogTitle>
            <DialogDescription>{t("folder.description")}</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={nameId}>{t("folder.name")}</FieldLabel>
            <Input
              id={nameId}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              autoFocus
            />
          </Field>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => close(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {create.isPending ? t("common.creating") : t("folder.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Lists folders and deletes empty ones. There is no rename procedure, so
 * renaming is not offered here.
 */
export function ManageFoldersDialog({
  open,
  onOpenChange,
  folders,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: SiteFolder[];
  onDeleted?: (id: string) => void;
}) {
  const t = useTranslations("sites");
  const queryClient = useQueryClient();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => client.sites.deleteFolder({ id }),
    onSuccess: async (_result, id) => {
      setConfirmId(null);
      onDeleted?.(id);
      await queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
    },
    onError: () => {
      setConfirmId(null);
      setError(t("folder.deleteFailed"));
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setConfirmId(null);
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("folder.manage")}</DialogTitle>
          <DialogDescription>{t("folder.manageDescription")}</DialogDescription>
        </DialogHeader>
        {folders.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t("folder.none")}
          </p>
        ) : (
          <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
            {folders.map((folder) => (
              <li
                key={folder.id}
                className="flex items-center gap-3 px-3 py-2 text-sm"
              >
                <FolderIcon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                {confirmId === folder.id ? (
                  <>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(folder.id)}
                    >
                      {t("folder.confirmDelete")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={remove.isPending}
                      onClick={() => setConfirmId(null)}
                    >
                      {t("common.cancel")}
                    </Button>
                  </>
                ) : (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t("folder.deleteNamed", { name: folder.name })}
                    onClick={() => {
                      setError(null);
                      setConfirmId(folder.id);
                    }}
                  >
                    <Trash2Icon className="size-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
