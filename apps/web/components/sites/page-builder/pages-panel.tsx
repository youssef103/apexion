"use client";

import { Button } from "@systemcraft/design-system/components";
import { PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { countBlocks } from "../page-builder-blocks";
import { useBuilderActions, useBuilderView } from "./contexts";

export function PagesPanel() {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const { pages, active } = useBuilderView();
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
      <ul className="flex flex-col gap-0.5">
        {pages.map((page, index) => (
          <li key={page.id}>
            <button
              type="button"
              aria-current={active?.id === page.id ? "page" : undefined}
              onClick={() => actions.setActivePage(page.id)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                active?.id === page.id && "bg-muted font-medium",
              )}
            >
              <span className="w-4 shrink-0 text-xs text-muted-foreground tabular-nums">{index + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{page.name}</span>
                <span className="block truncate text-[11px] font-normal text-muted-foreground">
                  /{page.slug} · {t("builder.elements", { count: countBlocks(page) })}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="outline" className="self-start" onClick={actions.addPage}>
        <PlusIcon /> {t("builder.addPage")}
      </Button>
    </div>
  );
}
