"use client";

import { SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { BuilderApi } from "../page-builder";
import { AiGenerateDialog } from "./ai-generate-dialog";

const itemClass =
  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground";

/**
 * The "Generate with AI" entry in the add-section menu. The dialog is rendered by
 * this component and the menu stays open while it is up: closing the menu would
 * unmount the dialog, so `close` only runs once a section was inserted.
 */
export function AiInsertEntry({
  api,
  index,
  close,
}: {
  api: BuilderApi;
  index: number;
  close: () => void;
}) {
  const t = useTranslations("sites");
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className="px-2 pt-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        {t("ai.badge")}
      </p>
      <button type="button" className={itemClass} onClick={() => setOpen(true)}>
        <SparklesIcon
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <span className="truncate">{t("ai.generate.menu")}</span>
      </button>
      <AiGenerateDialog
        api={api}
        index={index}
        open={open}
        onOpenChange={setOpen}
        onInserted={close}
      />
    </>
  );
}
