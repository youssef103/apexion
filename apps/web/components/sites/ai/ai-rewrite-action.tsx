"use client";

import {
  Button,
  Field,
  FieldLabel,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Textarea,
} from "@systemcraft/design-system/components";
import { SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import type { AiRewriteInput, AiRewriteResult } from "@systemcraft/shared";
import { client } from "@/lib/orpc/client";
import type { BuilderApi } from "../page-builder";
import type { BuilderBlock } from "../page-builder-blocks";
import type { SiteAiTone } from "./ai-logic";
import { AiActionStatus, AiToneSelect, AiUsageMeter } from "./ai-ui";
import {
  INSTRUCTION_USER_MAX,
  buildRewriteInstruction,
  isRewritableType,
  rewriteDisplayText,
  rewriteLocaleFor,
  rewritePatch,
  rewriteRequestFor,
} from "./rewrite-logic";
import { useAiAction } from "./use-ai-action";

type RewriteInput = Omit<AiRewriteInput, "requestId">;

const triggerClass =
  "grid size-7 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-popup-open:bg-muted data-popup-open:text-foreground";

/**
 * "Improve with AI" in the block toolbar. Shows the current and suggested text
 * side by side; Accept applies the result with ONE `updateBlock`, which is one
 * undo step in the editor.
 */
export function AiRewriteAction({
  api,
  block,
}: {
  api: BuilderApi;
  block: BuilderBlock;
}) {
  const t = useTranslations("sites");
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [tone, setTone] = useState<SiteAiTone | undefined>(undefined);
  const resultRef = useRef<HTMLDivElement>(null);
  const instructionRef = useRef<HTMLTextAreaElement>(null);
  const [sentContent, setSentContent] = useState("");

  const { state, start, retry, reset } = useAiAction<
    RewriteInput,
    AiRewriteResult
  >((input) => client.sites.aiRewrite(input));

  const label = t("ai.rewrite.action");
  const request = rewriteRequestFor(block);
  const result = state.status === "success" ? state.data.text : null;
  const patch = result === null ? null : rewritePatch(block, result);
  const stale = result !== null && sentContent !== block.content;
  const pending = state.status === "pending";

  useEffect(() => {
    if (result !== null) resultRef.current?.focus();
  }, [result]);

  const currentInput = (): RewriteInput | null =>
    request.ok
      ? {
          blockType: request.request.blockType,
          text: request.request.text,
          instruction: buildRewriteInstruction(instruction),
          locale: rewriteLocaleFor(request.request.text),
          ...(tone ? { tone } : {}),
        }
      : null;

  const run = () => {
    const input = currentInput();
    if (!input || pending) return;
    setSentContent(block.content);
    void start(input);
  };

  // A retry sends what the form shows now, not what failed: if the
  // instruction, tone or block text changed, it starts a fresh request.
  const retryWithCurrentInputs = () => {
    const input = currentInput();
    if (!input || pending) return;
    setSentContent(block.content);
    void retry(input);
  };

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) reset();
  };

  const accept = () => {
    if (!patch || stale) return;
    api.updateBlock(block.id, patch);
    onOpenChange(false);
  };

  const discard = () => {
    reset();
    window.setTimeout(() => instructionRef.current?.focus(), 0);
  };

  if (!isRewritableType(block.type)) return null;

  const blocked = request.ok ? null : request.reason;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger aria-label={label} title={label} className={triggerClass}>
        <SparklesIcon className="size-3.5" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-3 p-3">
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-medium">{label}</p>
          <p className="text-xs text-muted-foreground">
            {t("ai.rewrite.description")}
          </p>
        </div>
        {blocked && blocked !== "unsupported" ? (
          <p role="note" className="text-sm text-muted-foreground">
            {t(`ai.rewrite.blocked.${blocked}`)}
          </p>
        ) : result !== null ? (
          <div className="flex flex-col gap-3">
            <div
              ref={resultRef}
              tabIndex={-1}
              className="flex flex-col gap-2 outline-none"
            >
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("ai.rewrite.before")}
                </p>
                <p
                  dir="auto"
                  className="mt-0.5 max-h-28 overflow-auto rounded-md bg-muted/60 p-2 text-sm whitespace-pre-wrap"
                >
                  {rewriteDisplayText(block.type, block.content)}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("ai.rewrite.after")}
                </p>
                <p
                  dir="auto"
                  className="mt-0.5 max-h-28 overflow-auto rounded-md border border-primary/40 bg-primary/5 p-2 text-sm whitespace-pre-wrap"
                >
                  {patch
                    ? rewriteDisplayText(block.type, patch.content)
                    : t("ai.rewrite.noChange")}
                </p>
              </div>
            </div>
            <div
              role="status"
              aria-live="polite"
              className="text-xs text-muted-foreground"
            >
              {stale ? t("ai.rewrite.stale") : t("ai.rewrite.ready")}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={!patch || stale}
                onClick={accept}
              >
                {t("ai.actions.accept")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={run}
              >
                {t("ai.actions.regenerate")}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={discard}>
                {t("ai.actions.discard")}
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              run();
            }}
          >
            <Field>
              <FieldLabel htmlFor={`${ids}-instruction`}>
                {t("ai.rewrite.instructionLabel")}
              </FieldLabel>
              <Textarea
                id={`${ids}-instruction`}
                ref={instructionRef}
                rows={2}
                maxLength={INSTRUCTION_USER_MAX}
                value={instruction}
                placeholder={t("ai.rewrite.instructionPlaceholder")}
                onChange={(event) => setInstruction(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${ids}-tone`}>
                {t("ai.tone.label")}
              </FieldLabel>
              <AiToneSelect
                id={`${ids}-tone`}
                value={tone}
                onChange={setTone}
                disabled={pending}
              />
            </Field>
            <AiUsageMeter />
            <AiActionStatus
              state={state}
              pendingLabel={t("ai.rewrite.running")}
              onRetry={retryWithCurrentInputs}
            />
            <Button type="submit" size="sm" disabled={pending}>
              <SparklesIcon aria-hidden />
              {pending ? t("ai.rewrite.running") : t("ai.rewrite.run")}
            </Button>
          </form>
        )}
      </PopoverContent>
    </Popover>
  );
}
