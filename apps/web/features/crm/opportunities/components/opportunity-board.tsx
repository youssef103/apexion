"use client";

import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { toast } from "sonner";
import {
  ChevronDownIcon,
  EllipsisVerticalIcon,
  HandshakeIcon,
  PencilIcon,
  PlusIcon,
} from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  CRM_BULK_JOB_ACTIONS,
  CRM_OPPORTUNITY_STATUSES,
  crmOpportunityStatusSchema,
  type CrmBulkJobAction,
  type CrmOpportunity,
  type CrmOpportunityStatus,
} from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { client } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatMoney } from "@/features/crm/opportunities/lib/format-money";
import {
  BoardStage,
  BulkDialog,
  BULK_ACTION_LABELS,
  STATUS_LABELS,
  STATUS_TONES,
  bulkActionFor,
} from "./opportunity-constants";

function dropTone(stageName: string): string {
  const name = stageName.toLowerCase();
  if (name.includes("lost")) {
    return "border-rose-500/60 bg-rose-500/10 text-rose-600 dark:text-rose-300";
  }
  if (name.includes("abandon")) {
    return "border-sky-500/60 bg-sky-500/10 text-sky-600 dark:text-sky-300";
  }
  if (name.includes("won") || name.includes("closed")) {
    return "border-emerald-500/60 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300";
  }
  return "border-primary/50 bg-primary/10 text-foreground";
}

export function BoardColumn({
  stage,
  opportunities,
  currency,
  collapsed,
  dragging,
  dropTarget,
  width,
  onToggleCollapse,
  onResize,
  onOpen,
  onEdit,
  onCreate,
}: {
  stage: BoardStage;
  opportunities: CrmOpportunity[];
  currency: string;
  collapsed: boolean;
  dragging: boolean;
  dropTarget: boolean;
  width: number;
  onToggleCollapse: () => void;
  onResize: (delta: number) => void;
  onOpen: (opportunity: CrmOpportunity) => void;
  onEdit: (opportunity: CrmOpportunity) => void;
  onCreate: () => void;
}) {
  const t = useTranslations("crm");
  const { isOver, setNodeRef } = useDroppable({ id: stage.id });
  const total = opportunities.reduce(
    (sum, opportunity) => sum + (opportunity.amount ?? 0),
    0,
  );
  const panelId = `stage-panel-${stage.id}`;

  return (
    <section
      ref={setNodeRef}
      aria-label={t("stageTmpl", { name: stage.name })}
      style={{ width: collapsed ? 56 : width }}
      className="relative flex h-full shrink-0 flex-col"
    >
      <div
        className={cn(
          "flex h-full min-h-0 flex-col overflow-hidden rounded-2xl bg-muted/30 ring-1 ring-foreground/10 transition-[box-shadow,background-color] duration-200 motion-reduce:transition-none",
          (isOver || dropTarget) && "bg-primary/5 ring-2 ring-primary/60",
        )}
      >
        <header
          className={cn(
            "relative flex shrink-0 items-center gap-2 border-b border-foreground/5 bg-muted py-2.5",
            collapsed ? "px-3" : "ps-3 pe-8",
          )}
        >
          <div
            className={cn(
              "relative flex min-w-0 flex-1 items-center gap-2",
              collapsed && "justify-center",
            )}
          >
            {collapsed ? (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-expanded={false}
                aria-controls={panelId}
                aria-label={t("expand", { name: stage.name })}
                onClick={onToggleCollapse}
              >
                <ChevronDownIcon />
              </Button>
            ) : (
              <>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-semibold tracking-[-0.01em]">
                    {stage.name}
                  </h3>
                  <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                    <HandshakeIcon className="size-3.5 shrink-0" aria-hidden />
                    <span className="shrink-0 font-medium text-foreground tabular-nums">
                      {formatMoney(total, currency)}
                    </span>
                    <span aria-hidden className="shrink-0">
                      ·
                    </span>
                    <span className="truncate tabular-nums">
                      {t("opportunit", { total: opportunities.length })}
                    </span>
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-expanded
                  aria-controls={panelId}
                  className="shrink-0 rounded-full"
                  aria-label={t("collapse", { name: stage.name })}
                  onClick={onToggleCollapse}
                >
                  <ChevronDownIcon />
                </Button>
              </>
            )}
          </div>
          {collapsed ? null : (
            <ResizeHandle
              onResize={onResize}
              stageName={stage.name}
              value={width}
              className="absolute end-0 top-1/2 -translate-y-1/2"
            />
          )}
        </header>
        {collapsed ? (
          <div
            id={panelId}
            className="flex min-h-0 flex-1 flex-col items-center pt-2"
          >
            <p className="text-xs text-muted-foreground [writing-mode:vertical-rl]">
              {stage.name} · {opportunities.length}
            </p>
          </div>
        ) : (
          <>
            <div
              id={panelId}
              className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2"
            >
              {opportunities.length === 0 ? (
                <p
                  className={cn(
                    "flex flex-1 items-center justify-center rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground transition-colors",
                    dropTarget &&
                      "border-primary/60 bg-primary/10 text-foreground",
                  )}
                >
                  {dropTarget
                    ? t("moveHere", { name: stage.name })
                    : t("dropOpportunitiesHere")}
                </p>
              ) : null}
              {opportunities.map((opportunity) => (
                <OpportunityCard
                  key={opportunity.id}
                  opportunity={opportunity}
                  currency={currency}
                  onOpen={() => onOpen(opportunity)}
                  onEdit={() => onEdit(opportunity)}
                />
              ))}
            </div>
            {dragging ? (
              <div
                className={cn(
                  "flex h-9 shrink-0 items-center justify-center border-t border-dashed text-[11px] font-medium transition-colors",
                  dropTone(stage.name),
                  dropTarget && "opacity-100",
                )}
              >
                {dropTarget ? t("moveHere", { name: stage.name }) : stage.name}
              </div>
            ) : null}
            <footer className="shrink-0 border-t px-3 py-2">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-center"
                aria-label={t("addOpportunityTo", { name: stage.name })}
                onClick={onCreate}
              >
                <PlusIcon data-icon="inline-start" aria-hidden />
                {t("addOpportunity")}
              </Button>
            </footer>
          </>
        )}
      </div>
    </section>
  );
}

