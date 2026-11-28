"use client";

import {
  refreshCadenceSchema,
  type Source,
  type SourceKind,
  type SourceStatus,
  SourceNotFoundError,
} from "@systemcraft/shared";
import { safe } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckIcon,
  EyeIcon,
  Loader2Icon,
  PencilIcon,
  RefreshCwIcon,
  Trash2Icon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { IconButton } from "@systemcraft/design-system/components";
import { cn } from "@/lib/utils";
import { receiveSource, removeSource } from "@/lib/knowledge/cache";
import { client } from "@/lib/orpc/client";
import { ConflictWarning, GapWarning } from "./gap-warning";
import { SourceTypeIcon } from "./source-type-icon";
import { type SourceUploadItem as UploadItem } from "./use-source-upload";
import { failureMessage, invalidateKnowledge } from "./parity-helpers";

export function pluralCount(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

function formatSize(kind: SourceKind, size: number): string {
  if (size <= 0) return "";
  const bytes =
    kind === "file" || kind === "link" || kind === "crawl" || kind === "table";
  if (!bytes) return pluralCount(size, "character", "characters");
  return size < 1024 * 1024
    ? `${Math.max(1, Math.round(size / 1024))} KB`
    : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/** Lucide's check, drawn in once when a source turns ready while you watch. */
function DrawnCheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path
        d="M20 6 9 17l-5-5"
        pathLength={1}
        className="animate-draw [stroke-dasharray:1] motion-reduce:animate-none"
      />
    </svg>
  );
}

function StatusBadge({
  status,
  changed = false,
}: {
  status: SourceStatus;
  changed?: boolean;
}) {
  const enter = changed ? "animate-fade-in motion-reduce:animate-none" : "";
  switch (status) {
    case "uploaded":
      return (
        <Badge variant="outline" className={enter}>
          Uploaded
        </Badge>
      );
    case "processing":
      return (
        <Badge
          variant="outline"
          className={cn(
            "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-300",
            enter,
          )}
        >
          <Loader2Icon className="animate-spin" aria-hidden />
          Processing
        </Badge>
      );
    case "ready":
      return (
        <Badge
          variant="outline"
          className={cn(
            "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
            enter,
          )}
        >
          {changed ? <DrawnCheckIcon /> : <CheckIcon aria-hidden />}
          Ready
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="destructive" className={enter}>
          <TriangleAlertIcon aria-hidden />
          Failed
        </Badge>
      );
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

function UploadingBadge() {
  return (
    <Badge variant="outline">
      <Loader2Icon className="animate-spin" aria-hidden />
      Uploading
    </Badge>
  );
}

function isReplacing(source: Source): boolean {
  switch (source.status) {
    case "uploaded":
    case "processing":
      return source.chunkCount > 0;
    case "ready":
    case "failed":
      return false;
    default: {
      const unreachable: never = source.status;
      return unreachable;
    }
  }
}

function linkStatusText(source: Source): string {
  switch (source.status) {
    case "ready":
      return [
        formatSize("link", source.size),
        pluralCount(source.chunkCount, "chunk", "chunks"),
      ]
        .filter(Boolean)
        .join(" · ");
    case "failed":
      return (
        source.error ??
        "Generating knowledge from this link didn't finish. Refresh it to try again."
      );
    case "uploaded":
    case "processing":
      return isReplacing(source)
        ? "Generating knowledge, the current version keeps answering"
        : "Generating knowledge…";
    default: {
      const unreachable: never = source.status;
      return unreachable;
    }
  }
}

function sourceMeta(source: Source): ReactNode {
  const size = formatSize(source.kind, source.size);
  if (source.kind === "link") {
    const status = linkStatusText(source);
    return (
      <span className="flex flex-col">
        <span className="truncate" title={source.url ?? undefined}>
          {source.url}
        </span>
        {status ? (
          <span
            className={cn(
              "whitespace-normal",
              source.status === "failed" && "text-destructive",
            )}
          >
            {status}
          </span>
        ) : null}
        {source.status === "ready" && source.error ? (
          <span className="whitespace-normal text-amber-700 dark:text-amber-300">
            The new version couldn&apos;t be generated, so the previous one is
            still answering: {source.error}
          </span>
        ) : null}
      </span>
    );
  }
  switch (source.status) {
    case "failed":
      return (
        <span className="whitespace-normal text-destructive">
          {source.error ?? "Couldn't process this source."}
        </span>
      );
    case "ready": {
      const ready = [size, pluralCount(source.chunkCount, "chunk", "chunks")]
        .filter(Boolean)
        .join(" · ");
      if (!source.error) return ready;
      return (
        <>
          {ready}
          <span className="block whitespace-normal text-amber-700 dark:text-amber-300">
            The new version couldn&apos;t be processed, so the previous one is
            still answering: {source.error}
          </span>
        </>
      );
    }
    case "uploaded":
    case "processing":
      return isReplacing(source)
        ? [size, "Replacing, the current version keeps answering"]
            .filter(Boolean)
            .join(" · ")
        : size;
    default: {
      const unreachable: never = source.status;
      return unreachable;
    }
  }
}

export function UploadMeta({ upload }: { upload: UploadItem }) {
  if (upload.error) {
    return <span className="text-destructive">{upload.error}</span>;
  }
  return (
    <span className="flex items-center gap-2">
      <Progress
        value={upload.progress ?? 0}
        aria-label={`Uploading ${upload.name}`}
        className="w-24 shrink-0"
      />
      <span className="tabular-nums">{upload.progress ?? 0}%</span>
    </span>
  );
}

export function RowShell({
  kind,
  name,
  meta,
  badge,
  onOpen,
  entering = false,
  children,
}: {
  kind: SourceKind;
  name: string;
  meta: ReactNode;
  badge: ReactNode;
  onOpen?: () => void;
  entering?: boolean;
  children?: ReactNode;
}) {
  return (
    <li
      className={cn(
        "flex items-center gap-3 py-2.5 pr-2.5 pl-4 md:pl-5",
        entering && "animate-enter motion-reduce:animate-none",
      )}
    >
      <SourceTypeIcon kind={kind} name={name} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            title={`View the chunks of ${name}`}
            className="w-fit max-w-full truncate rounded-sm text-left text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {name}
          </button>
        ) : (
          <span className="truncate text-sm font-medium" title={name}>
            {name}
          </span>
        )}
        <span className="truncate text-xs text-muted-foreground">{meta}</span>
      </span>
      {badge}
      <span className="flex shrink-0 items-center gap-0.5">{children}</span>
    </li>
  );
}

