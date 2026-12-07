"use client";
import { useTranslations } from "next-intl";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { client, orpc } from "@/lib/orpc/client";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  CheckIcon,
  EllipsisVerticalIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  SquareKanbanIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  IconButton,
} from "@systemcraft/design-system/components";
import {
  CrmOpportunityNotFoundError,
  type CrmOpportunity,
  type CrmOpportunityList,
  type CrmOpportunityStatus,
  type CrmSettings,
} from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";
import {
  DeleteOpportunityDialog,
  formatMoney,
  OpportunityDrawer,
  OpportunityForm,
} from "@/features/crm/opportunities";

type OpportunityUpdate = {
  id: string;
  companyId: string | null;
  stageId: string;
  stageName: string;
  stagePosition: number;
  title: string;
  status: CrmOpportunityStatus;
  amount: number | null;
  expectedCloseDate: string | null;
  primaryContactId: string | null;
  notes: string | null;
  conversationId: string | null;
};

function updateFromRecord(
  opportunity: CrmOpportunity,
  patch: {
    stageId: string;
    stageName: string;
    stagePosition: number;
    status?: CrmOpportunityStatus;
  },
): OpportunityUpdate {
  return {
    id: opportunity.id,
    companyId: opportunity.companyId,
    stageId: patch.stageId,
    stageName: patch.stageName,
    stagePosition: patch.stagePosition,
    title: opportunity.title,
    status: patch.status ?? opportunity.status,
    amount: opportunity.amount ?? null,
    expectedCloseDate: opportunity.expectedCloseDate ?? null,
    primaryContactId: opportunity.primaryContactId ?? null,
    notes: opportunity.notes ?? null,
    conversationId: opportunity.conversationId ?? null,
  };
}

/**
 * Full-save stage and status updates with an optimistic list write. Updates
 * of the same opportunity are serialized, so two quick drags can't race
 * their server round-trips. A failure never rolls back to a cached snapshot
 * (it can be stale when updates overlap) — the server list is refetched
 * instead. The record is gone when the server answers NOT_FOUND.
 */
const pendingUpdates = new Map<string, Promise<unknown>>();

function useOpportunityUpdate(onError: (message: string | null) => void) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: OpportunityUpdate) => {
      const previous = pendingUpdates.get(input.id) ?? Promise.resolve();
      const request = previous
        .catch(() => undefined)
        .then(async () => {
          const [error, updated] = await safe(
            client.crm.updateOpportunity({
              id: input.id,
              companyId: input.companyId,
              stageId: input.stageId,
              title: input.title,
              status: input.status,
              amount: input.amount,
              expectedCloseDate: input.expectedCloseDate,
              primaryContactId: input.primaryContactId,
              notes: input.notes,
              conversationId: input.conversationId,
            }),
          );
          if (!updated)
            throw error ?? new Error(t("couldnTSaveThisOpportunityTryAgain"));
          return updated;
        });
      pendingUpdates.set(input.id, request);
      try {
        return await request;
      } finally {
        if (pendingUpdates.get(input.id) === request) {
          pendingUpdates.delete(input.id);
        }
      }
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({
        queryKey: orpc.crm.listOpportunities.queryKey(),
      });
      queryClient.setQueryData<CrmOpportunityList>(
        orpc.crm.listOpportunities.queryKey(),
        (current) =>
          current
            ? {
                opportunities: current.opportunities.map((entry) =>
                  entry.id === input.id
                    ? {
                        ...entry,
                        companyId: input.companyId,
                        stageId: input.stageId,
                        stageName: input.stageName,
                        stagePosition: input.stagePosition,
                        title: input.title,
                        status: input.status,
                        amount: input.amount,
                        expectedCloseDate: input.expectedCloseDate,
                        primaryContactId: input.primaryContactId,
                        notes: input.notes,
                        conversationId: input.conversationId,
                      }
                    : entry,
                ),
              }
            : current,
      );
    },
    onSuccess: (updated) => {
      onError(null);
      queryClient.setQueryData<CrmOpportunityList>(
        orpc.crm.listOpportunities.queryKey(),
        (current) =>
          current
            ? {
                opportunities: current.opportunities.map((entry) =>
                  entry.id === updated.id ? updated : entry,
                ),
              }
            : current,
      );
    },
    onError: (error) => {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listOpportunities.queryKey(),
      });
      if (error instanceof CrmOpportunityNotFoundError) return;
      onError(crmErrorMessage(error, t("couldnTSaveThisOpportunityTryAgain")));
    },
  });
}

type DrawerState = { id: string; mode: "details" | "edit" } | null;

