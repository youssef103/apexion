"use client";

import { useTranslations } from "next-intl";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  type MediaFile,
  type MediaFolder,
  mediaCreateFolderSchema,
  mediaImportUrlSchema,
  mediaUpdateFileSchema,
} from "@systemcraft/shared";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  CopyIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  LinkIcon,
  MinusIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { RichTextEditor } from "@/components/ui/rich-text/rich-text-editor";
import { inlinePreviewKind } from "@/lib/media/preview-kind";
import { cn } from "@/lib/utils";
import { FilePreview } from "./file-preview";
import { formatBytes } from "./media-shared";

// ---------------------------------------------------------------------------
// Create folder

export function CreateFolderDialog({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (name: string) => Promise<void>;
}) {
  const t = useTranslations("media");
  const form = useForm<{ name: string }>({
    resolver: zodResolver(mediaCreateFolderSchema.pick({ name: true })),
    defaultValues: { name: "" },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      form.reset({ name: "" });
      setError(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("dialogs.createFolderTitle")}</DialogTitle>
          <DialogDescription>
            {t("dialogs.createFolderDescription")}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit(async ({ name }) => {
            setBusy(true);
            setError(null);
            try {
              await onCreate(name);
              onOpenChange(false);
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : t("dialogs.createFolderFailed"),
              );
            } finally {
              setBusy(false);
            }
          })}
        >
          <Field data-invalid={!!form.formState.errors.name}>
            <FieldLabel htmlFor="media-folder-name">
              {t("dialogs.folderName")}
            </FieldLabel>
            <Input
              id="media-folder-name"
              placeholder={t("dialogs.folderNamePlaceholder")}
              aria-invalid={!!form.formState.errors.name}
              {...form.register("name")}
            />
            <FieldError errors={[form.formState.errors.name]} />
          </Field>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? t("common.saving") : t("common.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Upload URL

export function UploadUrlDialog({
  open,
  onOpenChange,
  onImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (url: string) => Promise<void>;
}) {
  const t = useTranslations("media");
  const form = useForm<{ url: string }>({
    resolver: zodResolver(mediaImportUrlSchema.pick({ url: true })),
    defaultValues: { url: "" },
  });
  const url = useWatch({ control: form.control, name: "url" });
  const urlError = form.formState.errors.url;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      form.reset({ url: "" });
      setError(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("dialogs.uploadUrlTitle")}</DialogTitle>
          <DialogDescription>
            {t("dialogs.uploadUrlDescription")}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit(async ({ url }) => {
            setBusy(true);
            setError(null);
            try {
              await onImport(url);
              onOpenChange(false);
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : t("dialogs.importFailed"),
              );
            } finally {
              setBusy(false);
            }
          })}
        >
          <Field data-invalid={!!urlError}>
            <FieldLabel htmlFor="media-import-url">URL</FieldLabel>
            <Input
              id="media-import-url"
              type="url"
              required
              placeholder={t("dialogs.urlPlaceholder")}
              aria-invalid={!!urlError}
              aria-describedby={urlError ? "media-import-url-error" : undefined}
              {...form.register("url")}
            />
            <FieldError id="media-import-url-error" errors={[urlError]} />
          </Field>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={busy || !url}>
              {busy ? t("dialogs.importing") : t("dialogs.import")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Storage overview

export function StorageDialog({
  open,
  onOpenChange,
  usedBytes,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  usedBytes: number;
}) {
  const t = useTranslations("media");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("dialogs.storageTitle")}</DialogTitle>
          <DialogDescription>
            {t("dialogs.storageDescription")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 rounded-xl border border-border p-5">
          <p className="text-sm font-medium">
            {t("dialogs.storageUsed", { size: formatBytes(usedBytes) })}
          </p>
          <Progress
            value={usedBytes > 0 ? 100 : 0}
            aria-label={t("dialogs.storageUsedLabel")}
          />
          <div className="border-t border-border pt-4">
            <h3 className="text-sm font-semibold">
              {t("dialogs.storageDetails")}
            </h3>
            <div className="mt-3 flex items-center justify-between text-sm">
              <span className="flex items-center gap-2">
                <span className="size-2.5 rounded-full bg-primary" />
                {t("screen.title")}
              </span>
              <span className="font-medium">{formatBytes(usedBytes)}</span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("dialogs.storageHint")}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Move to folder

export function MoveDialog({
  open,
  onOpenChange,
  folders,
  onMove,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: MediaFolder[];
  onMove: (folderId: string | null) => Promise<void>;
  title?: string;
}) {
  const t = useTranslations("media");
  const [target, setTarget] = useState<string>("root");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTarget("root");
      setError(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title ?? t("screen.moveToFolder")}</DialogTitle>
          <DialogDescription>{t("dialogs.moveDescription")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Select
            value={target}
            items={[
              { value: "root", label: t("common.allMedia") },
              ...folders.map((folder) => ({
                value: folder.id,
                label: folder.name,
              })),
            ]}
            onValueChange={(value) => value && setTarget(value)}
          >
            <SelectTrigger aria-label={t("dialogs.destinationFolder")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="root">{t("common.allMedia")}</SelectItem>
              {folders.map((folder) => (
                <SelectItem key={folder.id} value={folder.id}>
                  {folder.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await onMove(target === "root" ? null : target);
                  onOpenChange(false);
                } catch (cause) {
                  setError(
                    cause instanceof Error
                      ? cause.message
                      : t("dialogs.moveFailed"),
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? t("dialogs.moving") : t("dialogs.move")}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Preview

type PreviewProps = {
  file: MediaFile | null;
  onClose: () => void;
  onSave: (input: {
    name: string;
    tags: string[];
    description: string;
    altText: string;
  }) => Promise<void>;
  onCopyLink: () => Promise<void>;
  onDownload: () => Promise<void>;
  onReplace: () => void;
  onPreviousFile?: () => void;
  onNextFile?: () => void;
};

export function PreviewDialog({
  file,
  onClose,
  onSave,
  onCopyLink,
  onDownload,
  onReplace,
  onPreviousFile,
  onNextFile,
}: PreviewProps) {
  const t = useTranslations("media");
  const form = useForm({
    resolver: zodResolver(mediaUpdateFileSchema),
    defaultValues: {
      id: "",
      name: "",
      tags: [] as string[],
      description: "",
      altText: "",
    },
  });
  const [tags = [], description] = useWatch({
    control: form.control,
    name: ["tags", "description"],
  });
  const [zoom, setZoom] = useState(100);
  const [tagDraft, setTagDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const [loadedId, setLoadedId] = useState<string | null>(null);
  if (file && file.id !== loadedId) {
    setLoadedId(file.id);
    form.reset({
      id: file.id,
      name: file.name,
      tags: file.tags,
      description: file.description,
      altText: file.altText,
    });
    setZoom(100);
    setTagDraft("");
  }

  if (!file) return null;
  const showZoom =
    inlinePreviewKind(file) === "image" || inlinePreviewKind(file) === "video";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[min(92dvh,860px)] w-[calc(100vw-2rem)] flex-col overflow-hidden p-0 sm:max-w-6xl"
      >
        <div className="flex items-center gap-2 border-b border-border px-5 py-3">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("dialogs.previousFile")}
            disabled={!onPreviousFile}
            onClick={onPreviousFile}
          >
            <ChevronLeftIcon className="rtl:scale-x-[-1]" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("dialogs.nextFile")}
            disabled={!onNextFile}
            onClick={onNextFile}
          >
            <ChevronRightIcon className="rtl:scale-x-[-1]" />
          </Button>
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold">
            {file.name}
          </h2>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("dialogs.closePreview")}
            onClick={onClose}
          >
            <XIcon />
          </Button>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-h-0 flex-col bg-muted/40">
            {showZoom ? (
              <div className="flex shrink-0 items-center justify-center gap-2 border-b border-border px-4 py-2">
                <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("dialogs.zoomOut")}
                    onClick={() => setZoom((value) => Math.max(25, value - 25))}
                  >
                    <MinusIcon />
                  </Button>
                  <span className="min-w-12 text-center text-xs tabular-nums">
                    {zoom}%
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("dialogs.zoomIn")}
                    onClick={() =>
                      setZoom((value) => Math.min(400, value + 25))
                    }
                  >
                    <PlusIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setZoom(100)}
                  >
                    {t("dialogs.fit")}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("dialogs.escToClose")}
                </p>
              </div>
            ) : null}
            <div className="min-h-0 flex-1 overflow-auto p-6">
              <FilePreview key={file.id} file={file} zoom={zoom} />
            </div>
          </div>
          <form
            className="flex min-h-0 flex-col gap-4 overflow-y-auto border-t border-border p-5 md:border-t-0 md:border-l"
            onSubmit={form.handleSubmit(async (values) => {
              setBusy(true);
              try {
                await onSave({
                  name: values.name ?? file.name,
                  tags,
                  description: values.description ?? "",
                  altText: values.altText ?? "",
                });
              } finally {
                setBusy(false);
              }
            })}
          >
            <div>
              <p className="text-sm font-medium">
                {file.mime.split("/")[1]?.toUpperCase() ?? file.mime} ·{" "}
                {formatBytes(file.size)}
                {file.width && file.height
                  ? ` · ${file.width} × ${file.height}`
                  : ""}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void onCopyLink()}
                >
                  <LinkIcon className="size-4" /> {t("dialogs.copyLink")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onReplace}
                >
                  {t("dialogs.replace")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void onDownload()}
                >
                  <DownloadIcon className="size-4" /> {t("dialogs.download")}
                </Button>
              </div>
            </div>
            <div className="border-t border-border pt-4">
              <h3 className="text-sm font-semibold">{t("dialogs.details")}</h3>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">
                  {t("dialogs.uploaded")}
                </dt>
                <dd>{new Date(file.createdAt).toLocaleString()}</dd>
                <dt className="text-muted-foreground">
                  {t("dialogs.uploadedBy")}
                </dt>
                <dd>{file.uploadedByName}</dd>
                <dt className="text-muted-foreground">{t("dialogs.fileId")}</dt>
                <dd className="flex items-center gap-2 truncate font-mono text-xs">
                  <span className="truncate">{file.id}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("dialogs.copyFileId")}
                    onClick={() => void navigator.clipboard.writeText(file.id)}
                  >
                    <CopyIcon className="size-3.5" />
                  </Button>
                </dd>
              </dl>
            </div>
            <Field>
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="media-tags">
                  {t("dialogs.tags")}
                </FieldLabel>
                <span className="text-xs text-muted-foreground">
                  {t("dialogs.tagsCount", { count: tags.length })}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs"
                  >
                    {tag}
                    <button
                      type="button"
                      aria-label={t("dialogs.removeTag", { tag })}
                      onClick={() =>
                        form.setValue(
                          "tags",
                          tags.filter((item) => item !== tag),
                        )
                      }
                    >
                      <XIcon className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
              <Input
                id="media-tags"
                value={tagDraft}
                placeholder={t("dialogs.tagPlaceholder")}
                onChange={(event) => setTagDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  const value = tagDraft.trim();
                  if (value && tags.length < 15 && !tags.includes(value)) {
                    form.setValue("tags", [...tags, value]);
                  }
                  setTagDraft("");
                }}
              />
            </Field>
            <Field>
              <FieldLabel>{t("dialogs.description")}</FieldLabel>
              <RichTextEditor
                ai="note"
                value={description ?? ""}
                onChange={(html) =>
                  form.setValue("description", html, { shouldDirty: true })
                }
                placeholder={t("dialogs.descriptionPlaceholder")}
                ariaLabel={t("dialogs.description")}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="media-alt">
                {t("dialogs.altText")}
              </FieldLabel>
              <Input
                id="media-alt"
                placeholder={t("dialogs.altTextPlaceholder")}
                {...form.register("altText")}
              />
            </Field>
            <div className="mt-auto flex justify-end gap-2 border-t border-border pt-4">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? t("common.saving") : t("common.saveChanges")}
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Google Drive

