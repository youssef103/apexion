"use client";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@systemcraft/design-system/components";
import { KeyboardIcon } from "lucide-react";
import { useTranslations } from "next-intl";

const SHORTCUTS = [
  { id: "delete", keys: ["Delete"] },
  { id: "duplicate", keys: ["Mod", "D"] },
  { id: "copy", keys: ["Mod", "C"] },
  { id: "paste", keys: ["Mod", "V"] },
  { id: "moveUp", keys: ["Alt", "↑"] },
  { id: "moveDown", keys: ["Alt", "↓"] },
  { id: "layers", keys: ["↑", "↓"] },
  { id: "deselect", keys: ["Esc"] },
  { id: "help", keys: ["?"] },
] as const;

function Key({ children }: { children: string }) {
  const t = useTranslations("sites");
  return (
    <kbd className="inline-grid min-w-5 place-items-center rounded border bg-muted px-1 py-0.5 font-sans text-[11px] leading-none font-medium text-foreground">
      {children === "Mod" ? t("builder.shortcuts.mod") : children}
    </kbd>
  );
}

/** The `?` popover listing keyboard shortcuts. */
export function ShortcutsHelp({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("sites");
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={t("builder.shortcuts.title")}
        title={t("builder.shortcuts.title")}
        className="grid size-7 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <KeyboardIcon className="size-4" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 gap-2 p-3">
        <h2 className="text-sm font-semibold">{t("builder.shortcuts.title")}</h2>
        <dl className="flex flex-col gap-1.5">
          {SHORTCUTS.map((shortcut) => (
            <div key={shortcut.id} className="flex items-center justify-between gap-3 text-xs">
              <dt className="text-muted-foreground">{t(`builder.shortcuts.${shortcut.id}`)}</dt>
              <dd className="flex items-center gap-1">
                {shortcut.keys.map((key) => (
                  <Key key={key}>{key}</Key>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}
