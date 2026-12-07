"use client";

import {
  Button,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@systemcraft/design-system/components";
import {
  formatMergeToken,
  type MergeCatalogGroup,
  type MergeCatalogItem,
} from "@systemcraft/shared";
import { BracesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useMemo, useRef, useState, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { useMergeCatalog } from "./use-merge-catalog";

type Props = {
  /** Receives the text to insert, e.g. `{{contact.first_name | there}}`. */
  onPick: (token: string) => void;
  /** Where focus returns after the popover closes: the field being edited. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  disabled?: boolean;
  className?: string;
};

function matches(item: MergeCatalogItem, label: string, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [label, item.token, item.sample ?? ""].some((text) =>
    text.toLowerCase().includes(needle),
  );
}

/**
 * A searchable list of merge fields in a popover. Keyboard: the search box has
 * focus on open, Arrow keys move through the list, Enter inserts, Escape
 * closes. The list is a single tab stop, so it never traps focus.
 */
export function MergeFieldPicker({
  onPick,
  returnFocusRef,
  disabled,
  className,
}: Props) {
  const t = useTranslations("marketing");
  const catalog = useMergeCatalog();
  const listId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [fallback, setFallback] = useState("");
  const [active, setActive] = useState(0);

  const itemLabel = (item: MergeCatalogItem) =>
    item.labelKey ? t(`mergeFields.contact.${item.labelKey}`) : item.label;

  const groups = useMemo(
    () =>
      catalog.groups
        .map((group): MergeCatalogGroup => ({
          ...group,
          items: group.items.filter((item) =>
            matches(
              item,
              item.labelKey
                ? t(`mergeFields.contact.${item.labelKey}`)
                : item.label,
              query,
            ),
          ),
        }))
        .filter((group) => group.items.length > 0),
    [catalog.groups, query, t],
  );
  const flat = groups.flatMap((group) => group.items);
  const activeIndex = Math.min(active, Math.max(flat.length - 1, 0));
  const optionId = (index: number) => `${listId}-option-${index}`;

  function reset() {
    setQuery("");
    setFallback("");
    setActive(0);
  }

  function pick(item: MergeCatalogItem) {
    onPick(formatMergeToken(item.id, fallback));
    setOpen(false);
    reset();
  }

  function move(next: number) {
    if (flat.length === 0) return;
    const index = (next + flat.length) % flat.length;
    setActive(index);
    document
      .getElementById(optionId(index))
      ?.scrollIntoView({ block: "nearest" });
  }

  function onSearchKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(activeIndex + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(activeIndex - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      move(0);
    } else if (event.key === "End") {
      event.preventDefault();
      move(flat.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = flat[activeIndex];
      if (item) pick(item);
    }
  }

  const note =
    catalog.status === "loading"
      ? t("mergeFields.loading")
      : catalog.status === "error"
        ? t("mergeFields.unavailable")
        : catalog.status === "partial"
          ? t("mergeFields.partial")
          : "";

  let offset = 0;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-label={t("mergeFields.insert")}
            title={t("mergeFields.insert")}
            className={cn(
              "h-6 w-6 gap-0 px-0 sm:h-7 sm:w-auto sm:gap-1 sm:px-2",
              className,
            )}
          />
        }
      >
        <BracesIcon className="size-3.5" aria-hidden />
        <span className="hidden sm:inline">{t("mergeFields.insert")}</span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 max-w-[calc(100vw-1rem)] gap-0 p-0"
        initialFocus={searchRef}
        finalFocus={returnFocusRef ?? true}
      >
        <div className="border-b p-2">
          <Input
            ref={searchRef}
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={
              flat.length > 0 ? optionId(activeIndex) : undefined
            }
            aria-label={t("mergeFields.search")}
            placeholder={t("mergeFields.search")}
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onSearchKeyDown}
          />
        </div>
        <div
          id={listId}
          role="listbox"
          aria-label={t("mergeFields.title")}
          className="max-h-64 overflow-y-auto p-1"
        >
          {flat.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              {t("mergeFields.noMatch")}
            </p>
          ) : (
            groups.map((group) => {
              const headingId = `${listId}-group-${group.id}`;
              return (
                <div key={group.id} role="group" aria-labelledby={headingId}>
                  <p
                    id={headingId}
                    className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground"
                  >
                    {t(`mergeFields.groups.${group.id}`)}
                  </p>
                  {group.items.map((item) => {
                    const index = offset++;
                    const selected = index === activeIndex;
                    return (
                      <div
                        key={item.id}
                        id={optionId(index)}
                        role="option"
                        aria-selected={selected}
                        onMouseMove={() => setActive(index)}
                        onClick={() => pick(item)}
                        className={cn(
                          "flex cursor-pointer items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-sm",
                          selected && "bg-muted",
                        )}
                      >
                        <span className="min-w-0 truncate">
                          {itemLabel(item)}
                        </span>
                        {item.sample ? (
                          <span
                            dir="auto"
                            className="max-w-[45%] shrink-0 truncate text-xs text-muted-foreground"
                          >
                            {item.sample}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
        <div className="flex flex-col gap-1.5 border-t p-2">
          <label
            htmlFor={`${listId}-fallback`}
            className="text-xs text-muted-foreground"
          >
            {t("mergeFields.fallbackLabel")}
          </label>
          <Input
            id={`${listId}-fallback`}
            value={fallback}
            maxLength={80}
            placeholder={t("mergeFields.fallbackPlaceholder")}
            autoComplete="off"
            onChange={(event) => setFallback(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                const item = flat[activeIndex];
                if (item) pick(item);
              }
            }}
          />
          <p role="status" className="min-h-4 text-xs text-muted-foreground">
            {note}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
