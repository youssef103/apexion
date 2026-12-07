"use client";
import { useTranslations } from "next-intl";

import { client, orpc } from "@/lib/orpc/client";
import { safe } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRightIcon, Loader2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldError,
  RadioGroup,
  RadioGroupItem,
  ScrollArea,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/components";
import {
  CrmContactNotFoundError,
  type CrmContact,
  type CrmContactType,
  type CrmMergePick,
} from "@systemcraft/shared";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";
import { ContactMiniCard } from "./contact-mini-card";
import type { DuplicateCandidate } from "@/features/crm/merge/lib/duplicates";

const allSurvivorPicks = (): Record<MergeField, CrmMergePick> => ({
  name: "survivor",
  jobTitle: "survivor",
  companyId: "survivor",
  dateOfBirth: "survivor",
  source: "survivor",
  type: "survivor",
  timeZone: "survivor",
});

/** The scalar fields a merge can arbitrate, mirroring the merge module. */
const MERGE_FIELDS = [
  "name",
  "jobTitle",
  "companyId",
  "dateOfBirth",
  "source",
  "type",
  "timeZone",
] as const;
type MergeField = (typeof MERGE_FIELDS)[number];

const MERGE_FIELD_LABELS = (
  t: (key: string) => string,
): Record<MergeField, string> => ({
  name: t("name"),
  jobTitle: t("jobTitle"),
  companyId: t("company"),
  dateOfBirth: t("dateOfBirth"),
  source: t("source"),
  type: t("type"),
  timeZone: t("timeZone"),
});

const CONTACT_TYPE_LABELS: Record<CrmContactType, string> = {
  lead: "contactTypeLead",
  customer: "contactTypeCustomer",
  prospect: "contactTypeProspect",
  partner: "contactTypePartner",
  vendor: "contactTypeVendor",
};

function fieldValue(
  field: MergeField,
  contact: CrmContact,
  translate: (key: string) => string,
): string | undefined {
  switch (field) {
    case "name":
      return contact.name;
    case "jobTitle":
      return contact.jobTitle ?? undefined;
    case "companyId":
      return contact.companyName || undefined;
    case "dateOfBirth":
      return contact.dateOfBirth ? formatDate(contact.dateOfBirth) : undefined;
    case "source":
      return contact.source ?? undefined;
    case "type":
      return contact.type
        ? translate(CONTACT_TYPE_LABELS[contact.type])
        : undefined;
    case "timeZone":
      return contact.timeZone ?? undefined;
    default: {
      const exhaustive: never = field;
      return exhaustive;
    }
  }
}

/**
 * The merge comparison: field by field, the owner picks which value the
 * staying record keeps; everything that folds automatically (emails, phones,
 * tags, notes, tasks, opportunities, custom values) is listed read-only.
 * Remounted per opened pair so picks start fresh.
 */