/**
 * Only sources with a remote address can be refreshed automatically. Uploaded
 * files, pasted text, FAQs, tables and rich text are static. Drive imports
 * carry their Drive URL, so they qualify once the Drive connection is saved.
 */
function canAutoRefresh(source: Source): boolean {
  return (
    source.kind === "link" ||
    source.kind === "crawl" ||
    (source.url !== null && source.url !== "")
  );
}

function CadenceControl({ source }: { source: Source }) {
  const queryClient = useQueryClient();
  const cadence = useMutation({
    mutationFn: (value: string | null) => {
      const cadence = refreshCadenceSchema.parse(value ?? "off");
      return client.knowledgeParity.setRefreshCadence({
        id: source.id,
        cadence,
      });
    },
    onSuccess: (updated) => {
      receiveSource(queryClient, updated);
      invalidateKnowledge(queryClient, source.knowledgeBaseId ?? undefined);
    },
  });

  return (
    <Select
      value={source.refreshCadence}
      disabled={cadence.isPending}
      onValueChange={(value) => cadence.mutate(value)}
    >
      <SelectTrigger
        className="w-28"
        size="sm"
        aria-label={`Refresh cadence for ${source.name}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="off">Off</SelectItem>
        <SelectItem value="daily">Daily</SelectItem>
        <SelectItem value="weekly">Weekly</SelectItem>
        <SelectItem value="monthly">Monthly</SelectItem>
      </SelectContent>
    </Select>
  );
}

function SourceActions({
  source,
  knowledgeBaseId,
  upload,
  canPreview,
  uploading,
  busy,
  onRefresh,
  onPreview,
  onEdit,
  onDismissUpload,
}: {
  source: Source;
  knowledgeBaseId: string;
  upload: UploadItem | undefined;
  canPreview: boolean;
  uploading: boolean;
  busy: boolean;
  onRefresh: () => void;
  onPreview: () => void;
  onEdit: () => void;
  onDismissUpload: (key: string) => void;
}) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: async () => {
      const [error] = await safe(
        client.knowledgeParity.bulkSources({
          knowledgeBaseId,
          ids: [source.id],
          action: "delete",
        }),
      );
      if (error) throw error;
    },
    onSuccess: () => {
      removeSource(queryClient, source.id);
      invalidateKnowledge(queryClient, knowledgeBaseId);
      setConfirming(false);
    },
    onError: (error: unknown) => {
      if (error instanceof SourceNotFoundError) {
        removeSource(queryClient, source.id);
        invalidateKnowledge(queryClient, knowledgeBaseId);
        setConfirming(false);
      }
    },
  });
  const editable =
    source.kind === "text" ||
    source.kind === "faq" ||
    source.kind === "rich_text";
  const refreshable = source.kind === "link" || source.kind === "crawl";

  return (
    <>
      {canPreview ? (
        <IconButton label="View chunks" onClick={onPreview}>
          <EyeIcon aria-hidden />
        </IconButton>
      ) : null}
      {editable ? (
        <IconButton label="Edit" onClick={onEdit}>
          <PencilIcon aria-hidden />
        </IconButton>
      ) : null}
      {refreshable ? (
        <IconButton
          label="Refresh"
          disabled={busy || uploading}
          onClick={onRefresh}
        >
          {busy ? (
            <Loader2Icon className="animate-spin" aria-hidden />
          ) : (
            <RefreshCwIcon aria-hidden />
          )}
        </IconButton>
      ) : null}
      {upload?.error ? (
        <IconButton label="Dismiss" onClick={() => onDismissUpload(upload.key)}>
          <XIcon aria-hidden />
        </IconButton>
      ) : null}
      {uploading ? null : (
        <IconButton
          label="Delete source"
          disabled={remove.isPending}
          onClick={() => setConfirming(true)}
        >
          <Trash2Icon aria-hidden />
        </IconButton>
      )}
      <Dialog
        open={confirming}
        onOpenChange={(next) => {
          if (!remove.isPending) setConfirming(next);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete this source?</DialogTitle>
            <DialogDescription className="break-words">
              The agent stops using{" "}
              <span className="font-medium text-foreground">{source.name}</span>{" "}
              right away. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          {remove.isError ? (
            <p className="text-sm text-destructive">
              {failureMessage(remove.error, "Couldn't delete this source.")}
            </p>
          ) : null}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : null}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function SourceRow({
  source,
  upload,
  selected,
  onSelect,
  onPreview,
  onEdit,
  onDismissUpload,
  entering,
}: {
  source: Source;
  upload: UploadItem | undefined;
  selected: boolean;
  onSelect: () => void;
  onPreview: () => void;
  onEdit: () => void;
  onDismissUpload: (key: string) => void;
  entering: boolean;
}) {
  const queryClient = useQueryClient();
  const [statusAtMount] = useState(source.status);
  const knowledgeBaseId = source.knowledgeBaseId ?? "";
  const refresh = useMutation({
    mutationFn: async () => {
      const [error] = await safe(
        client.knowledgeParity.bulkSources({
          knowledgeBaseId,
          ids: [source.id],
          action: "refresh",
        }),
      );
      if (error) throw error;
    },
    onSuccess: () =>
      invalidateKnowledge(queryClient, knowledgeBaseId || undefined),
    onError: () => setFailedRefresh(true),
  });
  const uploading = upload?.progress != null && !upload.error;
  const generating =
    source.status === "uploaded" || source.status === "processing";
  const canPreview = source.chunkCount > 0 && !uploading;
  const [failedRefresh, setFailedRefresh] = useState(false);

  const meta = upload ? (
    <UploadMeta upload={upload} />
  ) : failedRefresh ? (
    <span className="text-destructive">
      Couldn&apos;t start the refresh. Try again.
    </span>
  ) : (
    sourceMeta(source)
  );
  const badge = uploading ? (
    <UploadingBadge />
  ) : (
    <StatusBadge
      key={source.status}
      status={source.status}
      changed={source.status !== statusAtMount}
    />
  );

  return (
    <li
      className={cn(
        "flex items-center gap-3 py-2.5 pr-2.5 pl-4 md:pl-5",
        entering && "animate-enter motion-reduce:animate-none",
      )}
    >
      <Checkbox
        checked={selected}
        onCheckedChange={() => onSelect()}
        aria-label={`Select ${source.name}`}
      />
      <SourceTypeIcon kind={source.kind} name={source.name} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <button
          type="button"
          disabled={!canPreview}
          onClick={onPreview}
          title={canPreview ? `View the chunks of ${source.name}` : undefined}
          className="w-fit max-w-full truncate rounded-sm text-left text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 disabled:no-underline disabled:hover:text-foreground"
        >
          {source.name}
        </button>
        <span className="truncate text-xs text-muted-foreground">{meta}</span>
      </span>
      {badge}
      <ConflictWarning count={source.conflictCount} />
      <GapWarning count={source.gapCount} subject="this source" />
      {canAutoRefresh(source) ? <CadenceControl source={source} /> : null}
      <span className="flex shrink-0 items-center gap-0.5">
        <SourceActions
          source={source}
          knowledgeBaseId={knowledgeBaseId}
          upload={upload}
          canPreview={canPreview}
          uploading={uploading}
          busy={refresh.isPending || generating}
          onRefresh={() => {
            setFailedRefresh(false);
            refresh.mutate();
          }}
          onPreview={onPreview}
          onEdit={onEdit}
          onDismissUpload={onDismissUpload}
        />
      </span>
    </li>
  );
}
