"use client";

import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@systemcraft/design-system/components";
import {
  emailFolderNameKey,
  type EmailFolderScope,
  type MarketingEmailFolder,
} from "@systemcraft/shared";
import { CheckIcon, FolderIcon, PencilIcon, PlusIcon, TrashIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { ErrorNote, useReadableError } from "./emails-shared";

function useFolders(scope: EmailFolderScope) {
  return useQuery(orpc.marketing.emails.folders.list.queryOptions({ input: { scope } }));
}

function useInvalidateMarketing() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.marketing.key() });
}

/** Folder filter for the campaign or template list, with a Manage button. */
export function EmailFolderBar({
  scope,
  value,
  onChange,
}: {
  scope: EmailFolderScope;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("marketing");
  const folders = useFolders(scope);
  const [manageOpen, setManageOpen] = useState(false);
  const list = folders.data ?? [];
  const items = [
    { value: "all", label: t("emails.folders.all") },
    { value: "none", label: t("emails.folders.none") },
    ...list.map((folder) => ({
      value: folder.id,
      label: t("emails.folders.withCount", { name: folder.name, count: folder.itemCount }),
    })),
  ];
  // A deleted folder that was selected falls back to "all".
  const selected =
    value === "" || (value !== "none" && folders.isSuccess && !list.some((f) => f.id === value))
      ? "all"
      : value;
  return (
    <div className="flex items-center gap-1">
      <Select
        value={selected}
        items={items}
        onValueChange={(next) => next && onChange(next === "all" ? "" : next)}
      >
        <SelectTrigger className="h-8 w-44" aria-label={t("emails.folders.filterLabel")}>
          <FolderIcon className="size-4" aria-hidden />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button variant="ghost" size="sm" onClick={() => setManageOpen(true)}>
        {t("emails.folders.manage")}
      </Button>
      <EmailFoldersDialog scope={scope} open={manageOpen} onOpenChange={setManageOpen} />
    </div>
  );
}

function FolderRow({ folder }: { folder: MarketingEmailFolder }) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const invalidate = useInvalidateMarketing();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(folder.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const rename = useMutation({
    mutationFn: async () => {
      const [err] = await safe(client.marketing.emails.folders.rename({ id: folder.id, name }));
      if (err) throw err;
    },
    onSuccess: async () => {
      setEditing(false);
      await invalidate();
    },
    onError: (err) => toast.error(readableError(err)),
  });
  const remove = useMutation({
    mutationFn: async () => {
      const [err] = await safe(client.marketing.emails.folders.remove({ id: folder.id }));
      if (err) throw err;
    },
    onSuccess: async () => {
      await invalidate();
      toast.success(t("emails.folders.deleted"));
    },
    onError: (err) => toast.error(readableError(err)),
  });
  return (
    <li className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
      {editing ? (
        <Input
          className="h-8"
          value={name}
          maxLength={80}
          aria-label={t("emails.folders.name")}
          autoFocus
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && name.trim()) rename.mutate();
            if (event.key === "Escape") setEditing(false);
          }}
        />
      ) : (
        <span className="min-w-0 truncate text-sm">
          {folder.name}{" "}
          <span className="text-muted-foreground">
            {t("emails.folders.itemCount", { count: folder.itemCount })}
          </span>
        </span>
      )}
      <span className="flex shrink-0 items-center gap-1">
        {editing ? (
          <>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("emails.folders.saveName")}
              disabled={!name.trim() || rename.isPending}
              onClick={() => rename.mutate()}
            >
              <CheckIcon className="size-4" />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("common.cancel")}
              onClick={() => {
                setName(folder.name);
                setEditing(false);
              }}
            >
              <XIcon className="size-4" />
            </Button>
          </>
        ) : confirmDelete ? (
          <>
            <span className="text-xs text-muted-foreground">{t("emails.folders.confirmDelete")}</span>
            <Button size="sm" variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
              {t("common.delete")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
              {t("common.cancel")}
            </Button>
          </>
        ) : (
          <>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("emails.folders.renameNamed", { name: folder.name })}
              onClick={() => setEditing(true)}
            >
              <PencilIcon className="size-4" />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("emails.folders.deleteNamed", { name: folder.name })}
              onClick={() => setConfirmDelete(true)}
            >
              <TrashIcon className="size-4" />
            </Button>
          </>
        )}
      </span>
    </li>
  );
}

