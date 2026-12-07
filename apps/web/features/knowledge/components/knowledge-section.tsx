"use client";

import { useTranslations } from "next-intl";

import {
  type KnowledgeBaseRecord,
  type Source,
  SOURCE_FILE_EXTENSIONS,
  type KnowledgeFileType,
  type SourceKind,
} from "@systemcraft/shared";
import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpenIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FolderInputIcon,
  GlobeIcon,
  LinkIcon,
  Loader2Icon,
  MessageCircleQuestionIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import {
  Button,
  Checkbox,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  FieldError,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { Dropzone } from "@/components/dashboard/dropzone";
import { ChunkPreviewDialog } from "@/components/dashboard/chunk-preview-dialog";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { FORMAT_LABELS } from "./knowledge-settings";
import { useSourceUploads } from "./use-source-upload";
import { TextSourceDialog } from "./text-source-dialog";
import { FaqSourceDialog } from "./faq-source-dialog";
import { RichTextSourceDialog } from "./rich-text-source-dialog";
import { TableSourceDialog } from "./table-source-dialog";
import { CrawlSourceDialog } from "./crawl-source-dialog";
import { DriveImportDialog } from "./drive-import-dialog";
import { LinkSourceDialog } from "./link-source-dialog";
import { SheetsImportDialog } from "./sheets-import-dialog";
import {
  groupForKind,
  SOURCE_GROUP_LABELS,
  SOURCE_GROUPS,
  type SourceGroup,
  failureMessage,
  invalidateKnowledge,
} from "./parity-helpers";
import { RowShell, SourceRow, UploadMeta, pluralCount } from "./source-row";
import { client, orpc } from "@/lib/orpc/client";

function formatHint(types: readonly string[], megabytes: number): string {
  const size = `, up to ${megabytes} MB each`;
  const labels = types.map((type) => FORMAT_LABELS[type as KnowledgeFileType]);
  if (labels.length === 0) {
    return "All file formats are turned off in the intake settings.";
  }
  const list =
    labels.length === 1
      ? `Only ${labels[0]} files`
      : labels.length === SOURCE_FILE_EXTENSIONS.length
        ? `${labels.slice(0, -1).join(", ")} or ${labels.at(-1)}`
        : `Only ${labels.slice(0, -1).join(", ")} and ${labels.at(-1)} files`;
  return `${list}${size}. A file with the same name replaces the old one.`;
}

const BULK_LIMIT = 100;

type DialogName =
  "faq" | "rich_text" | "table" | "crawl" | "drive" | "link" | "sheets" | null;

/** The "Knowledge sources" tab of one named knowledge base. */
export function KnowledgeSection({ base }: { base: KnowledgeBaseRecord }) {
  const tA11y = useTranslations("a11y");
  const queryClient = useQueryClient();
  const detail = useQuery({
    ...orpc.knowledgeParity.getBase.queryOptions({ input: { id: base.id } }),
    initialData: { base, sources: [] as Source[] },
  });
  const settings = useQuery(orpc.knowledge.get.queryOptions());
  const sources = detail.data?.sources ?? [];
  const uploads = useSourceUploads(sources, base.id);
  const [rejections, setRejections] = useState<string[]>([]);
  const [group, setGroup] = useState<SourceGroup>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [textDialog, setTextDialog] = useState<{
    sourceId: string | null;
    kind: SourceKind;
  } | null>(null);
  const [preview, setPreview] = useState<{
    source: { id: string; name: string } | null;
  }>({ source: null });
  const [bulkError, setBulkError] = useState<string | null>(null);

  const enabledExtensions = SOURCE_FILE_EXTENSIONS.filter(
    (extension) =>
      (
        settings.data?.settings.enabledTypes as readonly string[] | undefined
      )?.includes(extension) ?? true,
  );
  const megabytes = Math.round(
    (settings.data?.settings.maxFileBytes ?? 10 * 1024 * 1024) / (1024 * 1024),
  );

  const groupCounts = SOURCE_GROUPS.reduce<Record<SourceGroup, number>>(
    (counts, key) => {
      counts[key] =
        key === "all"
          ? sources.length
          : sources.filter((source) => groupForKind(source.kind) === key)
              .length;
      return counts;
    },
    { all: 0, crawl: 0, faq: 0, table: 0, rich_text: 0, files: 0 },
  );

  const visible = sources.filter(
    (source) => group === "all" || groupForKind(source.kind) === group,
  );

  const sourceIds = new Set(sources.map((source) => source.id));
  const uploadFor = new Map(
    uploads.items.flatMap((item) =>
      item.sourceId ? [[item.sourceId, item] as const] : [],
    ),
  );
  const pendingUploads = uploads.items.filter(
    (item) => item.sourceId === null || !sourceIds.has(item.sourceId),
  );

  const bulk = useMutation({
    mutationFn: async (action: "refresh" | "delete") => {
      const [error] = await safe(
        client.knowledgeParity.bulkSources({
          knowledgeBaseId: base.id,
          ids: selected,
          action,
        }),
      );
      if (error) throw error;
      return action;
    },
    onMutate: () => setBulkError(null),
    onSuccess: (action) => {
      if (action === "delete") setSelected([]);
      invalidateKnowledge(queryClient, base.id);
    },
    onError: (error: unknown) => {
      setBulkError(failureMessage(error, "Couldn't update these sources."));
    },
  });

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  const allVisibleSelected =
    visible.length > 0 &&
    visible.every((source) => selected.includes(source.id));

  return (
    <div className="flex flex-col gap-5">
      <SettingsSection
        id="sources"
        title="Sources"
        description="The agent answers only from these. Open a ready source to see the chunks it learned."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialog("faq")}
            >
              <MessageCircleQuestionIcon data-icon="inline-start" aria-hidden />
              Add FAQ
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialog("rich_text")}
            >
              <FileTextIcon data-icon="inline-start" aria-hidden />
              Add rich text
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialog("table")}
            >
              <FileSpreadsheetIcon data-icon="inline-start" aria-hidden />
              Add table
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialog("crawl")}
            >
              <GlobeIcon data-icon="inline-start" aria-hidden />
              Add web crawler
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialog("link")}
            >
              <LinkIcon data-icon="inline-start" aria-hidden />
              Add link
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialog("drive")}
            >
              <FolderInputIcon data-icon="inline-start" aria-hidden />
              Import from Drive
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialog("sheets")}
            >
              <FileSpreadsheetIcon data-icon="inline-start" aria-hidden />
              Import from Sheets
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-2 p-4 md:p-5">
          <Dropzone
            multiple
            accept={enabledExtensions}
            maxBytes={settings.data?.settings.maxFileBytes ?? 10 * 1024 * 1024}
            title="Drag and drop your files"
            hint={formatHint(enabledExtensions, megabytes)}
            onFiles={(files) => {
              setRejections([]);
              uploads.upload(files);
            }}
            onReject={(rejected) =>
              setRejections(
                rejected.map((item) => `${item.fileName}: ${item.reason}`),
              )
            }
          />
          {rejections.map((message) => (
            <FieldError key={message} className="break-words">
              {message}
            </FieldError>
          ))}
        </div>

        <Tabs
          value={group}
          onValueChange={(value) => setGroup(value as SourceGroup)}
          className="gap-3 px-2 pb-2"
        >
          <div className="overflow-x-auto px-2 pt-2">
            <TabsList
              variant="line"
              className="h-auto flex-wrap gap-1 rounded-none border-b border-foreground/10 p-0"
            >
              {SOURCE_GROUPS.map((key) => (
                <TabsTrigger
                  key={key}
                  value={key}
                  className="gap-1.5 rounded-none px-2 pb-2"
                >
                  {SOURCE_GROUP_LABELS[key]}
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {groupCounts[key]}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {SOURCE_GROUPS.map((key) => (
            <TabsContent key={key} value={key} className="mt-0">
              {selected.length > 0 && key === group ? (
                <div className="flex flex-wrap items-center gap-2 border-b border-foreground/10 bg-muted/50 px-4 py-2 md:px-5">
                  <Checkbox
                    checked={allVisibleSelected}
                    onCheckedChange={(checked) => {
                      if (checked !== true) {
                        setSelected([]);
                        setBulkError(null);
                        return;
                      }
                      const ids = visible.map((source) => source.id);
                      if (ids.length > BULK_LIMIT) {
                        setBulkError(
                          `Select up to ${BULK_LIMIT} sources at a time. Narrow the list first.`,
                        );
                        return;
                      }
                      setBulkError(null);
                      setSelected(ids);
                    }}
                    aria-label={tA11y("selectAllVisibleSources")}
                  />
                  <span className="text-sm font-medium tabular-nums">
                    {pluralCount(selected.length, "source", "sources")} selected
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={bulk.isPending}
                    onClick={() => bulk.mutate("refresh")}
                  >
                    <RefreshCwIcon data-icon="inline-start" aria-hidden />
                    Refresh
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={bulk.isPending}
                    onClick={() => bulk.mutate("delete")}
                  >
                    <Trash2Icon data-icon="inline-start" aria-hidden />
                    Delete
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelected([])}
                  >
                    Clear
                  </Button>
                  {bulk.isPending ? (
                    <Loader2Icon
                      className="size-4 animate-spin text-muted-foreground"
                      aria-hidden
                    />
                  ) : null}
                </div>
              ) : null}
              {bulkError && key === group ? (
                <FieldError className="px-4 md:px-5">{bulkError}</FieldError>
              ) : null}

              {visible.length === 0 && pendingUploads.length === 0 ? (
                <Empty className="py-8">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <BookOpenIcon aria-hidden />
                    </EmptyMedia>
                    <EmptyTitle>No sources here yet</EmptyTitle>
                    <EmptyDescription>
                      Add a file, an FAQ, a page or a link above. The agent
                      stays off until at least one source is ready.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <ul className="divide-y">
                  {pendingUploads.map((upload) => (
                    <RowShell
                      key={upload.key}
                      entering
                      kind="file"
                      name={upload.name}
                      meta={<UploadMeta upload={upload} />}
                      badge={null}
                    />
                  ))}
                  {visible.map((source) => (
                    <SourceRow
                      key={source.id}
                      source={source}
                      upload={uploadFor.get(source.id)}
                      selected={selected.includes(source.id)}
                      onSelect={() => toggle(source.id)}
                      onPreview={() =>
                        setPreview({
                          source: { id: source.id, name: source.name },
                        })
                      }
                      onEdit={() =>
                        setTextDialog({
                          sourceId: source.id,
                          kind: source.kind,
                        })
                      }
                      onDismissUpload={uploads.dismiss}
                      entering={false}
                    />
                  ))}
                </ul>
              )}
            </TabsContent>
          ))}
        </Tabs>
      </SettingsSection>

      <LinkSourceDialog
        open={dialog === "link"}
        knowledgeBaseId={base.id}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      />
      <SheetsImportDialog
        open={dialog === "sheets"}
        knowledgeBaseId={base.id}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      />
      <FaqSourceDialog
        open={dialog === "faq"}
        knowledgeBaseId={base.id}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      />
      <RichTextSourceDialog
        open={dialog === "rich_text"}
        knowledgeBaseId={base.id}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      />
      <TableSourceDialog
        open={dialog === "table"}
        knowledgeBaseId={base.id}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      />
      <CrawlSourceDialog
        open={dialog === "crawl"}
        knowledgeBaseId={base.id}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      />
      <DriveImportDialog
        open={dialog === "drive"}
        knowledgeBaseId={base.id}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      />
      <TextSourceDialog
        open={textDialog?.kind === "text"}
        sourceId={textDialog?.sourceId ?? null}
        onOpenChange={(open) => {
          if (!open) setTextDialog(null);
        }}
      />
      <FaqSourceDialog
        open={textDialog?.kind === "faq"}
        source={
          textDialog?.kind === "faq"
            ? sources.find((source) => source.id === textDialog.sourceId)
            : null
        }
        knowledgeBaseId={base.id}
        onOpenChange={(open) => {
          if (!open) setTextDialog(null);
        }}
      />
      <RichTextSourceDialog
        open={textDialog?.kind === "rich_text"}
        source={sources.find((source) => source.id === textDialog?.sourceId)}
        knowledgeBaseId={base.id}
        onOpenChange={(open) => {
          if (!open) setTextDialog(null);
        }}
      />
      <ChunkPreviewDialog
        open={preview.source !== null}
        source={preview.source}
        onOpenChange={(open) => {
          if (!open) setPreview({ source: null });
        }}
      />
    </div>
  );
}