export function PipelineTab() {
  const t = useTranslations("crm");
  const { data: settings } = useSuspenseQuery(
    orpc.crm.getSettings.queryOptions(),
  );
  const {
    data: { opportunities },
  } = useSuspenseQuery(orpc.crm.listOpportunities.queryOptions());
  const {
    data: { companies },
  } = useSuspenseQuery(
    orpc.crm.listCompanies.queryOptions({ input: { filters: { groups: [] } } }),
  );
  const companyNames = useMemo(
    () => new Map(companies.map((company) => [company.id, company.name])),
    [companies],
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const update = useOpportunityUpdate(setActionError);

  const drawerOpportunity = drawer
    ? (opportunities.find((entry) => entry.id === drawer.id) ?? null)
    : null;

  const columns = useMemo(
    () =>
      settings.stages.map((stage) => ({
        stage,
        items: opportunities.filter(
          (opportunity) => opportunity.stageId === stage.id,
        ),
      })),
    [settings.stages, opportunities],
  );

  const openAmount = opportunities.reduce(
    (sum, opportunity) =>
      opportunity.status === "open" ? sum + (opportunity.amount ?? 0) : sum,
    0,
  );
  const wonAmount = opportunities.reduce(
    (sum, opportunity) =>
      opportunity.status === "won" ? sum + (opportunity.amount ?? 0) : sum,
    0,
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over) return;
    const opportunity = opportunities.find((entry) => entry.id === active.id);
    if (!opportunity) return;
    const targetStage = settings.stages.find((stage) => stage.id === over.id);
    if (!targetStage || targetStage.id === opportunity.stageId) return;
    update.mutate(
      updateFromRecord(opportunity, {
        stageId: targetStage.id,
        stageName: targetStage.name,
        stagePosition: targetStage.position,
      }),
    );
  }

  function handleStatusChange(
    opportunity: CrmOpportunity,
    status: CrmOpportunityStatus,
  ) {
    const stage = settings.stages.find(
      (stage) => stage.id === opportunity.stageId,
    );
    if (!stage) return;
    update.mutate(
      updateFromRecord(opportunity, {
        stageId: stage.id,
        stageName: stage.name,
        stagePosition: stage.position,
        status,
      }),
    );
  }

  const pendingDelete = pendingDeleteId
    ? (opportunities.find((entry) => entry.id === pendingDeleteId) ?? null)
    : null;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <dl
          aria-label={t("pipelineTotals")}
          className="grid w-full max-w-96 grid-cols-2 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-foreground/10"
        >
          <div className="bg-card px-4 py-3.5">
            <dt className="text-xs text-muted-foreground">{t("pipeline")}</dt>
            <dd className="mt-1 truncate text-xl font-semibold tabular-nums">
              {formatMoney(openAmount, settings.currency)}
            </dd>
          </div>
          <div className="bg-card px-4 py-3.5">
            <dt className="text-xs text-muted-foreground">{t("won")}</dt>
            <dd className="mt-1 truncate text-xl font-semibold tabular-nums">
              {formatMoney(wonAmount, settings.currency)}
            </dd>
          </div>
        </dl>
        <Button type="button" onClick={() => setCreateOpen(true)}>
          <PlusIcon data-icon="inline-start" aria-hidden />

          {t("newOpportunity")}
        </Button>
      </div>
      {actionError ? (
        <p role="alert" className="text-sm text-destructive">
          {actionError}
        </p>
      ) : null}
      {opportunities.length === 0 ? (
        <Empty className="rounded-xl border py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SquareKanbanIcon />
            </EmptyMedia>
            <EmptyTitle>{t("noOpportunitiesYet")}</EmptyTitle>
            <EmptyDescription>
              {t("addTheDealsYouReWorkingOnAndDragThemAcrossYourPipelineSt")}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <PlusIcon data-icon="inline-start" aria-hidden />

              {t("newOpportunity")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : null}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <div className="flex min-w-max gap-4">
            {columns.map(({ stage, items }) => (
              <PipelineColumn key={stage.id} stage={stage} items={items}>
                {items.map((opportunity) => (
                  <OpportunityCard
                    key={opportunity.id}
                    opportunity={opportunity}
                    companyName={
                      opportunity.companyId
                        ? (companyNames.get(opportunity.companyId) ??
                          t("company"))
                        : t("company")
                    }
                    currency={settings.currency}
                    onOpen={() =>
                      setDrawer({ id: opportunity.id, mode: "details" })
                    }
                    onStatusChange={(status) =>
                      handleStatusChange(opportunity, status)
                    }
                    onEdit={() =>
                      setDrawer({ id: opportunity.id, mode: "edit" })
                    }
                    onDelete={() => setPendingDeleteId(opportunity.id)}
                  />
                ))}
              </PipelineColumn>
            ))}
          </div>
        </div>
      </DndContext>
      <OpportunityDrawer
        key={drawer ? `${drawer.id}:${drawer.mode}` : "closed"}
        opportunity={drawerOpportunity}
        open={drawer !== null}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        startEditing={drawer?.mode === "edit"}
      />
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("newOpportunity")}</DialogTitle>
            <DialogDescription>
              {t("trackADealYouReWorkingOnInYourPipeline")}
            </DialogDescription>
          </DialogHeader>
          <OpportunityForm
            defaultStageId={settings.stages[0]?.id}
            onSaved={() => setCreateOpen(false)}
            onCancel={() => setCreateOpen(false)}
          />
        </DialogContent>
      </Dialog>
      {pendingDelete ? (
        <DeleteOpportunityDialog
          key={pendingDelete.id}
          opportunity={pendingDelete}
          onDeleted={() => setPendingDeleteId(null)}
        />
      ) : null}
    </div>
  );
}

