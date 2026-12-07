"use client";

import { Button, IconButton } from "@systemcraft/design-system/components";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { MergeInput, MergeTextarea } from "@/components/ui/merge-fields";
import {
  FAQ_MAX_ITEMS,
  LOGOS_MAX,
  findMergeTokensInUrlOrigin,
  sanitizeSiteUrl,
} from "@systemcraft/shared";
import {
  splitLogoLine,
  stripUrlWhitespace,
  urlWithTokensAsText,
} from "@/lib/sites/merge-publish";
import {
  canAddFaqItem,
  canAddLogo,
  draftToFaq,
  faqToDraft,
  moveListItem,
  removeListItem,
  updateListItem,
  type FaqDraftItem,
  type LogoDraftItem,
} from "../page-builder-content";

/** Logo rows that keep `{{token | fallback}}` in a url whole (the stock parser splits on any space). */
function logosToRows(urls: string): LogoDraftItem[] {
  return urls
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .slice(0, LOGOS_MAX)
    .map(splitLogoLine);
}

function rowsToLogos(items: readonly LogoDraftItem[]): string {
  return items
    .slice(0, LOGOS_MAX)
    .map((item) => {
      const url = stripUrlWhitespace(item.url);
      const alt = item.alt.replace(/\s+/g, " ").trim().slice(0, 120);
      return url ? (alt ? `${url} ${alt}` : url) : "";
    })
    .filter(Boolean)
    .join("\n");
}

/** A logo address is judged by its fixed part; a merge field may not start it. */
function logoUrlProblem(url: string): "invalid" | "origin" | null {
  const trimmed = url.trim();
  if (trimmed === "") return null;
  if (findMergeTokensInUrlOrigin(trimmed).length > 0) return "origin";
  return sanitizeSiteUrl(urlWithTokensAsText(trimmed)) === null
    ? "invalid"
    : null;
}

/**
 * Rows the editor owns while it is open. They re-sync from the block only when
 * the block's stored text changes from outside (undo, another editor), so an
 * empty row survives while you type into it.
 */
function useRows<T>(
  stored: string,
  parse: (stored: string) => T[],
  serialize: (rows: T[]) => string,
  onStore: (stored: string) => void,
) {
  const [state, setState] = useState(() => ({
    rows: parse(stored),
    emitted: stored,
  }));
  let rows = state.rows;
  if (stored !== state.emitted) {
    rows = parse(stored);
    setState({ rows, emitted: stored });
  }
  const update = (next: T[]) => {
    const text = serialize(next);
    setState({ rows: next, emitted: text });
    onStore(text);
  };
  return { rows, update };
}

function RowControls({
  index,
  count,
  onMove,
  onRemove,
  name,
}: {
  index: number;
  count: number;
  onMove: (delta: number) => void;
  onRemove: () => void;
  name: string;
}) {
  const t = useTranslations("sites");
  return (
    <div className="flex items-center gap-0.5">
      <IconButton
        size="icon-xs"
        label={t("builder.inspector.moveItemUp", { name })}
        disabled={index === 0}
        onClick={() => onMove(-1)}
      >
        <ArrowUpIcon />
      </IconButton>
      <IconButton
        size="icon-xs"
        label={t("builder.inspector.moveItemDown", { name })}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      >
        <ArrowDownIcon />
      </IconButton>
      <IconButton
        size="icon-xs"
        label={t("builder.inspector.removeItem", { name })}
        onClick={onRemove}
      >
        <Trash2Icon />
      </IconButton>
    </div>
  );
}

