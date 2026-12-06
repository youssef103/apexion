"use client";

import { ChevronRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Fragment, useMemo } from "react";
import { cn } from "@/lib/utils";
import { blockLayerName } from "../page-builder-content";
import { breadcrumbPath, type Crumb } from "../page-builder-state";
import { useBlockLabel } from "./block-meta";
import { useBuilderActions, useBuilderView } from "./contexts";

/** Page > Section > Column > Block for the current selection. */
export function Breadcrumbs() {
  const t = useTranslations("sites");
  const blockLabel = useBlockLabel();
  const actions = useBuilderActions();
  const { active, selection } = useBuilderView();
  const path = useMemo(
    () =>
      active
        ? breadcrumbPath(active, selection, {
            column: (number) => t("builder.columnNumber", { number }),
            block: (block) => blockLayerName(block, blockLabel(block.type)),
          })
        : [],
    [active, selection, t, blockLabel],
  );
  if (path.length === 0) return null;

  const go = (crumb: Crumb) => {
    if (crumb.kind === "page") actions.clearSelection();
    else if (crumb.kind === "section") actions.selectSection(crumb.id);
    else if (crumb.kind === "column") actions.selectColumn(crumb.sectionId!, crumb.id);
    else actions.selectBlock(crumb.id);
  };

  return (
    <nav aria-label={t("builder.canvas.breadcrumbs")} className="min-w-0">
      <ol className="flex min-w-0 items-center gap-0.5 text-xs">
        {path.map((crumb, index) => {
          const last = index === path.length - 1;
          return (
            <Fragment key={`${crumb.kind}:${crumb.id}`}>
              {index > 0 ? (
                <ChevronRightIcon className="size-3 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
              ) : null}
              <li className="min-w-0">
                <button
                  type="button"
                  aria-current={last ? "location" : undefined}
                  onClick={() => go(crumb)}
                  className={cn(
                    "max-w-32 truncate rounded px-1.5 py-1 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                    last ? "font-medium text-foreground" : "text-muted-foreground",
                  )}
                >
                  {crumb.label}
                </button>
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
