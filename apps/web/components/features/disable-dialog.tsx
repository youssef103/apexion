"use client";

import type {
  LocationFeatureChange,
  LocationFeatureId,
} from "@systemcraft/shared";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import { TriangleAlertIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { groupByCategory } from "./feature-policy-model";

export type PendingDisable = {
  changes: LocationFeatureChange[];
  affected: LocationFeatureId[];
  /** The one feature being turned off, or "group" for Turn all off. */
  scope: LocationFeatureId | "group";
};

/** Asks before a disable that also stops other features, and lists them. */
export function DisableDialog({
  pending,
  name,
  onClose,
}: {
  pending: PendingDisable | null;
  name: (id: LocationFeatureId) => string;
  onClose: (confirmed: boolean) => void;
}) {
  const t = useTranslations("settings.featureFlags");
  const format = useFormatter();
  return (
    <Dialog
      open={pending !== null}
      onOpenChange={(next) => (next ? undefined : onClose(false))}
    >
      {pending ? (
        <DialogContent
          role="alertdialog"
          showCloseButton={false}
          className="sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle>
              {pending.scope === "group"
                ? t("dialogGroupTitle")
                : t("dialogTitle", { feature: name(pending.scope) })}
            </DialogTitle>
            <DialogDescription>
              {t("dialogBody", { count: pending.affected.length })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2.5 rounded-xl bg-destructive/10 p-4 ring-1 ring-destructive/25">
            <p className="flex items-center gap-2 text-sm font-semibold text-destructive">
              <TriangleAlertIcon className="size-4 shrink-0" aria-hidden />
              {t("dialogListTitle")}
            </p>
            <dl className="grid grid-cols-[minmax(0,7rem)_1fr] gap-x-3 gap-y-2 text-sm">
              {groupByCategory(pending.affected).map((group) => (
                <div key={group.category} className="contents">
                  <dt className="font-medium text-destructive">
                    {t(`categories.${group.category}`)}
                  </dt>
                  <dd>{format.list(group.ids.map(name), { type: "unit" })}</dd>
                </div>
              ))}
            </dl>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onClose(false)} autoFocus>
              {t("cancel")}
            </Button>
            <Button
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => onClose(true)}
            >
              {t("alertConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
