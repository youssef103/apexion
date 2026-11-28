"use client";

import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  type MediaFile,
  type MediaSort,
  type MediaSource,
  type MediaTypeFilter,
  type MediaView,
} from "@systemcraft/shared";
import {
  Button,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  DownloadIcon,
  FileArchiveIcon,
  FileAudioIcon,
  FileImageIcon,
  FileTextIcon,
  FileVideoIcon,
  FolderIcon,
  FolderPlusIcon,
  Grid2X2Icon,
  ImageIcon,
  LinkIcon,
  ListIcon,
  MoreVerticalIcon,
  PencilIcon,
  RotateCcwIcon,
  SearchIcon,
  SparklesIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import {
  ConfirmDialog,
  CreateFolderDialog,
  DriveDialog,
  MoveDialog,
  PreviewDialog,
  StorageDialog,
  UploadUrlDialog,
  type DrivePickerFile,
} from "./media-dialogs";
import { formatBytes, MediaEmptyState, relativeTime } from "./media-shared";

type UploadRow = {
  id: string;
  name: string;
  size: number;
  status: "uploading" | "success" | "error";
};

async function imageDimensions(file: File): Promise<{
  width: number | null;
  height: number | null;
}> {
  if (!file.type.startsWith("image/")) return { width: null, height: null };
  try {
    const bitmap = await createImageBitmap(file);
    const result = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return result;
  } catch {
    return { width: null, height: null };
  }
}

export function MediaStorageScreen() {
  const t = useTranslations("media");
  const sourceLabels: Record<MediaSource, string> = {
    all: t("common.all"),
    myMedia: t("screen.myMedia"),
    backgrounds: "Backgrounds",
    unsplash: "Unsplash",
    pixabay: "Pixabay",
    canva: "Canva",
  };
  const sortLabels: Record<MediaSort, string> = {
    nameAsc: t("screen.sortNameAsc"),
    nameDesc: t("screen.sortNameDesc"),
    sizeAsc: t("screen.sortSizeAsc"),
    sizeDesc: t("screen.sortSizeDesc"),
    updatedDesc: t("screen.sortUpdatedDesc"),
    updatedAsc: t("screen.sortUpdatedAsc"),
  };
  const typeLabels: Record<MediaTypeFilter, string> = {
    all: t("common.all"),
    photos: t("screen.photos"),
    videos: t("screen.videos"),
    audio: t("screen.audio"),
    docs: t("screen.docs"),
    other: t("screen.other"),
  };
  const sourceOptions = (Object.keys(sourceLabels) as MediaSource[]).map(
    (value) => ({ value, label: sourceLabels[value] }),
  );
  const sortOptions = (Object.keys(sortLabels) as MediaSort[]).map((value) => ({
    value,
    label: sortLabels[value],
  }));
  const typeOptions = (Object.keys(typeLabels) as MediaTypeFilter[]).map(
    (value) => ({ value, label: typeLabels[value] }),
  );
  const pageSizeOptions = [10, 20, 30, 40].map((value) => ({
    value: String(value),
    label: t("screen.perPage", { count: value }),
  }));

  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const searchParams = useSearchParams();

  const [folderId, setFolderId] = useState<string | null>(null);
  const [view, setView] = useState<MediaView>("grid");
  const [source, setSource] = useState<MediaSource>("myMedia");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<MediaSort>("updatedDesc");
  const [type, setType] = useState<MediaTypeFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<10 | 20 | 30 | 40>(10);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [selectedFolders, setSelectedFolders] = useState<Set<string>>(
    new Set(),
  );
  const [foldersOpen, setFoldersOpen] = useState(true);
  const [inTrash, setInTrash] = useState(searchParams.get("view") === "trash");
  const [dragActive, setDragActive] = useState(false);
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [uploadPanelOpen, setUploadPanelOpen] = useState(true);
  const [preview, setPreview] = useState<MediaFile | null>(null);
  const [folderDialog, setFolderDialog] = useState(false);
  const [urlDialog, setUrlDialog] = useState(false);
  const [storageDialog, setStorageDialog] = useState(
    searchParams.get("dialog") === "storage",
  );
  const [driveDialog, setDriveDialog] = useState(false);
  const [moveDialog, setMoveDialog] = useState<{
    kind: "files" | "folder" | "bulk";
    ids: string[];
  } | null>(null);
  const [confirm, setConfirm] = useState<{
    title: string;
    description: string;
    action: () => Promise<void>;
  } | null>(null);

  const listInput = {
    folderId: source === "all" ? undefined : folderId,
    search,
    type,
    sort,
    page,
    pageSize,
  };

  const filesQuery = useQuery({
    ...orpc.media.list.queryOptions({ input: listInput }),
    placeholderData: keepPreviousData,
    enabled: !inTrash,
  });
  const foldersQuery = useQuery(
    orpc.media.listFolders.queryOptions({ input: { folderId } }),
  );
  const allFoldersQuery = useQuery(
    orpc.media.listFolders.queryOptions({ input: {} }),
  );
  const pathQuery = useQuery({
    ...orpc.media.folderPath.queryOptions({ input: { folderId } }),
    enabled: Boolean(folderId),
  });
  const storageQuery = useQuery(orpc.media.storageUsage.queryOptions());
  const driveQuery = useQuery(orpc.media.driveStatus.queryOptions());
  const driveFilesQuery = useQuery({
    ...orpc.media.driveList.queryOptions(),
    enabled: driveDialog && Boolean(driveQuery.data?.connected),
  });
  const trashQuery = useQuery({
    ...orpc.media.trashList.queryOptions(),
    enabled: inTrash,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: orpc.media.key() });
  };

  const showError = (error: unknown) => {
    toast.error(
      error instanceof Error ? error.message : t("screen.somethingWrong"),
    );
  };

  const createFolder = useMutation({
    mutationFn: async (input: { name: string; parentId?: string | null }) =>
      client.media.createFolder(input),
    onSuccess: () => {
      refresh();
      toast.success(t("screen.folderCreated"));
    },
    onError: showError,
  });
  const renameFolder = useMutation({
    mutationFn: async (input: { id: string; name: string }) =>
      client.media.renameFolder(input),
    onError: showError,
  });
  const moveFolder = useMutation({
    mutationFn: async (input: { id: string; parentId: string | null }) =>
      client.media.moveFolder(input),
    onError: showError,
  });
  const trashFolder = useMutation({
    mutationFn: async (input: { id: string }) =>
      client.media.trashFolder(input),
    onError: showError,
  });
  const moveFile = useMutation({
    mutationFn: async (input: { id: string; folderId: string | null }) =>
      client.media.moveFile(input),
    onError: showError,
  });
  const trashFile = useMutation({
    mutationFn: async (input: { id: string }) => client.media.trashFile(input),
    onError: showError,
  });
  const bulkTrash = useMutation({
    mutationFn: async (input: { ids: string[] }) =>
      client.media.bulkTrash(input),
    onError: showError,
  });
  const bulkMove = useMutation({
    mutationFn: async (input: { ids: string[]; folderId?: string | null }) =>
      client.media.bulkMove(input),
    onError: showError,
  });
  const updateFile = useMutation({
    mutationFn: async (input: {
      id: string;
      name?: string;
      tags?: string[];
      description?: string;
      altText?: string;
    }) => client.media.update(input),
    onError: showError,
  });
  const replaceFile = useMutation({
    mutationFn: async (input: {
      id: string;
      key: string;
      name: string;
      mime: Parameters<typeof client.media.replace>[0]["mime"];
      size: number;
      width?: number | null;
      height?: number | null;
    }) => client.media.replace(input),
    onError: showError,
  });
  const importUrl = useMutation({
    mutationFn: async (input: { url: string; folderId?: string | null }) =>
      client.media.importUrl(input),
    onError: showError,
  });
  const getLink = useMutation({
    mutationFn: async (input: { id: string }) => client.media.getLink(input),
    onError: showError,
  });
  const restoreItem = useMutation({
    mutationFn: async (input: { kind: "file" | "folder"; id: string }) =>
      client.media.restoreItem(input),
    onError: showError,
  });
  const deleteTrashItem = useMutation({
    mutationFn: async (input: { kind: "file" | "folder"; id: string }) =>
      client.media.deleteTrashItem(input),
    onError: showError,
  });
  const emptyTrash = useMutation({
    mutationFn: async () => client.media.emptyTrash(),
    onError: showError,
  });
  const driveImport = useMutation({
    mutationFn: async (input: {
      files: { id: string; name: string; mime?: string }[];
      folderId?: string | null;
    }) => client.media.driveImport(input),
    onError: showError,
  });
  const driveDisconnect = useMutation({
    mutationFn: async () => client.media.driveDisconnect(),
    onError: showError,
  });

  async function uploadFiles(
    files: File[],
    targetFolderId: string | null,
  ): Promise<void> {
    for (const file of files) {
      const row: UploadRow = {
        id: `${Date.now()}-${file.name}`,
        name: file.name,
        size: file.size,
        status: "uploading",
      };
      setUploads((current) => [row, ...current]);
      setUploadPanelOpen(true);
      const dimensions = await imageDimensions(file);
      try {
        const upload = await client.media.createUpload({
          name: file.name,
          mime: (file.type || "application/octet-stream") as Parameters<
            typeof client.media.createUpload
          >[0]["mime"],
          size: file.size,
          folderId: targetFolderId,
        });
        const response = await fetch(upload.uploadUrl, {
          method: "PUT",
          headers: upload.headers,
          body: file,
        });
        if (!response.ok)
          throw new Error(t("screen.uploadFailedFor", { name: file.name }));
        await client.media.confirmUpload({
          key: upload.key,
          name: file.name,
          mime: (file.type || "application/octet-stream") as Parameters<
            typeof client.media.confirmUpload
          >[0]["mime"],
          size: file.size,
          width: dimensions.width,
          height: dimensions.height,
          folderId: targetFolderId,
        });
        setUploads((current) =>
          current.map((item) =>
            item.id === row.id ? { ...item, status: "success" } : item,
          ),
        );
      } catch (error) {
        setUploads((current) =>
          current.map((item) =>
            item.id === row.id ? { ...item, status: "error" } : item,
          ),
        );
        showError(error);
      }
    }
    refresh();
  }

  async function uploadFolder(files: File[]): Promise<void> {
    const existing = allFoldersQuery.data ?? [];
    let working = [...existing];
    for (const file of files) {
      const parts = (file.webkitRelativePath || file.name)
        .split("/")
        .slice(0, -1);
      let parentId: string | null = null;
      for (const part of parts) {
        const found = working.find(
          (folder) => folder.parentId === parentId && folder.name === part,
        );
        if (found) {
          parentId = found.id;
          continue;
        }
        const created = await client.media.createFolder({
          name: part,
          parentId,
        });
        working = [
          ...working,
          { ...created, createdAt: new Date().toISOString() },
        ];
        parentId = created.id;
      }
      await uploadFiles([file], parentId);
    }
    refresh();
  }

  function chooseReplacement(file: MediaFile): void {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = file.mime;
    picker.onchange = async () => {
      const chosen = picker.files?.[0];
      if (!chosen) return;
      const dimensions = await imageDimensions(chosen);
      try {
        const upload = await client.media.createUpload({
          name: chosen.name,
          mime: (chosen.type || file.mime) as Parameters<
            typeof client.media.createUpload
          >[0]["mime"],
          size: chosen.size,
          folderId: file.folderId,
        });
        const response = await fetch(upload.uploadUrl, {
          method: "PUT",
          headers: upload.headers,
          body: chosen,
        });
        if (!response.ok) throw new Error(t("screen.uploadFailed"));
        await replaceFile.mutateAsync({
          id: file.id,
          key: upload.key,
          name: chosen.name,
          mime: (chosen.type || file.mime) as Parameters<
            typeof client.media.replace
          >[0]["mime"],
          size: chosen.size,
          width: dimensions.width,
          height: dimensions.height,
        });
        refresh();
        toast.success(t("screen.fileReplaced"));
      } catch (error) {
        showError(error);
      }
    };
    picker.click();
  }

  const selectedCount = selectedFiles.size + selectedFolders.size;
  const clearSelection = () => {
    setSelectedFiles(new Set());
    setSelectedFolders(new Set());
  };

  const files = filesQuery.data?.items ?? [];
  const folders = foldersQuery.data ?? [];
  const allFolders = allFoldersQuery.data ?? [];
  const breadcrumb = pathQuery.data ?? [];
  const stockSource = source !== "all" && source !== "myMedia";
  const showEmpty = !stockSource && files.length === 0 && !filesQuery.isLoading;
  const total = filesQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div
      className={cn(
        "@container relative mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8",
        dragActive &&
          "after:absolute after:inset-2 after:z-30 after:rounded-xl after:border-2 after:border-dashed after:border-primary after:bg-primary/5",
      )}
      onDragEnter={(event) => {
        event.preventDefault();
        setDragActive(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragActive(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragActive(false);
        const dropped = Array.from(event.dataTransfer.files);
        if (dropped.length > 0) void uploadFiles(dropped, folderId);
      }}
    >
      {inTrash ? (
        <div className="flex flex-col gap-6">
          <div>
            <Button
              variant="link"
              className="h-auto px-0 text-sm"
              onClick={() => setInTrash(false)}
            >
              <ArrowLeftIcon className="size-4" /> {t("screen.backToMedia")}
            </Button>
            <h1 className="mt-3 font-display text-3xl tracking-[-0.04em]">
              {t("screen.trash")}
            </h1>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
            <p className="text-sm text-muted-foreground">
              {t("screen.itemsInTrash", {
                count: trashQuery.data?.items.length ?? 0,
              })}
            </p>
            <Button
              variant="outline"
              size="sm"
              disabled={!trashQuery.data?.items.length}
              onClick={() =>
                setConfirm({
                  title: t("screen.emptyTrashTitle"),
                  description: t("screen.emptyTrashDescription"),
                  action: async () => {
                    await emptyTrash.mutateAsync();
                    refresh();
                    toast.success(t("screen.trashEmptied"));
                  },
                })
              }
            >
              <Trash2Icon className="size-4" /> {t("screen.emptyTrash")}
            </Button>
          </div>
          {trashQuery.data?.items.length ? (
            <div className="rounded-xl border border-border bg-card">
              {trashQuery.data.items.map((item) => (
                <div
                  key={`${item.kind}-${item.id}`}
                  className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0"
                >
                  <span className="flex size-9 items-center justify-center rounded-lg bg-muted">
                    {item.kind === "folder" ? (
                      <FolderIcon className="size-4" />
                    ) : (
                      <FileArchiveIcon className="size-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {t("screen.deleted", {
                        time: relativeTime(item.deletedAt, t),
                      })}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      restoreItem
                        .mutateAsync({ kind: item.kind, id: item.id })
                        .then(() => {
                          refresh();
                          toast.success(t("screen.itemRestored"));
                        })
                        .catch(showError)
                    }
                  >
                    <RotateCcwIcon className="size-4" /> {t("screen.restore")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("screen.deletePermanently", {
                      name: item.name,
                    })}
                    onClick={() =>
                      setConfirm({
                        title: t("screen.deletePermanentlyTitle"),
                        description: t("screen.deletePermanentlyDescription", {
                          name: item.name,
                        }),
                        action: async () => {
                          await deleteTrashItem.mutateAsync({
                            kind: item.kind,
                            id: item.id,
                          });
                          refresh();
                        },
                      })
                    }
                  >
                    <Trash2Icon className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <MediaEmptyState label={t("screen.noFiles")} />
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="font-display text-3xl tracking-[-0.04em]">
                {t("screen.title")}
              </h1>
              <p className="text-sm text-muted-foreground">
                {t("screen.description")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                disabled
                title={t("screen.canvaUnavailable")}
              >
                <span className="size-3.5 rounded-full bg-primary/60" />{" "}
                {t("screen.connectCanva")}
              </Button>
              <Button variant="outline" onClick={() => setDriveDialog(true)}>
                <span className="size-3.5 rounded-sm border border-current" />{" "}
                Connect Drive
              </Button>
              <Button
                variant="outline"
                size="icon"
                disabled
                title={t("screen.contentAiUnavailable")}
                aria-label={t("screen.openContentAi")}
              >
                <SparklesIcon />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label={t("screen.createFolder")}
                onClick={() => setFolderDialog(true)}
              >
                <FolderPlusIcon />
              </Button>
              <div className="flex">
                <Button
                  className="rounded-r-none"
                  onClick={() => fileInput.current?.click()}
                >
                  <UploadIcon className="size-4" /> {t("screen.upload")}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        className="rounded-l-none border-l border-primary-foreground/25 px-2"
                        aria-label={t("screen.moreUploadOptions")}
                      />
                    }
                  >
                    <ChevronDownIcon className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() => fileInput.current?.click()}
                    >
                      {t("screen.uploadFile")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => folderInput.current?.click()}
                    >
                      {t("screen.uploadFolder")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setUrlDialog(true)}>
                      {t("dialogs.uploadUrlTitle")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={t("screen.moreOptions")}
                    />
                  }
                >
                  <MoreVerticalIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setInTrash(true)}>
                    <Trash2Icon className="size-4" /> {t("screen.trash")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setStorageDialog(true)}>
                    <span className="text-xs text-muted-foreground">
                      {t("dialogs.storageUsed", {
                        size: formatBytes(storageQuery.data?.usedBytes ?? 0),
                      })}
                    </span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => {
              const chosen = Array.from(event.target.files ?? []);
              if (chosen.length) void uploadFiles(chosen, folderId);
              event.target.value = "";
            }}
          />
          <input
            ref={folderInput}
            type="file"
            multiple
            className="hidden"
            // @ts-expect-error non-standard but supported by Chromium/WebKit
            webkitdirectory=""
            onChange={(event) => {
              const chosen = Array.from(event.target.files ?? []);
              if (chosen.length) void uploadFolder(chosen);
              event.target.value = "";
            }}
          />

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={source}
              items={sourceOptions}
              onValueChange={(value) =>
                value && setSource(value as MediaSource)
              }
            >
              <SelectTrigger className="w-44" aria-label={t("screen.source")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sourceOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative max-w-full min-w-0 flex-1 sm:min-w-56">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder={t("screen.searchPlaceholder")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </div>
            <Select
              value={sort}
              items={sortOptions}
              onValueChange={(value) => value && setSort(value as MediaSort)}
            >
              <SelectTrigger className="w-56" aria-label={t("screen.sort")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sortOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={type}
              items={typeOptions}
              onValueChange={(value) =>
                value && setType(value as MediaTypeFilter)
              }
            >
              <SelectTrigger className="w-32" aria-label={t("screen.type")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {typeOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex overflow-hidden rounded-lg border border-border">
              <Button
                variant={view === "grid" ? "secondary" : "ghost"}
                size="icon-sm"
                className="rounded-none"
                aria-label={t("screen.gridView")}
                onClick={() => setView("grid")}
              >
                <Grid2X2Icon />
              </Button>
              <Button
                variant={view === "list" ? "secondary" : "ghost"}
                size="icon-sm"
                className="rounded-none"
                aria-label={t("screen.listView")}
                onClick={() => setView("list")}
              >
                <ListIcon />
              </Button>
            </div>
          </div>

          {stockSource ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card py-16 text-center">
              <ImageIcon className="size-10 text-muted-foreground" />
              <p className="font-medium">{sourceLabels[source]}</p>
              <p className="text-sm text-muted-foreground">
                {t("screen.sourceNotConnected")}
              </p>
            </div>
          ) : (
            <>
              {(breadcrumb.length > 0 || folderId) && (
                <div className="flex flex-wrap items-center gap-1 text-sm">
                  <button
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => setFolderId(null)}
                  >
                    {t("common.allMedia")}
                  </button>
                  {breadcrumb.map((crumb) => (
                    <span key={crumb.id} className="flex items-center gap-1">
                      <ChevronRightIcon className="size-3.5 text-muted-foreground" />
                      <button
                        className={cn(
                          crumb.id === folderId
                            ? "font-medium"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                        onClick={() => setFolderId(crumb.id)}
                      >
                        {crumb.name}
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <section className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <button
                    className="flex items-center gap-1.5 text-sm font-medium"
                    onClick={() => setFoldersOpen((open) => !open)}
                  >
                    {t("screen.folders")}
                    {foldersOpen ? (
                      <ChevronUpIcon className="size-4" />
                    ) : (
                      <ChevronDownIcon className="size-4" />
                    )}
                    {selectedFolders.size > 0 ? (
                      <span className="ml-2 text-muted-foreground">
                        {t("screen.selected", { count: selectedFolders.size })}
                      </span>
                    ) : null}
                  </button>
                  {selectedCount > 0 ? (
                    <div className="flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          clearSelection();
                          toast.success(t("screen.selectionCleared"));
                        }}
                      >
                        <XIcon className="size-4" />{" "}
                        {t("screen.selected", { count: selectedCount })}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("screen.downloadSelected")}
                        onClick={() => {
                          void Promise.all(
                            [...selectedFiles].map(async (id) => {
                              const result = await safe(
                                client.media.downloadUrl({ id }),
                              );
                              if (!result.error)
                                window.open(result.data.url, "_blank");
                            }),
                          );
                        }}
                      >
                        <DownloadIcon />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("screen.moveSelected")}
                        onClick={() =>
                          setMoveDialog({
                            kind: "bulk",
                            ids: [...selectedFiles, ...selectedFolders],
                          })
                        }
                      >
                        <FolderPlusIcon />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("screen.deleteSelected")}
                        onClick={() =>
                          setConfirm({
                            title: t("screen.moveSelectedToTrashTitle"),
                            description: t(
                              "screen.moveSelectedToTrashDescription",
                            ),
                            action: async () => {
                              if (selectedFiles.size) {
                                await bulkTrash.mutateAsync({
                                  ids: [...selectedFiles],
                                });
                              }
                              for (const id of selectedFolders) {
                                await trashFolder.mutateAsync({ id });
                              }
                              clearSelection();
                              refresh();
                            },
                          })
                        }
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  ) : null}
                </div>
                {foldersOpen && folders.length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {folders.map((folder) => (
                      <div
                        key={folder.id}
                        className={cn(
                          "group flex items-center gap-2 rounded-lg border border-border bg-muted/60 px-3 py-3",
                          selectedFolders.has(folder.id) &&
                            "ring-2 ring-primary",
                        )}
                      >
                        <Checkbox
                          aria-label={t("screen.select", { name: folder.name })}
                          checked={selectedFolders.has(folder.id)}
                          onCheckedChange={(checked) => {
                            const next = new Set(selectedFolders);
                            if (checked) next.add(folder.id);
                            else next.delete(folder.id);
                            setSelectedFolders(next);
                          }}
                        />
                        <button
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          onClick={() => {
                            setFolderId(folder.id);
                            setPage(1);
                          }}
                        >
                          <ImageIcon className="size-5 shrink-0 text-muted-foreground" />
                          <span className="truncate text-sm font-medium">
                            {folder.name}
                          </span>
                        </button>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t("screen.optionsFor", {
                                  name: folder.name,
                                })}
                              />
                            }
                          >
                            <MoreVerticalIcon />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onSelect={() =>
                                setSelectedFolders(
                                  (current) => new Set([...current, folder.id]),
                                )
                              }
                            >
                              {t("screen.select")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => {
                                const name = window.prompt(
                                  t("dialogs.folderNameLabel"),
                                  folder.name,
                                );
                                if (name?.trim()) {
                                  renameFolder
                                    .mutateAsync({
                                      id: folder.id,
                                      name: name.trim(),
                                    })
                                    .then(refresh)
                                    .catch(showError);
                                }
                              }}
                            >
                              {t("screen.rename")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() =>
                                setMoveDialog({
                                  kind: "folder",
                                  ids: [folder.id],
                                })
                              }
                            >
                              {t("screen.moveToFolder")}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() =>
                                trashFolder
                                  .mutateAsync({ id: folder.id })
                                  .then(() => {
                                    refresh();
                                    toast.success(
                                      t("screen.folderMovedToTrash"),
                                    );
                                  })
                                  .catch(showError)
                              }
                            >
                              {t("screen.moveToTrash")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    ))}
                  </div>
                ) : null}
              </section>

              <section className="flex flex-col gap-3">
                {files.length > 0 ? (
                  <h2 className="text-sm font-medium">{t("screen.files")}</h2>
                ) : null}
                {showEmpty ? (
                  <MediaEmptyState label={t("screen.noFiles")} />
                ) : view === "grid" ? (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {files.map((file) => (
                      <GridCard
                        key={file.id}
                        file={file}
                        selected={selectedFiles.has(file.id)}
                        onSelect={(checked) => {
                          const next = new Set(selectedFiles);
                          if (checked) next.add(file.id);
                          else next.delete(file.id);
                          setSelectedFiles(next);
                        }}
                        onOpen={() => setPreview(file)}
                        onDownload={() => {
                          void safe(
                            client.media.downloadUrl({ id: file.id }),
                          ).then((result) => {
                            if (!result.error)
                              window.open(result.data.url, "_blank");
                          });
                        }}
                        onTrash={() =>
                          trashFile
                            .mutateAsync({ id: file.id })
                            .then(() => {
                              refresh();
                              toast.success(t("screen.fileMovedToTrash"));
                            })
                            .catch(showError)
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-border bg-card">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-10">
                            <Checkbox
                              aria-label={t("screen.selectAllFiles")}
                              checked={
                                files.length > 0 &&
                                selectedFiles.size === files.length
                              }
                              onCheckedChange={(checked) =>
                                setSelectedFiles(
                                  checked
                                    ? new Set(files.map((f) => f.id))
                                    : new Set(),
                                )
                              }
                            />
                          </TableHead>
                          <TableHead>{t("screen.media")}</TableHead>
                          <TableHead>{t("screen.name")}</TableHead>
                          <TableHead>{t("screen.updatedOn")}</TableHead>
                          <TableHead>{t("screen.fileSize")}</TableHead>
                          <TableHead>{t("screen.dimensions")}</TableHead>
                          <TableHead className="text-right">
                            {t("screen.actions")}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {files.map((file) => (
                          <TableRow key={file.id}>
                            <TableCell>
                              <Checkbox
                                aria-label={t("screen.select", {
                                  name: file.name,
                                })}
                                checked={selectedFiles.has(file.id)}
                                onCheckedChange={(checked) => {
                                  const next = new Set(selectedFiles);
                                  if (checked) next.add(file.id);
                                  else next.delete(file.id);
                                  setSelectedFiles(next);
                                }}
                              />
                            </TableCell>
                            <TableCell>
                              {file.mime.startsWith("image/") ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={file.downloadUrl}
                                  alt=""
                                  className="size-10 rounded object-cover"
                                />
                              ) : (
                                <FileGlyph kind={file.kind} />
                              )}
                            </TableCell>
                            <TableCell>
                              <button
                                className="text-sm font-medium hover:underline"
                                onClick={() => setPreview(file)}
                              >
                                {file.name}
                              </button>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {new Date(file.updatedAt).toLocaleDateString()}
                            </TableCell>
                            <TableCell className="text-sm">
                              {formatBytes(file.size)}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {file.width && file.height
                                ? `${file.width} × ${file.height} px`
                                : "—"}
                            </TableCell>
                            <TableCell className="text-right">
                              <RowMenu
                                file={file}
                                onEdit={() => setPreview(file)}
                                onReplace={() => chooseReplacement(file)}
                                onRename={() => {
                                  const name = window.prompt(
                                    t("screen.fileName"),
                                    file.name,
                                  );
                                  if (name?.trim()) {
                                    updateFile
                                      .mutateAsync({
                                        id: file.id,
                                        name: name.trim(),
                                      })
                                      .then(() => {
                                        refresh();
                                        toast.success(t("screen.fileRenamed"));
                                      })
                                      .catch(showError);
                                  }
                                }}
                                onLink={() =>
                                  getLink
                                    .mutateAsync({ id: file.id })
                                    .then(async (result) => {
                                      await navigator.clipboard.writeText(
                                        result.token,
                                      );
                                      toast.success(
                                        t("screen.copiedToClipboard"),
                                      );
                                      refresh();
                                    })
                                    .catch(showError)
                                }
                                onMove={() =>
                                  setMoveDialog({
                                    kind: "files",
                                    ids: [file.id],
                                  })
                                }
                                onDownload={() => {
                                  void safe(
                                    client.media.downloadUrl({ id: file.id }),
                                  ).then((result) => {
                                    if (!result.error)
                                      window.open(result.data.url, "_blank");
                                  });
                                }}
                                onTrash={() =>
                                  trashFile
                                    .mutateAsync({ id: file.id })
                                    .then(() => {
                                      refresh();
                                      toast.success(
                                        t("screen.fileMovedToTrash"),
                                      );
                                    })
                                    .catch(showError)
                                }
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border p-3">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={page <= 1}
                        onClick={() =>
                          setPage((value) => Math.max(1, value - 1))
                        }
                      >
                        <ChevronLeftIcon className="size-4" />{" "}
                        {t("screen.previous")}
                      </Button>
                      <span className="text-sm tabular-nums">{page}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={page >= totalPages}
                        onClick={() =>
                          setPage((value) => Math.min(totalPages, value + 1))
                        }
                      >
                        {t("screen.next")}{" "}
                        <ChevronRightIcon className="size-4" />
                      </Button>
                      <Select
                        value={String(pageSize)}
                        items={pageSizeOptions}
                        onValueChange={(value) => {
                          if (value) {
                            setPageSize(Number(value) as 10 | 20 | 30 | 40);
                            setPage(1);
                          }
                        }}
                      >
                        <SelectTrigger
                          className="w-24"
                          aria-label={t("screen.rowsPerPage")}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {pageSizeOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}

      {uploads.length > 0 ? (
        <div className="fixed right-4 bottom-4 z-50 w-80 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <button
              className="flex items-center gap-2 text-sm font-medium"
              onClick={() => setUploadPanelOpen((open) => !open)}
            >
              {uploadPanelOpen ? (
                <ChevronDownIcon className="size-4" />
              ) : (
                <ChevronUpIcon className="size-4" />
              )}
              {t("screen.uploadedCount", {
                count: uploads.filter((row) => row.status === "success").length,
              })}
            </button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("screen.closeUploadPanel")}
              onClick={() => setUploads([])}
            >
              <XIcon className="size-4" />
            </Button>
          </div>
          {uploadPanelOpen ? (
            <div className="max-h-64 overflow-y-auto">
              {uploads.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-b-0"
                >
                  <span className="flex size-8 items-center justify-center rounded bg-muted">
                    <UploadIcon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{row.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(row.size)}
                    </p>
                  </div>
                  {row.status === "success" ? (
                    <span className="text-primary">
                      <CheckIcon className="size-4" />
                    </span>
                  ) : row.status === "error" ? (
                    <span className="text-destructive">
                      <XIcon className="size-4" />
                    </span>
                  ) : (
                    <span className="size-4 animate-spin rounded-full border-2 border-muted border-t-primary" />
                  )}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <CreateFolderDialog
        open={folderDialog}
        onOpenChange={setFolderDialog}
        onCreate={async (name) => {
          await createFolder.mutateAsync({ name, parentId: folderId });
        }}
      />
      <UploadUrlDialog
        open={urlDialog}
        onOpenChange={setUrlDialog}
        onImport={async (url) => {
          await importUrl.mutateAsync({ url, folderId });
          refresh();
          toast.success(t("screen.fileImported"));
        }}
      />
      <StorageDialog
        open={storageDialog}
        onOpenChange={setStorageDialog}
        usedBytes={storageQuery.data?.usedBytes ?? 0}
      />
      <PreviewDialog
        file={preview}
        onClose={() => setPreview(null)}
        onSave={async (values) => {
          if (!preview) return;
          await updateFile.mutateAsync({ id: preview.id, ...values });
          refresh();
          toast.success(t("screen.changesSaved"));
        }}
        onCopyLink={async () => {
          if (!preview) return;
          const result = await getLink.mutateAsync({ id: preview.id });
          await navigator.clipboard.writeText(result.token);
          toast.success(t("screen.copiedToClipboard"));
          refresh();
        }}
        onDownload={async () => {
          if (!preview) return;
          const result = await safe(
            client.media.downloadUrl({ id: preview.id }),
          );
          if (!result.error) window.open(result.data.url, "_blank");
        }}
        onReplace={() => {
          setPreview(null);
          fileInput.current?.click();
        }}
      />
      <MoveDialog
        open={Boolean(moveDialog)}
        onOpenChange={(open) => !open && setMoveDialog(null)}
        folders={allFolders}
        onMove={async (target) => {
          if (!moveDialog) return;
          if (moveDialog.kind === "folder") {
            await moveFolder.mutateAsync({
              id: moveDialog.ids[0]!,
              parentId: target,
            });
          } else if (moveDialog.kind === "files") {
            await moveFile.mutateAsync({
              id: moveDialog.ids[0]!,
              folderId: target,
            });
          } else {
            const result = await bulkMove.mutateAsync({
              ids: moveDialog.ids.filter((id) => selectedFiles.has(id)),
              folderId: target,
            });
            const folderIds = moveDialog.ids.filter((id) =>
              selectedFolders.has(id),
            );
            for (const id of folderIds) {
              await moveFolder.mutateAsync({ id, parentId: target });
            }
            toast.success(
              t("screen.itemsMoved", {
                count: result.moved + folderIds.length,
              }),
            );
          }
          clearSelection();
          refresh();
        }}
      />
      <DriveDialog
        open={driveDialog}
        onOpenChange={setDriveDialog}
        connected={Boolean(driveQuery.data?.connected)}
        needsReconsent={Boolean(driveQuery.data?.needsReconsent)}
        error={
          driveFilesQuery.error
            ? String(
                (driveFilesQuery.error as { message?: unknown }).message ??
                  driveFilesQuery.error,
              )
            : undefined
        }
        files={(driveFilesQuery.data?.files ?? []) as DrivePickerFile[]}
        onConnect={() => {
          // A full navigation is required: the start route redirects to Google.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign("/auth/google-drive/start");
        }}
        onImport={async (files) => {
          await driveImport.mutateAsync({
            files: files.map((file) => ({
              id: file.id,
              name: file.name,
              mime: file.mime,
            })),
            folderId,
          });
          refresh();
          toast.success(t("screen.filesImportedFromDrive"));
        }}
        onDisconnect={async () => {
          await driveDisconnect.mutateAsync();
          refresh();
        }}
      />
      {confirm ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirm(null)}
          title={confirm.title}
          description={confirm.description}
          onConfirm={confirm.action}
        />
      ) : null}
    </div>
  );
}

function FileGlyph({ kind }: { kind: MediaFile["kind"] }) {
  switch (kind) {
    case "photos":
      return <FileImageIcon className="size-5 text-muted-foreground" />;
    case "videos":
      return <FileVideoIcon className="size-5 text-muted-foreground" />;
    case "audio":
      return <FileAudioIcon className="size-5 text-muted-foreground" />;
    case "docs":
      return <FileTextIcon className="size-5 text-muted-foreground" />;
    default:
      return <FileArchiveIcon className="size-5 text-muted-foreground" />;
  }
}

function GridCard({
  file,
  selected,
  onSelect,
  onOpen,
  onDownload,
  onTrash,
}: {
  file: MediaFile;
  selected: boolean;
  onSelect: (checked: boolean) => void;
  onOpen: () => void;
  onDownload: () => void;
  onTrash: () => void;
}) {
  const t = useTranslations("media");
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-xl border border-border bg-card",
        selected && "ring-2 ring-primary",
      )}
    >
      <button className="block w-full text-left" onClick={onOpen}>
        <div className="flex aspect-square items-center justify-center overflow-hidden bg-muted/40">
          {file.mime.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={file.downloadUrl}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            <FileGlyph kind={file.kind} />
          )}
        </div>
        <div className="flex flex-col gap-0.5 p-3">
          <p className="truncate text-sm font-medium">{file.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {file.width && file.height
              ? `${file.width} × ${file.height} · `
              : ""}
            {relativeTime(file.createdAt, t)} · {formatBytes(file.size)}
          </p>
        </div>
      </button>
      <div
        className={cn(
          "absolute top-2 right-2 hidden items-center gap-1 group-hover:flex",
          menuOpen && "flex",
        )}
      >
        <Button
          variant="secondary"
          size="icon-sm"
          aria-label={t("dialogs.downloadLabel", { name: file.name })}
          onClick={onDownload}
        >
          <DownloadIcon />
        </Button>
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger
            render={
              <Button
                variant="secondary"
                size="icon-sm"
                aria-label={t("screen.optionsFor", { name: file.name })}
              />
            }
          >
            <MoreVerticalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onOpen}>
              {t("dialogs.preview")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onSelect(true)}>
              {t("screen.select")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onTrash}>
              {t("screen.moveToTrash")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="absolute top-2 left-2 opacity-0 transition-opacity group-hover:opacity-100">
        <Checkbox
          aria-label={t("screen.select", { name: file.name })}
          checked={selected}
          onCheckedChange={onSelect}
        />
      </div>
    </div>
  );
}

function RowMenu({
  file,
  onEdit,
  onReplace,
  onRename,
  onLink,
  onMove,
  onDownload,
  onTrash,
}: {
  file: MediaFile;
  onEdit: () => void;
  onReplace: () => void;
  onRename: () => void;
  onLink: () => void;
  onMove: () => void;
  onDownload: () => void;
  onTrash: () => void;
}) {
  const t = useTranslations("media");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("screen.actionsFor", { name: file.name })}
          />
        }
      >
        <MoreVerticalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>
          <PencilIcon className="size-4" /> {t("screen.edit")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onLink}>
          <LinkIcon className="size-4" /> {t("dialogs.getLink")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onReplace}>
          <RotateCcwIcon className="size-4" /> {t("dialogs.replace")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onMove}>
          <FolderPlusIcon className="size-4" /> {t("screen.moveToFolder")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onRename}>
          <PencilIcon className="size-4" /> {t("screen.rename")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled>
          <SparklesIcon className="size-4" /> {t("screen.editInCanva")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onDownload}>
          <DownloadIcon className="size-4" /> {t("dialogs.download")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onTrash}>
          <Trash2Icon className="size-4" /> {t("screen.moveToTrash")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
