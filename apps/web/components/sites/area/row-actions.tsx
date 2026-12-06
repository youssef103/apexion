"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/components";
import {
  CopyIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  EyeIcon,
  LinkIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  isPublishableSiteKind,
  publishedSitePath,
  type SiteFolder,
  type SiteObjectSummary,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { sitesObjectRoute } from "@/lib/routes";
import {
  previewControls,
  siteLiveRedirectPath,
  sitePreviewPath,
  summaryPublishState,
} from "@/lib/sites/preview";
import { areaFor } from "./area-meta";

/** Resolve an item's published URL to copy it (needs the workspace id from the detail). */
function useLiveUrl(item: SiteObjectSummary) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const object = await queryClient.fetchQuery(
        orpc.sites.get.queryOptions({ input: { id: item.id } }),
      );
      const path = publishedSitePath(
        object.workspaceId,
        object.kind,
        object.slug,
      );
      return new URL(path, window.location.origin).href;
    },
  });
}

/** Per-row menu. Base UI makes the trigger and items keyboard operable. */
export function RowActions({
  item,
  folders,
  disabled = false,
  onDuplicate,
  onDelete,
  onMove,
  onNotice,
  onError,
  onSaveAsTemplate,
}: {
  item: SiteObjectSummary;
  folders: Pick<SiteFolder, "id" | "name">[];
  disabled?: boolean;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (folderId: string | null) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
  onSaveAsTemplate?: (item: SiteObjectSummary) => void;
}) {
  const t = useTranslations("sites");
  const liveUrl = useLiveUrl(item);
  const published = isPublishableSiteKind(item.kind) && !!item.publishedVersion;
  const controls = previewControls(item.kind, summaryPublishState(item));

  const copyLink = () =>
    liveUrl.mutate(undefined, {
      onSuccess: async (url) => {
        try {
          await navigator.clipboard.writeText(url);
          onNotice(t("common.linkCopied"));
        } catch {
          onError(t("list.copyFailed"));
        }
      },
      onError: (err) => onError(err.message || t("list.actionFailed")),
    });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            disabled={disabled}
            aria-label={t("common.moreActions", { name: item.name })}
          />
        }
      >
        <EllipsisIcon className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          render={
            <Link href={sitesObjectRoute(areaFor(item.kind).slug, item.id)} />
          }
        >
          <PencilIcon className="size-4" /> {t("common.edit")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onDuplicate}>
          <CopyIcon className="size-4" /> {t("common.clone")}
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            {t("list.moveToFolder")}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem
              disabled={item.folderId === null}
              onClick={() => onMove(null)}
            >
              {t("list.noFolder")}
            </DropdownMenuItem>
            {folders.map((folder) => (
              <DropdownMenuItem
                key={folder.id}
                disabled={item.folderId === folder.id}
                onClick={() => onMove(folder.id)}
              >
                {folder.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {isPublishableSiteKind(item.kind) ? (
          <DropdownMenuItem
            disabled={!published || liveUrl.isPending}
            onClick={copyLink}
          >
            <LinkIcon className="size-4" /> {t("common.copyLink")}
          </DropdownMenuItem>
        ) : null}
        {controls.preview ? (
          <DropdownMenuItem
            render={
              <a
                href={sitePreviewPath(item.id)}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            <EyeIcon className="size-4" /> {t("common.preview")}
            <span className="sr-only"> {t("editor.newTab")}</span>
          </DropdownMenuItem>
        ) : null}
        {controls.live ? (
          <DropdownMenuItem
            render={
              <a
                href={siteLiveRedirectPath(item.id)}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            <ExternalLinkIcon className="size-4" /> {t("list.viewLive")}
            <span className="sr-only"> {t("editor.newTab")}</span>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          disabled={!onSaveAsTemplate}
          onClick={() => onSaveAsTemplate?.(item)}
        >
          {t("list.uploadToTemplates")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onDelete} variant="destructive">
          <Trash2Icon className="size-4" /> {t("common.delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
