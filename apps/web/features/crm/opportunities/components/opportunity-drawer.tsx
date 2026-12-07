"use client";
import { useTranslations } from "next-intl";

import { client, orpc } from "@/lib/orpc/client";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link } from "@/i18n/navigation";
import { Loader2Icon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldError,
  ScrollArea,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/components";
import {
  CrmOpportunityNotFoundError,
  type CrmOpportunity,
  type CrmOpportunityList,
} from "@systemcraft/shared";
import { RichTextContent } from "@/components/ui/rich-text/rich-text-editor";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";
import { OpportunityForm, opportunityStatusLabels } from "./opportunity-form";
import { inboxRoute } from "@/lib/routes";
import { formatMoney } from "@/features/crm/opportunities/lib/format-money";

/**
 * The opportunity's detail drawer: the record for an existing opportunity
 * (with edit and delete), or its edit form when opened in edit mode.
 */
export function OpportunityDrawer({
  opportunity,
  open,
  onOpenChange,
  startEditing,
}: {
  opportunity: CrmOpportunity | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  startEditing?: boolean;
}) {
  const t = useTranslations("crm");
  // The parent remounts the drawer per open state, so this starts in edit
  // mode when it was opened from a card's Edit action.
  const [editing, setEditing] = useState(Boolean(startEditing));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-2xl">
        {opportunity && !editing ? (
          <OpportunityView
            opportunity={opportunity}
            onOpenChange={onOpenChange}
            onEdit={() => setEditing(true)}
          />
        ) : opportunity ? (
          <>
            <SheetHeader className="border-b">
              <SheetTitle className="break-words">
                {t("editOpportunity")}
              </SheetTitle>
              <SheetDescription className="break-words">
                {opportunity.title}
              </SheetDescription>
            </SheetHeader>
            <ScrollArea className="min-h-0 flex-1">
              <div className="p-4">
                <OpportunityForm
                  opportunity={opportunity}
                  onSaved={() => setEditing(false)}
                  onCancel={() => setEditing(false)}
                />
              </div>
            </ScrollArea>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function OpportunityView({
  opportunity,
  onOpenChange,
  onEdit,
}: {
  opportunity: CrmOpportunity;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
}) {
  const t = useTranslations("crm");
  const {
    data: { owner },
  } = useSuspenseQuery(orpc.owner.getCurrent.queryOptions());
  const {
    data: { currency },
  } = useSuspenseQuery(orpc.crm.getSettings.queryOptions());
  // The record carries its joined names from the server; separate list
  // lookups could show "—" when a list is stale or not prefetched.
  const primaryContactName = opportunity.primaryContactName;
  const companyName = opportunity.companyName;

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="break-words">{opportunity.title}</SheetTitle>
        <SheetDescription className="break-words">
          {companyName ?? t("opportunity")}
        </SheetDescription>
      </SheetHeader>

      <ScrollArea className="min-h-0 flex-1">
        <dl className="flex flex-col gap-4 p-4 text-sm">
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("stage")}</dt>
            <dd>{opportunity.stageName}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("status")}</dt>
            <dd>
              <Badge variant="outline">
                {opportunityStatusLabels(t)[opportunity.status]}
              </Badge>
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("amount")}</dt>
            <dd className="tabular-nums">
              {opportunity.amount === undefined || opportunity.amount === null
                ? "—"
                : formatMoney(opportunity.amount, currency)}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">
              {t("expectedCloseDate")}
            </dt>
            <dd>
              {opportunity.expectedCloseDate
                ? formatDate(opportunity.expectedCloseDate)
                : "—"}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">
              {t("primaryContact")}
            </dt>
            <dd className="break-words">{primaryContactName ?? "—"}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("owner")}</dt>
            <dd className="break-words">{owner.name}</dd>
          </div>
          {opportunity.conversationId ? (
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">
                {t("conversation")}
              </dt>
              <dd>
                <Link
                  href={inboxRoute({
                    conversationId: opportunity.conversationId,
                  })}
                  className="underline-offset-4 hover:underline"
                >
                  {t("viewConversation")}
                </Link>
              </dd>
            </div>
          ) : null}
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("notes")}</dt>
            <dd>
              {opportunity.notes ? (
                <RichTextContent html={opportunity.notes} />
              ) : (
                "—"
              )}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("created")}</dt>
            <dd>{formatDate(opportunity.createdAt)}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("updated")}</dt>
            <dd>{formatDate(opportunity.updatedAt)}</dd>
          </div>
        </dl>
      </ScrollArea>
      <SheetFooter className="border-t">
        <div className="flex w-full items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onEdit}>
            {t("edit")}
          </Button>
          <DeleteOpportunityDialog
            opportunity={opportunity}
            onOpenChange={onOpenChange}
          />
        </div>
      </SheetFooter>
    </>
  );
}

/**
 * The delete confirmation, shared by the drawer's footer and the board cards'
 * menus. `onDeleted` runs once the record is really gone from the list.
 */
export function DeleteOpportunityDialog({
  opportunity,
  onOpenChange,
  onDeleted,
}: {
  opportunity: CrmOpportunity;
  /** Closed when the drawer holds the dialog; a no-op outside a drawer. */
  onOpenChange?: (open: boolean) => void;
  onDeleted?: () => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: async () => {
      const [error, result] = await safe(
        client.crm.deleteOpportunity({ id: opportunity.id }),
      );
      if (!result)
        throw error ?? new Error(t("couldnTDeleteThisOpportunityTryAgain"));
      return result;
    },
    onSuccess: () => {
      queryClient.setQueryData<CrmOpportunityList>(
        orpc.crm.listOpportunities.queryKey(),
        (current) =>
          current
            ? {
                opportunities: current.opportunities.filter(
                  (entry) => entry.id !== opportunity.id,
                ),
              }
            : current,
      );
      setOpen(false);
      onOpenChange?.(false);
      onDeleted?.();
    },
    onError: (error) => {
      if (error instanceof CrmOpportunityNotFoundError) {
        queryClient.invalidateQueries({
          queryKey: orpc.crm.listOpportunities.queryKey(),
        });
        setOpen(false);
        onOpenChange?.(false);
        onDeleted?.();
      }
    },
  });

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={remove.isPending}
        onClick={() => {
          remove.reset();
          setOpen(true);
        }}
      >
        <Trash2Icon data-icon="inline-start" aria-hidden />

        {t("delete")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (remove.isPending) return;
          if (next) remove.reset();
          setOpen(next);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="leading-snug">
              {t("deleteThisOpportunity")}
            </DialogTitle>
            <DialogDescription className="break-words">
              <span className="font-medium text-foreground">
                {opportunity.title}
              </span>{" "}
              will be removed from the pipeline. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          {remove.isError ? (
            <FieldError>
              {crmErrorMessage(
                remove.error,
                t("couldnTDeleteThisOpportunityTryAgain"),
              )}
            </FieldError>
          ) : null}
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" />}
              disabled={remove.isPending}
            >
              {t("cancel")}
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : null}

              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
