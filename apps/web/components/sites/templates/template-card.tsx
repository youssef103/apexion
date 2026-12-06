"use client";

import { IconButton } from "@systemcraft/design-system/components";
import { Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { PageWireframe, SectionWireframe } from "./template-preview";
import type { TemplateEntry } from "./use-templates";

/**
 * One template: a wireframe, its name and a one line description. The whole
 * card is the button; the delete control (saved templates only) sits beside it
 * so the two are never nested.
 */
export function TemplateCard({
  entry,
  onUse,
  onDelete,
  pressed,
  actionLabel,
}: {
  entry: TemplateEntry;
  onUse: () => void;
  onDelete?: () => void;
  /** Marks the card as the chosen one (create flow). */
  pressed?: boolean;
  /** Accessible name for the action, e.g. "Insert Hero". */
  actionLabel: string;
}) {
  const t = useTranslations("sites");
  return (
    <div className="group/template relative" data-template-key={entry.key}>
      <button
        type="button"
        onClick={onUse}
        aria-label={actionLabel}
        aria-pressed={pressed}
        data-template-use
        className={cn(
          "flex w-full flex-col gap-2 rounded-lg border bg-background p-2 text-start transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
          pressed && "border-primary bg-muted",
        )}
      >
        {entry.kind === "section" ? (
          <SectionWireframe section={entry.payload} />
        ) : (
          <PageWireframe payload={entry.payload} />
        )}
        <span className="flex min-w-0 flex-col gap-0.5 px-0.5">
          <span className="truncate text-xs font-medium">{entry.name}</span>
          <span className="line-clamp-2 text-[11px] text-muted-foreground">
            {entry.description ||
              (entry.category && entry.source === "builtin"
                ? t(`templates.category.${entry.category}`)
                : t("templates.savedByYou"))}
          </span>
        </span>
      </button>
      {onDelete ? (
        <div className="absolute end-3 top-3 opacity-0 transition-opacity group-focus-within/template:opacity-100 group-hover/template:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100">
          <IconButton
            size="icon-sm"
            variant="secondary"
            label={t("templates.deleteNamed", { name: entry.name })}
            onClick={onDelete}
          >
            <Trash2Icon className="size-3.5" />
          </IconButton>
        </div>
      ) : null}
    </div>
  );
}
