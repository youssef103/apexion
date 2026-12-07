"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2Icon, Trash2Icon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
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
  IconButton,
  ScrollArea,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import {
  CrmOpportunityNotFoundError,
  type CrmOpportunity,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";
import {
  ManageFieldsControl,
  OpportunityDetailsForm,
} from "./opportunity-details-form";
import { OpportunityAppointmentsSection } from "./opportunity-appointments-section";
import { OpportunityAssociatedSection } from "./opportunity-associated-section";
import { OpportunityNotesSection } from "./opportunity-notes-section";
import { OpportunityPaymentsSection } from "./opportunity-payments-section";
import { OpportunityTasksSection } from "./opportunity-tasks-section";

type Section =
  "details" | "appointments" | "tasks" | "notes" | "payments" | "associated";

const SECTIONS = (
  t: (key: string) => string,
): { id: Section; label: string }[] => [
  { id: "details", label: t("details") },
  { id: "appointments", label: t("appointments") },
  { id: "tasks", label: t("tasks") },
  { id: "notes", label: t("notes") },
  { id: "payments", label: t("payments") },
  { id: "associated", label: t("associatedObjects") },
];

export function OpportunityModal({
  open,
  onOpenChange,
  opportunity,
  defaultCompanyId,
  defaultStageId,
  defaultPipelineId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunity?: CrmOpportunity;
  defaultCompanyId?: string;
  defaultStageId?: string;
  defaultPipelineId?: string;
  onSaved?: (record: CrmOpportunity) => void;
}) {
  const t = useTranslations("crm");
  const [section, setSection] = useState<Section>("details");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const detailsTabRef = useRef<HTMLButtonElement>(null);
  const editingDetails = section === "details";

  function close() {
    setSection("details");
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        initialFocus={titleRef}
        className="flex h-[min(92dvh,52rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 motion-reduce:animate-none sm:max-w-[min(52rem,calc(100%-2rem))]"
      >
        <DialogHeader className="flex shrink-0 flex-row items-start justify-between gap-3 border-b px-4 py-4 text-start sm:px-6">
          <div className="min-w-0">
            <DialogTitle
              ref={titleRef}
              tabIndex={-1}
              className="line-clamp-2 text-lg font-semibold wrap-anywhere sm:text-xl"
            >
              {opportunity?.title ?? t("createOpportunity")}
            </DialogTitle>
            <DialogDescription className="mt-1">
              {opportunity
                ? [opportunity.companyName, opportunity.stageName]
                    .filter(Boolean)
                    .join(" · ") ||
                  t("editOpportunityDetailsAndRelatedActivity")
                : t("addTheDetailsToCreateAnOpportunityInYourPipeline")}
            </DialogDescription>
          </div>
          <IconButton
            label={t("close")}
            variant="ghost"
            size="icon-sm"
            onClick={close}
          >
            <XIcon aria-hidden />
          </IconButton>
        </DialogHeader>

        <Tabs
          value={section}
          onValueChange={(value) => {
            const entry = SECTIONS(t).find((item) => item.id === value);
            if (entry) setSection(entry.id);
          }}
          className="min-h-0 flex-1 gap-0"
        >
          <div className="shrink-0 overflow-x-auto border-b bg-muted/40 px-3 pt-1 sm:px-5">
            <TabsList
              aria-label={t("opportunitySections")}
              variant="line"
              className="h-10 gap-2 px-0 pb-1"
            >
              {(opportunity ? SECTIONS(t) : SECTIONS(t).slice(0, 1)).map(
                (entry) => (
                  <TabsTrigger
                    key={entry.id}
                    value={entry.id}
                    ref={entry.id === "details" ? detailsTabRef : undefined}
                    className="min-h-8 px-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground motion-reduce:transition-none motion-reduce:after:transition-none"
                  >
                    {entry.label}
                  </TabsTrigger>
                ),
              )}
            </TabsList>
          </div>

          <TabsContent
            value="details"
            keepMounted
            className="min-h-0 focus-visible:outline-2 focus-visible:-outline-offset-2"
          >
            <ScrollArea className="h-full px-1 sm:px-2">
              <OpportunityDetailsForm
                key={opportunity?.id ?? "new"}
                opportunity={opportunity}
                defaultCompanyId={defaultCompanyId}
                defaultStageId={defaultStageId}
                defaultPipelineId={defaultPipelineId}
                onSaved={(record) => {
                  onSaved?.(record);
                  close();
                }}
              />
            </ScrollArea>
          </TabsContent>
          {opportunity ? (
            <>
              <TabsContent value="appointments" className="min-h-0">
                <ScrollArea className="h-full">
                  <OpportunityAppointmentsSection />
                </ScrollArea>
              </TabsContent>
              <TabsContent value="tasks" className="min-h-0">
                <ScrollArea className="h-full">
                  <OpportunityTasksSection opportunity={opportunity} />
                </ScrollArea>
              </TabsContent>
              <TabsContent value="notes" className="min-h-0">
                <ScrollArea className="h-full">
                  <OpportunityNotesSection opportunity={opportunity} />
                </ScrollArea>
              </TabsContent>
              <TabsContent value="payments" className="min-h-0">
                <ScrollArea className="h-full">
                  <OpportunityPaymentsSection />
                </ScrollArea>
              </TabsContent>
              <TabsContent value="associated" className="min-h-0">
                <ScrollArea className="h-full">
                  <OpportunityAssociatedSection opportunity={opportunity} />
                </ScrollArea>
              </TabsContent>
            </>
          ) : null}
        </Tabs>

        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-muted/30 px-4 py-3 sm:px-6">
          {editingDetails ? <ManageFieldsControl /> : null}
          {opportunity ? (
            <span className="text-xs text-muted-foreground">
              {t("created")} {formatDate(opportunity.createdAt)}
            </span>
          ) : null}
          <div className="ms-auto flex items-center gap-2">
            {opportunity ? (
              <DeleteOpportunityButton
                opportunity={opportunity}
                onDeleted={close}
              />
            ) : null}
            <Button type="button" variant="outline" onClick={close}>
              {editingDetails ? t("cancel") : t("close")}
            </Button>
            {editingDetails ? (
              <Button type="submit" form="opportunity-details-form">
                {opportunity ? t("saveChanges") : t("createOpportunity")}
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => {
                  setSection("details");
                  detailsTabRef.current?.focus();
                }}
              >
                {t("backToDetails")}
              </Button>
            )}
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function DeleteOpportunityButton({
  opportunity,
  onDeleted,
}: {
  opportunity: CrmOpportunity;
  onDeleted: () => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setError(null);
    setBusy(true);
    const [deleteError, deleted] = await safe(
      client.crm.deleteOpportunity({ id: opportunity.id }),
    );
    setBusy(false);
    if (!deleted) {
      if (deleteError instanceof CrmOpportunityNotFoundError) {
        void queryClient.invalidateQueries({
          queryKey: orpc.crm.listOpportunities.key(),
        });
        setOpen(false);
        onDeleted();
        return;
      }
      setError(
        crmErrorMessage(deleteError, t("couldnTDeleteThisOpportunityTryAgain")),
      );
      return;
    }
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunities.key(),
    });
    setOpen(false);
    onDeleted();
  }

  return (
    <>
      <IconButton
        label={t("deleteOpportunity")}
        variant="outline"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <Trash2Icon aria-hidden />
      </IconButton>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (busy) return;
          setOpen(next);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t("deleteThisOpportunity")}</DialogTitle>
            <DialogDescription className="break-words">
              <span className="font-medium text-foreground">
                {opportunity.title}
              </span>{" "}
              will be removed from the pipeline. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          {error ? <FieldError>{error}</FieldError> : null}
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" />}
              disabled={busy}
            >
              {t("cancel")}
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void remove()}
            >
              {busy ? (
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