export function MergeSheet({
  pair,
  open,
  onOpenChange,
  onMerged,
}: {
  pair: DuplicateCandidate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The pair was merged: refresh the caches and drop it from the list. */
  onMerged: () => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [swapped, setSwapped] = useState(false);
  const [picks, setPicks] =
    useState<Record<MergeField, CrmMergePick>>(allSurvivorPicks);
  const [confirming, setConfirming] = useState(false);

  const survivor = swapped ? pair.loser : pair.survivor;
  const loser = swapped ? pair.survivor : pair.loser;

  const setPick = (field: MergeField, pick: CrmMergePick) => {
    setPicks((current) => ({ ...current, [field]: pick }));
  };

  const swap = () => {
    setSwapped((current) => !current);
    setPicks(allSurvivorPicks());
  };

  const merge = useMutation({
    mutationFn: async () => {
      const loserPicks: Record<string, CrmMergePick> = {};
      for (const field of MERGE_FIELDS) {
        if (picks[field] === "loser") loserPicks[field] = "loser";
      }
      const [error, merged] = await safe(
        client.crm.mergeContacts({
          survivorId: survivor.id,
          loserId: loser.id,
          picks: loserPicks,
        }),
      );
      if (!merged)
        throw error ?? new Error(t("couldnTMergeTheseContactsTryAgain"));
      return merged;
    },
    onSuccess: () => {
      // Name both records so an irreversible act ends with closure, not a
      // generic "done" toast.
      toast(
        t("contactsMergedSummary", {
          survivorName: survivor.name,
          loserName: loser.name,
        }),
      );
      onMerged();
      onOpenChange(false);
    },
    onError: (error) => {
      // The other side was deleted while this sheet was open: refresh so the
      // stale pair leaves the list.
      if (error instanceof CrmContactNotFoundError) {
        void queryClient.invalidateQueries({
          queryKey: orpc.crm.listContacts.key(),
        });
      }
    },
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 sm:max-w-xl lg:max-w-2xl"
      >
        <SheetHeader className="border-b">
          <SheetTitle>{t("mergeContacts")}</SheetTitle>
          <SheetDescription>
            {t("mergeSheetDescription", { loserName: loser.name })}
          </SheetDescription>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-5 p-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">
                  {t("whichRecordStays")}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={merge.isPending}
                  onClick={swap}
                >
                  <ArrowLeftRightIcon data-icon="inline-start" aria-hidden />

                  {t("swapSides")}
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <ContactMiniCard
                  contact={survivor}
                  caption={t("keepsItsRecord")}
                />
                <ContactMiniCard
                  contact={loser}
                  caption={t("recordGetsDeleted")}
                />
              </div>
            </div>
            <div className="flex flex-col gap-4">
              {MERGE_FIELDS.map((field) => (
                <div key={field} className="flex flex-col gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    {MERGE_FIELD_LABELS(t)[field]}
                  </span>
                  <RadioGroup
                    aria-label={t("mergeFieldAriaLabel", {
                      field: MERGE_FIELD_LABELS(t)[field],
                    })}
                    value={picks[field]}
                    onValueChange={(next) => {
                      if (next === "survivor" || next === "loser") {
                        setPick(field, next);
                      }
                    }}
                    className="grid gap-2 sm:grid-cols-2"
                  >
                    <PickOption
                      id={`merge-${field}-survivor`}
                      side="survivor"
                      value={fieldValue(field, survivor, t)}
                    />
                    <PickOption
                      id={`merge-${field}-loser`}
                      side="loser"
                      value={fieldValue(field, loser, t)}
                    />
                  </RadioGroup>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2 rounded-xl p-4 ring-1 ring-foreground/10">
              <span className="text-sm font-medium">
                {t("alsoMergedAutomatically")}
              </span>
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                <li>
                  {t("mergeFoldsEmailsAndPhones", {
                    emails: survivor.emails.length + loser.emails.length,
                    phones: survivor.phones.length + loser.phones.length,
                  })}
                </li>
                <li>
                  {t("mergeFoldsTags", {
                    tags: survivor.tags.length + loser.tags.length,
                  })}
                </li>
                <li>
                  {t("notesTasksAndOpportunitiesMoveToTheRecordThatStays")}
                </li>
                <li>{t("customValuesFillTheStayingRecordSEmptySlots")}</li>
              </ul>
            </div>
          </div>
        </ScrollArea>
        <SheetFooter className="border-t">
          <div className="flex w-full items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={merge.isPending}
              onClick={() => onOpenChange(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              disabled={merge.isPending}
              onClick={() => {
                merge.reset();
                setConfirming(true);
              }}
            >
              {t("mergeContacts")}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
      <Dialog
        open={confirming}
        onOpenChange={(next) => {
          if (merge.isPending) return;
          if (next) merge.reset();
          setConfirming(next);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="leading-snug">
              {t("mergeTheseContacts")}
            </DialogTitle>
            <DialogDescription className="break-words">
              <span className="font-medium text-foreground">{loser.name}</span>{" "}
              {t("mergeConfirmInto")}{" "}
              <span className="font-medium text-foreground">
                {survivor.name}
              </span>{" "}
              {t("mergeConfirmRecordDeleted")}
            </DialogDescription>
          </DialogHeader>
          {merge.isError ? (
            <FieldError>
              {crmErrorMessage(
                merge.error,
                t("couldnTMergeTheseContactsTryAgain"),
              )}
            </FieldError>
          ) : null}
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" />}
              disabled={merge.isPending}
            >
              {t("cancel")}
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={merge.isPending}
              onClick={() => merge.mutate()}
            >
              {merge.isPending ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : null}

              {t("mergeContacts")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Sheet>
  );
}

/** One side of a field comparison: the value plus its radio. */
function PickOption({
  id,
  side,
  value,
}: {
  id: string;
  side: CrmMergePick;
  value: string | undefined;
}) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 ring-1 ring-foreground/10 transition-colors duration-150 outline-none focus-within:ring-2 focus-within:ring-ring hover:bg-muted/50 has-data-checked:bg-muted/60 has-data-checked:ring-foreground"
    >
      <span
        className={`min-w-0 text-sm break-words ${value === undefined ? "text-muted-foreground" : ""}`}
      >
        {value ?? "—"}
      </span>
      <RadioGroupItem id={id} value={side} className="shrink-0" />
    </label>
  );
}