export function FaqEditor({
  content,
  onChange,
}: {
  content: string;
  onChange: (content: string) => void;
}) {
  const t = useTranslations("sites");
  const id = useId();
  const { rows, update } = useRows<FaqDraftItem>(
    content,
    faqToDraft,
    draftToFaq,
    onChange,
  );
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col divide-y rounded-lg border">
        {rows.map((row, index) => {
          const name = t("builder.inspector.faqItemName", {
            number: index + 1,
          });
          return (
            <li key={index} className="flex flex-col gap-2 p-2.5">
              <div className="flex items-center gap-1">
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {name}
                </span>
                <div className="ms-auto">
                  <RowControls
                    index={index}
                    count={rows.length}
                    name={name}
                    onMove={(delta) => update(moveListItem(rows, index, delta))}
                    onRemove={() => update(removeListItem(rows, index))}
                  />
                </div>
              </div>
              <MergeInput
                id={`${id}-q-${index}`}
                aria-label={t("builder.inspector.faqQuestion", {
                  number: index + 1,
                })}
                placeholder={t("builder.inspector.faqQuestionPlaceholder")}
                className="h-8 text-xs"
                value={row.question}
                onValueChange={(question) =>
                  update(updateListItem(rows, index, { question }))
                }
              />
              <MergeTextarea
                id={`${id}-a-${index}`}
                aria-label={t("builder.inspector.faqAnswer", {
                  number: index + 1,
                })}
                placeholder={t("builder.inspector.faqAnswerPlaceholder")}
                rows={2}
                className="text-xs"
                value={row.answer}
                onValueChange={(answer) =>
                  update(updateListItem(rows, index, { answer }))
                }
              />
            </li>
          );
        })}
      </ol>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!canAddFaqItem(rows)}
          onClick={() =>
            update([
              ...rows,
              { question: t("builder.inspector.faqNewQuestion"), answer: "" },
            ])
          }
        >
          <PlusIcon /> {t("builder.inspector.faqAdd")}
        </Button>
        <span className="text-xs text-muted-foreground tabular-nums">
          {rows.length}/{FAQ_MAX_ITEMS}
        </span>
      </div>
    </div>
  );
}

export function LogosEditor({
  urls,
  onChange,
}: {
  urls: string;
  onChange: (urls: string) => void;
}) {
  const t = useTranslations("sites");
  const id = useId();
  const { rows, update } = useRows<LogoDraftItem>(
    urls,
    logosToRows,
    rowsToLogos,
    onChange,
  );
  return (
    <div className="flex flex-col gap-3">
      {rows.length > 0 ? (
        <ol className="flex flex-col divide-y rounded-lg border">
          {rows.map((row, index) => {
            const name = t("builder.inspector.logoItemName", {
              number: index + 1,
            });
            const problem = logoUrlProblem(row.url);
            const invalid = problem !== null;
            return (
              <li key={index} className="flex flex-col gap-2 p-2.5">
                <div className="flex items-center gap-1">
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    {name}
                  </span>
                  <div className="ms-auto">
                    <RowControls
                      index={index}
                      count={rows.length}
                      name={name}
                      onMove={(delta) =>
                        update(moveListItem(rows, index, delta))
                      }
                      onRemove={() => update(removeListItem(rows, index))}
                    />
                  </div>
                </div>
                <MergeInput
                  aria-label={t("builder.inspector.logoUrl", {
                    number: index + 1,
                  })}
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? `${id}-err-${index}` : undefined}
                  placeholder="https://"
                  spellCheck={false}
                  className="h-8 text-xs"
                  value={row.url}
                  onValueChange={(url) =>
                    update(
                      updateListItem(rows, index, {
                        url: stripUrlWhitespace(url),
                      }),
                    )
                  }
                />
                {invalid ? (
                  <p
                    id={`${id}-err-${index}`}
                    role="alert"
                    className="text-[11px] text-destructive"
                  >
                    {problem === "origin"
                      ? t("builder.merge.urlOrigin")
                      : t("builder.inspector.urlInvalid")}
                  </p>
                ) : null}
                <MergeInput
                  aria-label={t("builder.inspector.logoAlt", {
                    number: index + 1,
                  })}
                  placeholder={t("builder.inspector.logoAltPlaceholder")}
                  maxLength={120}
                  className="h-8 text-xs"
                  value={row.alt}
                  onValueChange={(alt) =>
                    update(updateListItem(rows, index, { alt }))
                  }
                />
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-xs text-muted-foreground">
          {t("builder.inspector.logosEmpty")}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!canAddLogo(rows)}
          onClick={() => update([...rows, { url: "", alt: "" }])}
        >
          <PlusIcon /> {t("builder.inspector.logoAdd")}
        </Button>
        <span className="text-xs text-muted-foreground tabular-nums">
          {rows.length}/{LOGOS_MAX}
        </span>
      </div>
    </div>
  );
}
