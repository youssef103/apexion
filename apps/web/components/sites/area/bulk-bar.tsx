"use client";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/components";
import { FolderInputIcon, Trash2Icon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { SiteFolder } from "@systemcraft/shared";

/** Actions for the rows ticked in the list. Appears only while rows are selected. */
export function BulkBar({
  count,
  folders,
  busy,
  onMove,
  onDelete,
  onClear,
}: {
  count: number;
  folders: Pick<SiteFolder, "id" | "name">[];
  busy: boolean;
  onMove: (folderId: string | null) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  const t = useTranslations("sites");
  return (
    <div
      className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-3 py-2"
      role="region"
      aria-label={t("list.bulkActions")}
    >
      <p className="me-auto text-sm font-medium" aria-live="polite">
        {t("list.selectedCount", { count })}
      </p>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="sm" disabled={busy} />}
        >
          <FolderInputIcon className="size-4" aria-hidden="true" />{" "}
          {t("list.moveToFolder")}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => onMove(null)}>
            {t("list.noFolder")}
          </DropdownMenuItem>
          {folders.map((folder) => (
            <DropdownMenuItem key={folder.id} onClick={() => onMove(folder.id)}>
              {folder.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="destructive"
        size="sm"
        disabled={busy}
        onClick={onDelete}
      >
        <Trash2Icon className="size-4" aria-hidden="true" />{" "}
        {t("common.delete")}
      </Button>
      <Button variant="ghost" size="sm" disabled={busy} onClick={onClear}>
        <XIcon className="size-4" aria-hidden="true" />{" "}
        {t("list.clearSelection")}
      </Button>
    </div>
  );
}
