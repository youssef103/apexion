"use client";

import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { BuilderApi } from "../page-builder";
import { useBuiltinTemplates } from "./use-templates";

const itemClass =
  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground";

/** The most useful built-in sections, as a short list in the "add section" menu. */
const QUICK_IDS = [
  "heroCentered",
  "features3",
  "testimonial",
  "faq",
  "ctaBanner",
];

/** Built-in section templates inside the "add section" popover. */
export function TemplateInsertMenuItems({
  api,
  index,
  close,
}: {
  api: BuilderApi;
  /** Where the menu was opened; `Number.MAX_SAFE_INTEGER` means the end. */
  index: number;
  close: () => void;
}) {
  const t = useTranslations("sites");
  const builtin = useBuiltinTemplates();
  const quick = builtin.sections.filter((entry) =>
    QUICK_IDS.includes(entry.id),
  );
  return (
    <div className="flex flex-col">
      <p className="px-2 pt-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        {t("templates.insertMenuTitle")}
      </p>
      {quick.map((entry) => (
        <button
          key={entry.key}
          type="button"
          className={itemClass}
          onClick={() => {
            const payload = builtin.build("section", entry.id);
            if (payload && "columns" in payload) {
              api.insertSections(
                [payload],
                index === Number.MAX_SAFE_INTEGER ? undefined : index,
              );
              toast.success(t("templates.inserted", { name: entry.name }));
            }
            close();
          }}
        >
          {entry.name}
        </button>
      ))}
    </div>
  );
}