function PipelineColumn({
  stage,
  items,
  children,
}: {
  stage: CrmSettings["stages"][number];
  items: CrmOpportunity[];
  children: React.ReactNode;
}) {
  const t = useTranslations("crm");
  const { isOver, setNodeRef } = useDroppable({ id: stage.id });
  return (
    <section
      ref={setNodeRef}
      aria-label={t("stageTmpl", { name: stage.name })}
      className={cn(
        "flex w-72 shrink-0 flex-col rounded-xl bg-muted/40 ring-1 ring-foreground/10 transition-shadow duration-200 motion-reduce:transition-none",
        isOver && "ring-2 ring-primary/50",
      )}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 px-3 py-2.5">
        <h3 className="truncate text-sm font-semibold tracking-[-0.01em]">
          {stage.name}
        </h3>
        <Badge variant="outline" className="tabular-nums">
          {items.length}
        </Badge>
      </header>
      <div className="flex min-h-28 flex-1 flex-col gap-2 px-3 pb-3">
        {items.length === 0 ? (
          <p className="flex flex-1 items-center justify-center rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
            {t("dropOpportunitiesHere")}
          </p>
        ) : null}
        {children}
      </div>
    </section>
  );
}

function OpportunityCard({
  opportunity,
  companyName,
  currency,
  onOpen,
  onStatusChange,
  onEdit,
  onDelete,
}: {
  opportunity: CrmOpportunity;
  companyName: string;
  currency: string;
  onOpen: () => void;
  onStatusChange: (status: CrmOpportunityStatus) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("crm");
  const { attributes, isDragging, listeners, setNodeRef, transform } =
    useDraggable({ id: opportunity.id });
  const settled = opportunity.status !== "open";

  return (
    <article
      ref={setNodeRef}
      style={
        transform
          ? {
              transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
            }
          : undefined
      }
      {...listeners}
      {...attributes}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("button, a")) return;
        onOpen();
      }}
      className={cn(
        "group cursor-grab touch-none rounded-lg bg-card p-3 text-start ring-1 ring-foreground/10 transition-[box-shadow,opacity] duration-200 ease-out hover:ring-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing motion-reduce:transition-none",
        isDragging && "shadow-soft ring-primary/40",
        settled && !isDragging && "opacity-60",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4
            className={cn(
              "truncate text-sm font-medium tracking-[-0.01em]",
              settled && "text-muted-foreground",
            )}
          >
            {opportunity.title}
          </h4>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {companyName}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <IconButton
                label={t("actionsForTmpl2", { name: opportunity.title })}
                variant="ghost"
                size="icon-sm"
                className="-me-1 -mt-1 shrink-0"
              />
            }
          >
            <EllipsisVerticalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={4}>
            {opportunity.status !== "won" ? (
              <DropdownMenuItem onClick={() => onStatusChange("won")}>
                <CheckIcon />

                {t("markWon")}
              </DropdownMenuItem>
            ) : null}
            {opportunity.status !== "lost" ? (
              <DropdownMenuItem onClick={() => onStatusChange("lost")}>
                <XIcon />

                {t("markLost")}
              </DropdownMenuItem>
            ) : null}
            {settled ? (
              <DropdownMenuItem onClick={() => onStatusChange("open")}>
                <RotateCcwIcon />

                {t("backToOpen")}
              </DropdownMenuItem>
            ) : null}
            {opportunity.status !== "open" ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem onClick={onEdit}>
              <PencilIcon />

              {t("edit")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onDelete} variant="destructive">
              <Trash2Icon />

              {t("delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-sm font-medium tabular-nums">
          {opportunity.amount === undefined || opportunity.amount === null
            ? null
            : formatMoney(opportunity.amount, currency)}
        </span>
        {settled ? (
          <Badge variant={opportunity.status === "lost" ? "ghost" : "outline"}>
            {opportunity.status === "won" ? t("won") : t("lost")}
          </Badge>
        ) : opportunity.expectedCloseDate ? (
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatDate(opportunity.expectedCloseDate)}
          </span>
        ) : null}
      </div>
    </article>
  );
}