export type DrivePickerFile = {
  id: string;
  name: string;
  mime: string;
  size: number;
};

export function DriveDialog({
  open,
  onOpenChange,
  connected,
  needsReconsent,
  error,
  files,
  onConnect,
  onImport,
  onDisconnect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connected: boolean;
  needsReconsent: boolean;
  error?: string;
  files: DrivePickerFile[];
  onConnect: () => void;
  onImport: (files: DrivePickerFile[]) => Promise<void>;
  onDisconnect: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSelected(new Set());
  }
  const t = useTranslations("media");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ProviderLogo provider="google-drive" size={20} />
            {t("dialogs.driveTitle")}
          </DialogTitle>
          <DialogDescription>{t("dialogs.driveDescription")}</DialogDescription>
        </DialogHeader>
        {!connected || needsReconsent ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-border p-4">
            <p className="text-sm text-muted-foreground">
              {needsReconsent
                ? t("dialogs.driveReconsent")
                : t("dialogs.driveConnectHint")}
            </p>
            <Button onClick={onConnect}>
              <RefreshCwIcon className="size-4" />
              {needsReconsent
                ? t("dialogs.connectAgain")
                : t("dialogs.connectDrive")}
            </Button>
          </div>
        ) : error ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-foreground">
            <p className="font-medium">{t("dialogs.driveUnreachable")}</p>
            <p className="mt-1 text-muted-foreground">{error}</p>
          </div>
        ) : files.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t("dialogs.driveEmpty")}
          </p>
        ) : (
          <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
            {files.map((file) => (
              <label
                key={file.id}
                className="flex cursor-pointer items-center gap-3 border-b border-border px-3 py-2 last:border-b-0"
              >
                <Checkbox
                  checked={selected.has(file.id)}
                  onCheckedChange={(checked) => {
                    const next = new Set(selected);
                    if (checked) next.add(file.id);
                    else next.delete(file.id);
                    setSelected(next);
                  }}
                />
                <span className="min-w-0 flex-1 truncate text-sm">
                  {file.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatBytes(file.size)}
                </span>
              </label>
            ))}
          </div>
        )}
        <DialogFooter className={cn(!connected && "justify-between")}>
          {connected ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => void onDisconnect()}
              className="mr-auto text-destructive"
            >
              <Trash2Icon className="size-4" /> {t("common.disconnect")}
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={selected.size === 0 || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onImport(files.filter((file) => selected.has(file.id)));
                onOpenChange(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy
              ? t("dialogs.importing")
              : t("dialogs.importCount", { count: selected.size })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Confirm

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Delete",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const t = useTranslations("media");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title ?? t("screen.moveToFolder")}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                onOpenChange(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? t("dialogs.working") : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
