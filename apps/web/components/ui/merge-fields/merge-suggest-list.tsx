"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { MergeSuggest } from "./use-merge-suggest";

/**
 * The open field list under a text field. Positioned against the nearest
 * `relative` parent, so put it next to the field inside one.
 */
export function MergeSuggestList({
  suggest,
  className,
}: {
  suggest: MergeSuggest;
  className?: string;
}) {
  const t = useTranslations("marketing");
  if (!suggest.open) return null;
  return (
    <ul
      id={suggest.listId}
      role="listbox"
      aria-label={t("mergeFields.title")}
      className={cn(
        "absolute inset-x-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md",
        className,
      )}
    >
      {suggest.suggestions.map(({ item, label }, index) => (
        <li
          key={item.id}
          id={suggest.optionId(index)}
          role="option"
          aria-selected={index === suggest.activeIndex}
          // Keep focus (and the caret) in the field while picking with the mouse.
          onMouseDown={(event) => {
            event.preventDefault();
            suggest.select(index);
          }}
          onMouseMove={() => suggest.setActive(index)}
          className={cn(
            "flex cursor-pointer items-baseline justify-between gap-3 rounded-sm px-2 py-1.5 text-sm",
            index === suggest.activeIndex && "bg-muted",
          )}
        >
          <span className="min-w-0 truncate">{label}</span>
          <span
            dir="ltr"
            className="shrink-0 truncate text-xs text-muted-foreground"
          >
            {item.token}
          </span>
        </li>
      ))}
    </ul>
  );
}