export function EmailFoldersDialog({
  scope,
  open,
  onOpenChange,
}: {
  scope: EmailFolderScope;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const folders = useFolders(scope);
  const invalidate = useInvalidateMarketing();
  const [name, setName] = useState("");
  const list = folders.data ?? [];
  const duplicate = list.some((f) => emailFolderNameKey(f.name) === emailFolderNameKey(name));
  const create = useMutation({
    mutationFn: async () => {
      const [err] = await safe(client.marketing.emails.folders.create({ scope, name }));
      if (err) throw err;
    },
    onSuccess: async () => {
      setName("");
      await invalidate();
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {scope === "campaign"
              ? t("emails.folders.campaignTitle")
              : t("emails.folders.templateTitle")}
          </DialogTitle>
          <DialogDescription>{t("emails.folders.description")}</DialogDescription>
        </DialogHeader>
        {create.error ? <ErrorNote message={readableError(create.error)} /> : null}
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim() && !duplicate) create.mutate();
          }}
        >
          <Field className="flex-1">
            <FieldLabel htmlFor={`new-folder-${scope}`}>{t("emails.folders.newName")}</FieldLabel>
            <Input
              id={`new-folder-${scope}`}
              value={name}
              maxLength={80}
              aria-invalid={duplicate}
              aria-describedby={duplicate ? `new-folder-${scope}-dup` : undefined}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Button type="submit" disabled={!name.trim() || duplicate || create.isPending}>
            <PlusIcon className="size-4" /> {t("emails.folders.create")}
          </Button>
        </form>
        {duplicate ? (
          <p id={`new-folder-${scope}-dup`} className="text-sm text-destructive">
            {t("emails.folders.duplicate")}
          </p>
        ) : null}
        {folders.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : folders.isError ? (
          <ErrorNote message={readableError(folders.error)} />
        ) : list.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("emails.folders.empty")}</p>
        ) : (
          <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
            {list.map((folder) => (
              <FolderRow key={folder.id + folder.name} folder={folder} />
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Picks the folder for one or more campaigns/templates. */
export function MoveToFolderDialog({
  target,
  onClose,
}: {
  target: { scope: EmailFolderScope; ids: string[]; folderId: string | null } | null;
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const invalidate = useInvalidateMarketing();
  const folders = useQuery({
    ...orpc.marketing.emails.folders.list.queryOptions({
      input: { scope: target?.scope ?? "campaign" },
    }),
    enabled: target !== null,
  });
  const [choice, setChoice] = useState<string | null>(null);
  const value = choice ?? target?.folderId ?? "none";
  const move = useMutation({
    mutationFn: async () => {
      if (!target) return;
      const [err] = await safe(
        client.marketing.emails.folders.move({
          scope: target.scope,
          ids: target.ids,
          folderId: value === "none" ? null : value,
        }),
      );
      if (err) throw err;
    },
    onSuccess: async () => {
      await invalidate();
      toast.success(t("emails.folders.moved"));
      setChoice(null);
      onClose();
    },
  });
  const items = [
    { value: "none", label: t("emails.folders.none") },
    ...(folders.data ?? []).map((f) => ({ value: f.id, label: f.name })),
  ];
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) {
          setChoice(null);
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("emails.folders.moveTitle")}</DialogTitle>
          <DialogDescription>{t("emails.folders.moveDescription")}</DialogDescription>
        </DialogHeader>
        {move.error ? <ErrorNote message={readableError(move.error)} /> : null}
        {folders.isLoading ? (
          <Skeleton className="h-9 w-full" />
        ) : (
          <Field>
            <FieldLabel>{t("emails.folders.folder")}</FieldLabel>
            <Select value={value} items={items} onValueChange={(next) => next && setChoice(next)}>
              <SelectTrigger className="w-full" aria-label={t("emails.folders.folder")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button disabled={move.isPending} onClick={() => move.mutate()}>
            {t("emails.folders.move")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
