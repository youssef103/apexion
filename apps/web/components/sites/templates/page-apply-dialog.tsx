"use client";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import type { SyntheticEvent } from "react";

const isolate = {
  onClick: (event: SyntheticEvent) => event.stopPropagation(),
  onPointerDown: (event: SyntheticEvent) => event.stopPropagation(),
  onKeyDown: (event: SyntheticEvent) => event.stopPropagation(),
};

/**
 * Asked when a page template is used on a page that already has content:
 * adding is the safe choice, replacing is the one that discards work (the
 * builder's undo brings it back).
 */
export function PageApplyDialog({
  name,
  open,
  onOpenChange,
  onAppend,
  onReplace,
}: {
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAppend: () => void;
  onReplace: () => void;
}) {
  const t = useTranslations("sites");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent {...isolate}>
        <DialogHeader>
          <DialogTitle>{t("templates.apply.title", { name })}</DialogTitle>
          <DialogDescription>
            {t("templates.apply.description")}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="sm:flex-wrap">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button type="button" variant="outline" onClick={onAppend}>
            {t("templates.apply.append")}
          </Button>
          <Button type="button" variant="destructive" onClick={onReplace}>
            {t("templates.apply.replace")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