function ResizeHandle({
  onResize,
  stageName,
  value,
  className,
}: {
  onResize: (delta: number) => void;
  stageName: string;
  value: number;
  className?: string;
}) {
  const t = useTranslations("crm");
  return (
    <div
      role="separator"
      aria-label={t("resizeColumn", { name: stageName })}
      aria-orientation="vertical"
      aria-valuenow={value}
      aria-valuemin={200}
      aria-valuemax={560}
      tabIndex={0}
      className={cn(
        "group/handle flex h-10 w-6 shrink-0 cursor-col-resize touch-none items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
        className,
      )}
      onPointerDown={(event) => {
        event.preventDefault();
        const startX = event.clientX;
        const move = (moveEvent: PointerEvent) =>
          onResize(moveEvent.clientX - startX);
        const stop = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", stop);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", stop);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") onResize(-16);
        if (event.key === "ArrowRight") onResize(16);
      }}
    >
      <span
        aria-hidden
        className="h-5 w-1 rounded-full bg-foreground/15 transition-colors duration-150 group-hover/handle:bg-primary/70 group-focus-visible/handle:bg-primary"
      />
    </div>
  );
}

function OpportunityCard({
  opportunity,
  currency,
  onOpen,
  onEdit,
}: {
  opportunity: CrmOpportunity;
  currency: string;
  onOpen: () => void;
  onEdit: () => void;
}) {
  const t = useTranslations("crm");
  const { attributes, isDragging, listeners, setNodeRef } = useDraggable({
    id: opportunity.id,
    attributes: { role: "group" },
  });
  return (
    <article
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-label={t("move", { title: opportunity.title })}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget) listeners?.onKeyDown?.(event);
      }}
      onClick={(event) => {
        if (!(event.target instanceof Element)) return;
        const control = event.target.closest(
          "button, a, [role=menuitem], [tabindex]",
        );
        if (control && control !== event.currentTarget) return;
        onOpen();
      }}
      className={cn(
        "group shrink-0 cursor-grab touch-none rounded-lg border border-slate-300 bg-card p-4 text-start transition-colors duration-200 ease-out hover:border-slate-400 focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing motion-reduce:transition-none dark:border-border dark:bg-sidebar dark:hover:border-muted-foreground/45",
        isDragging && "invisible",
      )}
    >
      <OpportunityCardBody
        opportunity={opportunity}
        currency={currency}
        onOpen={onOpen}
        onEdit={onEdit}
      />
    </article>
  );
}

