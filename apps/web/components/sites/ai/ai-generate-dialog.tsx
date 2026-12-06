"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { SITE_AI_LIMITS } from "@systemcraft/shared";
import type { BuilderApi } from "../page-builder";
import { AiGenerateFlow } from "./ai-generate-flow";
import { pageVisibleText } from "./page-text";

/**
 * "Generate with AI" for the builder: prompt, preview, then Accept inserts the
 * section at `index` (the end when it is past the last section).
 */
export function AiGenerateDialog({
  api,
  index,
  open,
  onOpenChange,
  onInserted,
}: {
  api: BuilderApi;
  index: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInserted?: () => void;
}) {
  const t = useTranslations("sites");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("ai.generate.title")}</DialogTitle>
          <DialogDescription>{t("ai.generate.description")}</DialogDescription>
        </DialogHeader>
        <AiGenerateFlow
          getContext={() => {
            const page = api.getPage();
            return {
              pageName: page?.name,
              pageText: pageVisibleText(page, SITE_AI_LIMITS.contextText),
            };
          }}
          acceptLabel={t("ai.generate.insert")}
          onAccept={(section) => {
            api.insertSections([section], index);
            onOpenChange(false);
            onInserted?.();
          }}
          onDiscard={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
