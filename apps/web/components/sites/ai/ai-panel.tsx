"use client";

import { Button, Separator } from "@systemcraft/design-system/components";
import { SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { BuilderApi } from "../page-builder";
import { AiGenerateDialog } from "./ai-generate-dialog";
import { AiTranslatePanel } from "./ai-translate-panel";
import { AiUsageMeter } from "./ai-ui";

/** The "AI" tab of the builder's left rail: generate a section, translate the page, usage. */
export function AiPanel({ api }: { api: BuilderApi }) {
  const t = useTranslations("sites");
  const [generateOpen, setGenerateOpen] = useState(false);
  return (
    <div className="flex flex-col gap-4 p-3">
      <section
        aria-labelledby="ai-panel-generate"
        className="flex flex-col gap-2"
      >
        <div className="flex flex-col gap-0.5">
          <h3 id="ai-panel-generate" className="text-sm font-medium">
            {t("ai.generate.title")}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t("ai.panel.generateHint")}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="self-start"
          onClick={() => setGenerateOpen(true)}
        >
          <SparklesIcon aria-hidden />
          {t("ai.generate.menu")}
        </Button>
        <AiGenerateDialog
          api={api}
          index={Number.MAX_SAFE_INTEGER}
          open={generateOpen}
          onOpenChange={setGenerateOpen}
        />
      </section>
      <Separator />
      <AiTranslatePanel api={api} />
      <Separator />
      <AiUsageMeter />
    </div>
  );
}
