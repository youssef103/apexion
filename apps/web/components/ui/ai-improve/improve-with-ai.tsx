"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/components";
import {
  TEXT_AI_FEATURE,
  TEXT_AI_MAX_INPUT,
  isLocationFeatureEnabled,
  type TextAiMode,
  type TextAiPurpose,
} from "@systemcraft/shared";
import { SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { RichTextContent } from "@/components/ui/rich-text/rich-text-content";
import { client, orpc } from "@/lib/orpc/client";
import { richTextToPlain } from "@/lib/rich-text/rich-text";
import { cn } from "@/lib/utils";

const EDIT_MODES: TextAiMode[] = [
  "improve",
  "fix",
  "shorten",
  "expand",
  "friendlier",
  "formal",
];

export type ImproveWithAiProps = {
  /** The current text (HTML for `format: "html"`). */
  value: string;
  format: "plain" | "html";
  purpose: TextAiPurpose;
  /** Receives the accepted text, in the same format as `value`. */
  onApply: (text: string) => void;
  disabled?: boolean;
  className?: string;
  /** "icon" shows only the sparkles (toolbars and composers). */
  variant?: "icon" | "label";
};

/**
 * One "Improve with AI" control for any text box. The suggestion is shown in a
 * preview first and only replaces the text when the person accepts it.
 */
export function ImproveWithAi({
  value,
  format,
  purpose,
  onApply,
  disabled = false,
  className,
  variant = "label",
}: ImproveWithAiProps) {
  const t = useTranslations("common.aiImprove");
  const [mode, setMode] = useState<TextAiMode>("improve");
  const [open, setOpen] = useState(false);
  const plain = format === "html" ? richTextToPlain(value) : value;
  const empty = plain.trim().length === 0;
  const tooLong = value.length > TEXT_AI_MAX_INPUT;

  // Off until the workspace's feature settings say AI help is on for this area.
  const { data: features } = useQuery(orpc.features.get.queryOptions());
  const run = useMutation({
    mutationFn: (next: TextAiMode) =>
      client.textAi.improve({ text: value, format, mode: next, purpose }),
  });

  const start = (next: TextAiMode) => {
    setMode(next);
    setOpen(true);
    run.reset();
    run.mutate(next);
  };
  const close = () => {
    setOpen(false);
    run.reset();
  };
  const result = run.data?.text ?? "";
  if (!features || !isLocationFeatureEnabled(features, TEXT_AI_FEATURE[purpose])) {
    return null;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={disabled}
          render={
            <Button
              type="button"
              variant="ghost"
              size={variant === "icon" ? "icon" : "sm"}
              className={cn(variant === "icon" && "size-7", className)}
              aria-label={t("button")}
              title={t("button")}
            />
          }
        >
          <SparklesIcon className="size-3.5" aria-hidden />
          {variant === "label" ? t("button") : null}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {EDIT_MODES.map((item) => (
            <DropdownMenuItem
              key={item}
              disabled={empty || tooLong}
              onSelect={() => start(item)}
            >
              {t(`modes.${item}`)}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={empty || tooLong}
            onSelect={() => start("from_idea")}
          >
            {t("modes.from_idea")}
          </DropdownMenuItem>
          {empty ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              {t("writeFirst")}
            </p>
          ) : tooLong ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              {t("tooLong")}
            </p>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={(next) => (next ? null : close())}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t(`modes.${mode}`)}</DialogDescription>
          </DialogHeader>
          <div
            className="max-h-72 overflow-y-auto rounded-md border p-3 text-sm"
            aria-live="polite"
          >
            {run.isPending ? (
              <p className="text-muted-foreground">{t("working")}</p>
            ) : run.isError ? (
              <p role="alert" className="text-destructive">
                {run.error instanceof Error && run.error.message
                  ? run.error.message
                  : t("failed")}
              </p>
            ) : format === "html" ? (
              <RichTextContent html={result} />
            ) : (
              <p className="break-words whitespace-pre-wrap" dir="auto">
                {result}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              {t("discard")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={run.isPending}
              onClick={() => start(mode)}
            >
              {t("tryAgain")}
            </Button>
            <Button
              type="button"
              disabled={run.isPending || !result}
              onClick={() => {
                onApply(result);
                close();
              }}
            >
              {t("use")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