export function OpportunityCardBody({
  opportunity,
  currency,
  onOpen,
  onEdit,
}: {
  opportunity: CrmOpportunity;
  currency: string;
  onOpen?: () => void;
  onEdit?: () => void;
}) {
  const t = useTranslations("crm");
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-medium tracking-[-0.01em]">
            {onOpen ? (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={onOpen}
                className="block min-h-6 max-w-full cursor-pointer truncate rounded-sm text-start underline-offset-4 transition-colors duration-150 ease-out-expo outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
              >
                {opportunity.title}
              </button>
            ) : (
              <span className="block truncate">{opportunity.title}</span>
            )}
          </h4>
          {opportunity.companyName ? (
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {opportunity.companyName}
            </p>
          ) : null}
        </div>
        {onEdit ? (
          <div
            className="-me-1 -mt-1 shrink-0"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <IconButton
                    label={t("actionsForTmpl2", { name: opportunity.title })}
                    variant="ghost"
                    size="icon-sm"
                  />
                }
              >
                <EllipsisVerticalIcon aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={4}>
                <DropdownMenuItem onClick={onEdit}>
                  <PencilIcon aria-hidden />

                  {t("edit")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1 text-xs">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium">
              {(opportunity.primaryContactName ?? "?")
                .slice(0, 1)
                .toUpperCase()}
            </span>
            <span className="truncate">
              {opportunity.primaryContactName ?? t("noPrimaryContact")}
            </span>
          </span>
          {opportunity.expectedCloseDate ? (
            <span className="truncate text-muted-foreground">
              {t("expectedClose", { date: opportunity.expectedCloseDate })}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-sm font-medium tabular-nums">
            {opportunity.amount === undefined || opportunity.amount === null
              ? "—"
              : formatMoney(opportunity.amount, currency)}
          </span>
          {opportunity.status === "open" ? null : (
            <Badge
              variant="outline"
              className={cn(
                "px-1.5 py-0 text-xs",
                STATUS_TONES[opportunity.status],
              )}
            >
              {STATUS_LABELS(t)[opportunity.status]}
            </Badge>
          )}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Bulk action dialog

export function BulkActionDialog({
  action,
  onOpenChange,
  selectedIds,
  stages,
  tags,
  onQueued,
}: {
  action: BulkDialog;
  onOpenChange: (open: boolean) => void;
  selectedIds: readonly string[];
  stages: readonly BoardStage[];
  tags: readonly { id: string; name: string }[];
  onQueued: () => void;
}) {
  const t = useTranslations("crm");
  const [selectedAction, setSelectedAction] = useState<CrmBulkJobAction>(
    bulkActionFor(action),
  );
  const [stageId, setStageId] = useState("");
  const [status, setStatus] = useState<CrmOpportunityStatus>("open");
  const [ownerId, setOwnerId] = useState("");
  const [tagId, setTagId] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const queue = async () => {
    setWorking(true);
    setError(null);
    const [queueError] = await safe(
      client.crm.createBulkJob({
        action: selectedAction,
        targetIds: [...selectedIds],
        payload: {
          ...(selectedAction === "update_stage" && stageId ? { stageId } : {}),
          ...(selectedAction === "update_status" ? { status } : {}),
          ...(selectedAction === "update_owner" && ownerId ? { ownerId } : {}),
          ...((selectedAction === "add_tag" ||
            selectedAction === "remove_tag") &&
          tagId
            ? { tagId }
            : {}),
        },
      }),
    );
    setWorking(false);
    if (queueError) {
      setError(crmErrorMessage(queueError, t("theBulkJobCouldnTBeQueued")));
      return;
    }
    toast.success(t("bulkJobQueued"));
    onQueued();
    onOpenChange(false);
  };

  const needsStage = selectedAction === "update_stage";
  const needsStatus = selectedAction === "update_status";
  const needsOwner = selectedAction === "update_owner";
  const needsTag =
    selectedAction === "add_tag" || selectedAction === "remove_tag";
  const ready =
    selectedIds.length > 0 &&
    (!needsStage || stageId !== "") &&
    (!needsOwner || ownerId.trim() !== "") &&
    (!needsTag || tagId !== "");

  return (
    <Dialog open={action !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{BULK_ACTION_LABELS(t)[selectedAction]}</DialogTitle>
          <DialogDescription>
            This runs in the background for {selectedIds.length} selected
            opportunit{selectedIds.length === 1 ? "y" : "ies"}.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Field>
            <FieldLabel htmlFor="bulk-action-select">{t("action")}</FieldLabel>
            <Select
              value={selectedAction}
              onValueChange={(value) => {
                if (value) setSelectedAction(value as CrmBulkJobAction);
              }}
            >
              <SelectTrigger id="bulk-action-select" className="w-full">
                <SelectValue>
                  {(value: unknown) =>
                    value
                      ? BULK_ACTION_LABELS(t)[value as CrmBulkJobAction]
                      : ""
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {CRM_BULK_JOB_ACTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {BULK_ACTION_LABELS(t)[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {needsStage ? (
            <Field>
              <FieldLabel htmlFor="bulk-stage">{t("stage")}</FieldLabel>
              <Select
                value={stageId}
                onValueChange={(value) => setStageId(value ?? "")}
              >
                <SelectTrigger id="bulk-stage" className="w-full">
                  <SelectValue placeholder={t("pickAStage")}>
                    {(value: unknown) =>
                      stages.find((stage) => stage.id === value)?.name ?? ""
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {stages.map((stage) => (
                    <SelectItem key={stage.id} value={stage.id}>
                      {stage.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          {needsStatus ? (
            <Field>
              <FieldLabel htmlFor="bulk-status">{t("status")}</FieldLabel>
              <Select
                value={status}
                onValueChange={(value) => {
                  if (value) setStatus(crmOpportunityStatusSchema.parse(value));
                }}
              >
                <SelectTrigger id="bulk-status" className="w-full">
                  <SelectValue>
                    {(value: unknown) =>
                      value
                        ? STATUS_LABELS(t)[value as CrmOpportunityStatus]
                        : ""
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {CRM_OPPORTUNITY_STATUSES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {STATUS_LABELS(t)[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          {needsTag ? (
            <Field>
              <FieldLabel htmlFor="bulk-tag">{t("tag")}</FieldLabel>
              <Select
                value={tagId}
                onValueChange={(value) => setTagId(value ?? "")}
              >
                <SelectTrigger id="bulk-tag" className="w-full">
                  <SelectValue placeholder={t("pickATag")}>
                    {(value: unknown) =>
                      tags.find((tag) => tag.id === value)?.name ?? ""
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {tags.map((tag) => (
                    <SelectItem key={tag.id} value={tag.id}>
                      {tag.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          {needsOwner ? (
            <Field>
              <FieldLabel htmlFor="bulk-owner">{t("ownerId")}</FieldLabel>
              <Input
                id="bulk-owner"
                value={ownerId}
                onChange={(event) => setOwnerId(event.target.value)}
                placeholder={t("pasteAMemberId")}
              />
            </Field>
          ) : null}
          {selectedAction === "delete" ? (
            <p className="text-sm text-muted-foreground">
              {t("theOpportunitiesAreDeletedByTheBackgroundJobYouCanFollow")}
            </p>
          ) : null}
          {error !== null && <FieldError>{error}</FieldError>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button disabled={!ready || working} onClick={() => void queue()}>
            {working ? "Queuing…" : t("queueJob")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
