"use client";

import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Progress } from "@systemcraft/design-system/components";
import {
  CheckCircle2Icon,
  DownloadIcon,
  TriangleAlertIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useId, useRef, useState, type DragEvent } from "react";
import type { PortalFileMime } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import {
  PORTAL_MAX_UPLOAD_BYTES,
  PORTAL_UPLOAD_ACCEPT,
  checkPortalUpload,
  formatFileSize,
} from "@/lib/sites/portal-ui";
import { putWithProgress } from "@/lib/sites/portal-upload";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "../area/confirm-dialog";
import { formatSiteDate } from "../sites-area-logic";
import { sitesPressClass } from "../sites-ui";
import { PortalQueryError, PortalQueryLoading } from "./portal-query-state";

type UploadEntry = {
  id: number;
  name: string;
  size: number;
  progress: number;
  state: "uploading" | "done" | "error";
  error?: string;
};

/** File list plus a drop zone with per-file progress, errors and cancel. */
export function PortalFilesTab({ objectId }: { objectId: string }) {
  const t = useTranslations("sites");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);
  const controllers = useRef(new Map<number, AbortController>());
  const [uploads, setUploads] = useState<UploadEntry[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const filesQuery = useQuery(
    orpc.portal.files.queryOptions({ input: { id: objectId } }),
  );
  const files = filesQuery.data;

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: orpc.portal.key() }),
    [queryClient],
  );
  const patch = useCallback(
    (id: number, change: Partial<UploadEntry>) =>
      setUploads((current) =>
        current.map((entry) =>
          entry.id === id ? { ...entry, ...change } : entry,
        ),
      ),
    [],
  );

  const remove = useMutation({
    mutationFn: (id: string) => client.portal.deleteFile({ id }),
    onSuccess: async () => {
      setPendingDelete(null);
      setError(null);
      await refresh();
    },
    onError: (err: Error) => {
      setPendingDelete(null);
      setError(err.message || t("portal.deleteFailed"));
    },
  });

  const upload = useCallback(
    async (file: File) => {
      const id = nextId.current++;
      const checked = checkPortalUpload(file);
      const entry: UploadEntry = {
        id,
        name: file.name,
        size: file.size,
        progress: 0,
        state: checked.ok ? "uploading" : "error",
        error: checked.ok
          ? undefined
          : checked.reason === "size"
            ? t("portal.uploadTooLarge", {
                size: formatFileSize(PORTAL_MAX_UPLOAD_BYTES),
              })
            : checked.reason === "empty"
              ? t("portal.uploadEmpty")
              : t("portal.uploadUnsupported"),
      };
      setUploads((current) => [...current, entry]);
      if (!checked.ok) return;

      const mime = checked.mime as PortalFileMime;
      const controller = new AbortController();
      controllers.current.set(id, controller);
      try {
        const [prepareError, prepared] = await safe(
          client.portal.createFileUpload({
            objectId,
            name: file.name,
            mime,
            size: file.size,
          }),
        );
        if (prepareError) throw prepareError;
        await putWithProgress(
          prepared.uploadUrl,
          prepared.headers,
          file,
          (fraction) => patch(id, { progress: fraction }),
          controller.signal,
        );
        const [confirmError] = await safe(
          client.portal.confirmFileUpload({
            objectId,
            key: prepared.key,
            name: file.name,
            mime,
            size: file.size,
          }),
        );
        if (confirmError) throw confirmError;
        patch(id, { state: "done", progress: 1 });
        await refresh();
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setUploads((current) => current.filter((item) => item.id !== id));
        } else {
          patch(id, {
            state: "error",
            error:
              err instanceof Error && err.message.startsWith("Upload failed")
                ? t("portal.uploadFailed")
                : err instanceof Error && err.message
                  ? err.message
                  : t("portal.uploadFailed"),
          });
        }
      } finally {
        controllers.current.delete(id);
      }
    },
    [objectId, patch, refresh, t],
  );

  const pick = (list: FileList | File[] | null) => {
    if (!list) return;
    setError(null);
    // One at a time keeps progress readable and avoids hammering storage.
    void (async () => {
      for (const file of Array.from(list)) await upload(file);
    })();
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    pick(event.dataTransfer.files);
  };

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors duration-150 motion-reduce:transition-none",
          dragging ? "border-primary bg-muted" : "bg-muted/20",
        )}
      >
        <UploadIcon
          className="size-5 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          ref={input}
          id={inputId}
          type="file"
          multiple
          accept={PORTAL_UPLOAD_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label={t("portal.uploadFile")}
          onChange={(event) => {
            pick(event.target.files);
            event.target.value = "";
          }}
        />
        <Button onClick={() => input.current?.click()}>
          <UploadIcon className="size-4" aria-hidden="true" />{" "}
          {t("portal.uploadFile")}
        </Button>
        <p className="text-xs text-muted-foreground">
          {t("portal.uploadHint", {
            size: formatFileSize(PORTAL_MAX_UPLOAD_BYTES),
          })}
        </p>
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {uploads.length > 0 ? (
        <ul
          className="divide-y rounded-md border"
          aria-label={t("portal.uploads")}
        >
          {uploads.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-1.5 p-3 text-sm">
              <div className="flex items-center gap-2">
                {entry.state === "done" ? (
                  <CheckCircle2Icon
                    className="size-4 shrink-0 text-brand"
                    aria-hidden="true"
                  />
                ) : entry.state === "error" ? (
                  <TriangleAlertIcon
                    className="size-4 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                ) : null}
                <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatFileSize(entry.size)}
                </span>
                {entry.state === "uploading" ? (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t("portal.cancelUpload", { name: entry.name })}
                    onClick={() => controllers.current.get(entry.id)?.abort()}
                  >
                    <XIcon className="size-4" />
                  </Button>
                ) : (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t("portal.dismissUpload", { name: entry.name })}
                    onClick={() =>
                      setUploads((current) =>
                        current.filter((item) => item.id !== entry.id),
                      )
                    }
                  >
                    <XIcon className="size-4" />
                  </Button>
                )}
              </div>
              {entry.state === "uploading" ? (
                <Progress
                  value={Math.round(entry.progress * 100)}
                  aria-label={t("portal.uploadProgress", { name: entry.name })}
                />
              ) : null}
              {entry.state === "error" ? (
                <p className="text-xs text-destructive" role="alert">
                  {entry.error}
                </p>
              ) : entry.state === "done" ? (
                <p className="sr-only" role="status">
                  {t("portal.uploadDone", { name: entry.name })}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {files === undefined ? (
        filesQuery.isError ? (
          <PortalQueryError
            onRetry={() => void filesQuery.refetch()}
            retrying={filesQuery.isFetching}
          />
        ) : (
          <PortalQueryLoading />
        )
      ) : files.length === 0 ? (
        <p className="rounded-md border p-4 text-sm text-muted-foreground">
          {t("portal.noFiles")}
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {files.map((file) => (
            <li
              key={file.id}
              className="flex flex-wrap items-center gap-3 p-3 text-sm"
            >
              <div className="me-auto min-w-0">
                <p className="truncate font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground">
                  {formatFileSize(file.size)} ·{" "}
                  {formatSiteDate(file.createdAt, locale)}
                </p>
              </div>
              <a
                className={cn(
                  sitesPressClass,
                  "inline-flex items-center gap-1 rounded-sm text-brand hover:underline",
                )}
                href={file.downloadUrl}
                download={file.name}
                aria-label={t("portal.downloadNamed", { name: file.name })}
              >
                <DownloadIcon className="size-4" aria-hidden="true" />
                {t("portal.download")}
              </a>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() =>
                  setPendingDelete({ id: file.id, name: file.name })
                }
                aria-label={t("portal.deleteFileNamed", { name: file.name })}
              >
                <Trash2Icon className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t("portal.deleteFileTitle")}
        description={t("portal.deleteFileDescription", {
          name: pendingDelete?.name ?? "",
        })}
        confirmLabel={t("common.delete")}
        pending={remove.isPending}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && remove.mutate(pendingDelete.id)}
      />
    </div>
  );
}
