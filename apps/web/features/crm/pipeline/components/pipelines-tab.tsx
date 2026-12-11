"use client";
import {
  LoadingRegion,
  SkeletonRows,
} from "@/components/loading/loading-layouts";
import { useTranslations } from "next-intl";

import { client, orpc } from "@/lib/orpc/client";
import { crmOpportunityPipelineRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  EllipsisVerticalIcon,
  GripVerticalIcon,
  Link2Icon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  ShieldIcon,
  Trash2Icon,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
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
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/ui/table";
import {
  type CrmPipeline,
  type SaveCrmPipelineInput,
} from "@systemcraft/shared";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";
import { TablePagination } from "@/components/ui/table-kit/pagination";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { PipelinePermissionsPanel } from "./pipeline-permissions-panel";

type PipelinesData = { pipelines: CrmPipeline[] };

function useSetPipelines() {
  const queryClient = useQueryClient();
  return (update: (current: CrmPipeline[]) => CrmPipeline[]) => {
    queryClient.setQueryData<PipelinesData>(
      orpc.crm.listPipelines.queryKey(),
      (current) =>
        current ? { pipelines: update(current.pipelines) } : current,
    );
  };
}

export default function PipelinesTab() {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const setPipelines = useSetPipelines();
  const cols = useTableColumns("crm-pipelines", [
    { id: "reorder", label: t("reorder"), locked: true },
    { id: "position", label: "#" },
    { id: "pipelineName", label: t("pipelineName"), locked: true },
    { id: "totalStages", label: t("totalStages") },
    { id: "updatedOn", label: t("updatedOn") },
    { id: "actions", label: t("actions"), locked: true },
  ]);
  const pipelinesQuery = useQuery(orpc.crm.listPipelines.queryOptions());
  const pipelines = useMemo(
    () => pipelinesQuery.data?.pipelines ?? [],
    [pipelinesQuery.data],
  );

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<CrmPipeline | null>(null);
  const [permissionsId, setPermissionsId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CrmPipeline | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term
      ? pipelines.filter((pipeline) =>
          pipeline.name.toLowerCase().includes(term),
        )
      : pipelines;
  }, [pipelines, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  function resetPage() {
    setPage(1);
  }

  const reorder = useMutation({
    mutationFn: async (ids: string[]) => {
      const [error, updated] = await safe(client.crm.reorderPipelines({ ids }));
      if (!updated)
        throw error ?? new Error(t("couldnTSaveThisPipelineTryAgain"));
      return updated;
    },
    onMutate: async (ids) => {
      await queryClient.cancelQueries({
        queryKey: orpc.crm.listPipelines.queryKey(),
      });
      setPipelines((current) => {
        const byId = new Map(
          current.map((pipeline) => [pipeline.id, pipeline]),
        );
        return ids
          .map((id, position) => {
            const pipeline = byId.get(id);
            return pipeline ? { ...pipeline, position } : undefined;
          })
          .filter(
            (pipeline): pipeline is CrmPipeline => pipeline !== undefined,
          );
      });
    },
    onSuccess: (updated) => {
      setPipelines(() => updated.pipelines);
      setActionError(null);
    },
    onError: (error) => {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listPipelines.queryKey(),
      });
      setActionError(crmErrorMessage(error, t("couldnTReorderPipelines")));
    },
  });

  const duplicate = useMutation({
    mutationFn: async (input: SaveCrmPipelineInput) => {
      const [error, created] = await safe(client.crm.createPipeline(input));
      if (!created)
        throw error ?? new Error(t("couldnTSaveThisPipelineTryAgain"));
      return created;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listPipelines.queryKey(),
      });
      setActionError(null);
      setNotice(t("pipelineDuplicated"));
    },
    onError: (error) =>
      setActionError(
        crmErrorMessage(error, t("couldnTSaveThisPipelineTryAgain")),
      ),
  });

  function moveTo(index: number, target: number) {
    if (index === target || target < 0 || target >= pipelines.length) return;
    const ids = pipelines.map((pipeline) => pipeline.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    reorder.mutate(ids);
  }

  function handleDrop(targetId: string) {
    const targetIndex = pipelines.findIndex(
      (pipeline) => pipeline.id === targetId,
    );
    const sourceIndex = pipelines.findIndex(
      (pipeline) => pipeline.id === draggingId,
    );
    setDraggingId(null);
    setDragOverId(null);
    if (sourceIndex < 0 || targetIndex < 0) return;
    moveTo(sourceIndex, targetIndex);
  }

  function handleDuplicate(pipeline: CrmPipeline) {
    const input: SaveCrmPipelineInput = {
      name: t("copy", { name: pipeline.name }).slice(0, 120),
      useOpportunityLevelProbability: pipeline.useOpportunityLevelProbability,
      displayColors: pipeline.displayColors,
      stages: pipeline.stages.map((stage, position) => ({
        name: stage.name,
        position,
        probability: stage.probability,
        showInFunnelChart: stage.showInFunnelChart,
        showInStageDistribution: stage.showInStageDistribution,
      })),
    };
    duplicate.mutate(input);
  }

  async function copyLink(pipeline: CrmPipeline) {
    const url = new URL(
      crmOpportunityPipelineRoute(pipeline.id),
      window.location.origin,
    ).toString();
    try {
      await navigator.clipboard.writeText(url);
      setNotice(t("linkCopied"));
      setActionError(null);
    } catch {
      setActionError(t("couldnTCopyTheLinkCopyItFromTheAddressBarInstead"));
    }
  }

  const targetStages = deleting
    ? pipelines
        .filter((pipeline) => pipeline.id !== deleting.id)
        .flatMap((pipeline) =>
          pipeline.stages.map((stage) => ({
            id: stage.id,
            label: `${pipeline.name} · ${stage.name}`,
          })),
        )
    : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {t("thePipelinesYourOpportunitiesMoveThroughInDisplayOrder")}
        </p>
        <Button type="button" onClick={() => setCreateOpen(true)}>
          <PlusIcon data-icon="inline-start" aria-hidden />

          {t("createPipeline")}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <SearchIcon
            className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              resetPage();
            }}
            placeholder={t("searchPipelines")}
            aria-label={t("searchPipelines")}
            className="ps-8"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {filtered.length} {filtered.length === 1 ? "pipeline" : "pipelines"}
        </p>
        <ManageFieldsButton manager={cols.managerProps} className="ms-auto" />
      </div>

      {actionError ? (
        <p role="alert" className="text-sm text-destructive">
          {actionError}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-xl border bg-background">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12">
                  <span className="sr-only">{t("reorder")}</span>
                </TableHead>
                {cols.isVisible("position") && (
                  <TableHead className="w-10">#</TableHead>
                )}
                <TableHead>{t("pipelineName")}</TableHead>
                {cols.isVisible("totalStages") && (
                  <TableHead className="w-28">{t("totalStages")}</TableHead>
                )}
                {cols.isVisible("updatedOn") && (
                  <TableHead className="w-36">{t("updatedOn")}</TableHead>
                )}
                <TableHead className="w-16 text-end">{t("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pipelinesQuery.isPending ? (
                <TableRow>
                  <TableCell
                    colSpan={cols.visibleIds.length}
                    className="h-24 text-center text-sm text-muted-foreground"
                  >
                    <LoadingRegion label={t("loadingPipelines")}>
                      <SkeletonRows rows={3} />
                    </LoadingRegion>
                  </TableCell>
                </TableRow>
              ) : visible.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={cols.visibleIds.length}
                    className="h-32 text-center text-sm text-muted-foreground"
                  >
                    {search
                      ? t("noPipelinesMatchYourSearch")
                      : t("noPipelinesYetCreateOneToGetStarted")}
                  </TableCell>
                </TableRow>
              ) : (
                visible.map((pipeline) => {
                  const index = pipelines.findIndex(
                    (entry) => entry.id === pipeline.id,
                  );
                  return (
                    <TableRow
                      key={pipeline.id}
                      className={cn(
                        dragOverId === pipeline.id &&
                          draggingId !== pipeline.id &&
                          "bg-muted/60",
                        draggingId === pipeline.id && "opacity-50",
                      )}
                      onDragOver={(event) => {
                        event.preventDefault();
                        setDragOverId(pipeline.id);
                      }}
                      onDragLeave={() =>
                        setDragOverId((current) =>
                          current === pipeline.id ? null : current,
                        )
                      }
                      onDrop={(event) => {
                        event.preventDefault();
                        handleDrop(pipeline.id);
                      }}
                    >
                      <TableCell>
                        <button
                          type="button"
                          draggable
                          onDragStart={() => setDraggingId(pipeline.id)}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDragOverId(null);
                          }}
                          onKeyDown={(event) => {
                            const target =
                              event.key === "ArrowUp"
                                ? index - 1
                                : event.key === "ArrowDown"
                                  ? index + 1
                                  : -1;
                            if (target < 0 || target >= pipelines.length)
                              return;
                            event.preventDefault();
                            moveTo(index, target);
                          }}
                          className="inline-flex cursor-grab touch-none rounded p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing"
                          aria-label={t("dragToReorder", {
                            name: pipeline.name,
                          })}
                        >
                          <GripVerticalIcon className="size-4" aria-hidden />
                        </button>
                      </TableCell>
                      {cols.isVisible("position") && (
                        <TableCell className="text-muted-foreground tabular-nums">
                          {index + 1}
                        </TableCell>
                      )}
                      <TableCell>
                        <span className="flex items-center gap-2 font-medium">
                          {pipeline.displayColors !== "none" ? (
                            <span
                              className={cn(
                                "size-2.5 shrink-0 rounded-full bg-primary",
                                pipeline.displayColors === "tint" &&
                                  "ring-4 ring-primary/15",
                              )}
                              aria-hidden
                            />
                          ) : null}
                          <span className="truncate">{pipeline.name}</span>
                        </span>
                      </TableCell>
                      {cols.isVisible("totalStages") && (
                        <TableCell className="text-muted-foreground tabular-nums">
                          {pipeline.stages.length}
                        </TableCell>
                      )}
                      {cols.isVisible("updatedOn") && (
                        <TableCell className="text-sm text-muted-foreground">
                          {formatDate(pipeline.updatedAt)}
                        </TableCell>
                      )}
                      <TableCell className="text-end">
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <IconButton
                                label={t("actionsForTmpl2", {
                                  name: pipeline.name,
                                })}
                                variant="ghost"
                                size="icon-sm"
                              />
                            }
                          >
                            <EllipsisVerticalIcon />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" sideOffset={4}>
                            <DropdownMenuItem
                              onClick={() => setEditing(pipeline)}
                            >
                              <PencilIcon />

                              {t("edit")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => handleDuplicate(pipeline)}
                            >
                              <CopyIcon />

                              {t("duplicate")}
                            </DropdownMenuItem>
                            <Tooltip>
                              <TooltipTrigger render={<div />}>
                                <DropdownMenuItem disabled>
                                  <CopyIcon />

                                  {t("copyToSubaccounts")}
                                </DropdownMenuItem>
                              </TooltipTrigger>
                              <TooltipContent side="left">
                                {t(
                                  "thisWorkspaceHasOneAccountCopyingPipelinesToSubaccountsN",
                                )}
                              </TooltipContent>
                            </Tooltip>
                            <DropdownMenuItem
                              onClick={() => setPermissionsId(pipeline.id)}
                            >
                              <ShieldIcon />

                              {t("managePermissions")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => void copyLink(pipeline)}
                            >
                              <Link2Icon />

                              {t("copyLink")}
                            </DropdownMenuItem>
                            <DropdownMenuSub>
                              <DropdownMenuSubTrigger>
                                <ArrowUpIcon />

                                {t("moveToPosition")}
                              </DropdownMenuSubTrigger>
                              <DropdownMenuSubContent>
                                <DropdownMenuRadioGroup
                                  value={String(index + 1)}
                                  onValueChange={(value) =>
                                    moveTo(index, Number(value) - 1)
                                  }
                                >
                                  {pipelines.map((entry, position) => (
                                    <DropdownMenuRadioItem
                                      key={entry.id}
                                      value={String(position + 1)}
                                    >
                                      Position {position + 1}
                                    </DropdownMenuRadioItem>
                                  ))}
                                </DropdownMenuRadioGroup>
                              </DropdownMenuSubContent>
                            </DropdownMenuSub>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => setDeleting(pipeline)}
                            >
                              <Trash2Icon />

                              {t("delete")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
        <div className="border-t px-4 py-3">
          <TablePagination
            page={safePage}
            pageCount={pageCount}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setPageSize(size);
              resetPage();
            }}
          />
        </div>
      </div>

      <PipelineFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        pipeline={null}
      />
      {editing ? (
        <PipelineFormDialog
          key={editing.id}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
          pipeline={editing}
        />
      ) : null}

      <Dialog
        open={permissionsId !== null}
        onOpenChange={(open) => {
          if (!open) setPermissionsId(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("pipelinePermissions")}</DialogTitle>
            <DialogDescription>
              {t("whoCanWorkWithThisPipelineAndItsOpportunities")}
            </DialogDescription>
          </DialogHeader>
          {permissionsId ? (
            <PipelinePermissionsPanel pipelineId={permissionsId} />
          ) : null}
        </DialogContent>
      </Dialog>

      {deleting ? (
        <DeletePipelineDialog
          pipeline={deleting}
          targetStages={targetStages}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}

type StageDraft = {
  key: string;
  id?: string;
  name: string;
  probability: number;
  showInFunnelChart: boolean;
  showInStageDistribution: boolean;
};

const displayColorLabels = (t: (key: string) => string) => ({
  none: t("defaultNoColor"),
  dot: t("coloredDot"),
  tint: t("backgroundTint"),
});

function draftFromPipeline(pipeline: CrmPipeline | null): StageDraft[] {
  if (!pipeline) {
    return [
      {
        key: crypto.randomUUID(),
        name: "",
        probability: 0,
        showInFunnelChart: true,
        showInStageDistribution: true,
      },
    ];
  }
  return pipeline.stages.map((stage) => ({
    key: stage.id,
    id: stage.id,
    name: stage.name,
    probability: stage.probability,
    showInFunnelChart: stage.showInFunnelChart,
    showInStageDistribution: stage.showInStageDistribution,
  }));
}

function PipelineFormDialog({
  open,
  onOpenChange,
  pipeline,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pipeline: CrmPipeline | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <PipelineForm
          key={pipeline?.id ?? "new"}
          pipeline={pipeline}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Dialog>
  );
}

function PipelineForm({
  pipeline,
  onClose,
}: {
  pipeline: CrmPipeline | null;
  onClose: () => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const setPipelines = useSetPipelines();
  const [name, setName] = useState(pipeline?.name ?? "");
  const [useProbability, setUseProbability] = useState(
    pipeline?.useOpportunityLevelProbability ?? false,
  );
  const [displayColors, setDisplayColors] = useState<
    SaveCrmPipelineInput["displayColors"]
  >(pipeline?.displayColors ?? "none");
  const [stages, setStages] = useState<StageDraft[]>(() =>
    draftFromPipeline(pipeline),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateStage(key: string, patch: Partial<StageDraft>) {
    setStages((current) =>
      current.map((stage) =>
        stage.key === key ? { ...stage, ...patch } : stage,
      ),
    );
  }

  function moveStage(index: number, target: number) {
    setStages((current) => {
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  async function save() {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t("giveThePipelineAName"));
      return;
    }
    if (stages.some((stage) => !stage.name.trim())) {
      setError(t("giveEveryStageAName"));
      return;
    }
    const input: SaveCrmPipelineInput = {
      name: trimmedName,
      useOpportunityLevelProbability: useProbability,
      displayColors,
      stages: stages.map((stage, position) => ({
        ...(stage.id ? { id: stage.id } : {}),
        name: stage.name.trim(),
        position,
        probability: stage.probability,
        showInFunnelChart: stage.showInFunnelChart,
        showInStageDistribution: stage.showInStageDistribution,
      })),
    };
    setSaving(true);
    setError(null);
    const [failure, saved] = pipeline
      ? await safe(client.crm.updatePipeline({ id: pipeline.id, ...input }))
      : await safe(client.crm.createPipeline(input));
    setSaving(false);
    if (!saved) {
      setError(crmErrorMessage(failure, t("couldnTSaveThisPipelineTryAgain")));
      return;
    }
    if (pipeline) {
      setPipelines((current) =>
        current.map((entry) => (entry.id === saved.id ? saved : entry)),
      );
    } else {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listPipelines.queryKey(),
      });
    }
    onClose();
  }

  return (
    <DialogContent className="max-h-[90vh] sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>
          {pipeline ? t("editPipeline") : t("createPipeline")}
        </DialogTitle>
        <DialogDescription>
          {t("setTheNameColorsAndStagesStageOrderIsTheOrderOpportuniti")}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-5 overflow-y-auto pe-1">
        <Field>
          <FieldLabel htmlFor="pipeline-name">{t("pipelineName")}</FieldLabel>
          <Input
            id="pipeline-name"
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("salesPipeline")}
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/40 p-3">
          <div>
            <p className="text-sm font-medium">
              {t("useOpportunityLevelProbability")}
            </p>
            <FieldDescription>
              {t("useEachOpportunitySOwnProbabilityInsteadOfTheStageProbab")}
            </FieldDescription>
          </div>
          <Switch
            checked={useProbability}
            onCheckedChange={setUseProbability}
            aria-label={t("useOpportunityLevelProbability")}
          />
        </div>

        <Field>
          <FieldLabel htmlFor="pipeline-colors">
            {t("displayColors")}
          </FieldLabel>
          <Select
            value={displayColors}
            onValueChange={(value) => {
              if (value === "none" || value === "dot" || value === "tint") {
                setDisplayColors(value);
              }
            }}
          >
            <SelectTrigger id="pipeline-colors" className="w-full">
              <SelectValue>
                {(value: unknown) =>
                  displayColorLabels(t)[
                    value as SaveCrmPipelineInput["displayColors"]
                  ] ?? String(value ?? "")
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(
                Object.keys(
                  displayColorLabels(t),
                ) as SaveCrmPipelineInput["displayColors"][]
              ).map((option) => (
                <SelectItem key={option} value={option}>
                  {displayColorLabels(t)[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>
            {t("howThisPipelineIsMarkedInListsAndReports")}
          </FieldDescription>
        </Field>

        <div className="flex flex-col gap-2">
          <FieldLabel>{t("stages")}</FieldLabel>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-20">{t("order")}</TableHead>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead className="w-28">{t("funnelChart")}</TableHead>
                  <TableHead className="w-36">
                    {t("stageDistribution")}
                  </TableHead>
                  <TableHead className="w-28">
                    {t("probability1gg4j")}
                  </TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">{t("remove")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stages.map((stage, index) => (
                  <TableRow key={stage.key} className="hover:bg-transparent">
                    <TableCell>
                      <span className="flex items-center">
                        <IconButton
                          label={t("moveStageUp", { position: index + 1 })}
                          variant="ghost"
                          size="icon-xs"
                          disabled={index === 0}
                          onClick={() => moveStage(index, index - 1)}
                        >
                          <ArrowUpIcon aria-hidden />
                        </IconButton>
                        <IconButton
                          label={t("moveStageDown", { position: index + 1 })}
                          variant="ghost"
                          size="icon-xs"
                          disabled={index === stages.length - 1}
                          onClick={() => moveStage(index, index + 1)}
                        >
                          <ArrowDownIcon aria-hidden />
                        </IconButton>
                      </span>
                    </TableCell>
                    <TableCell>
                      <Input
                        value={stage.name}
                        maxLength={80}
                        aria-label={t("stageNameTmpl", { position: index + 1 })}
                        placeholder={t("stageName")}
                        onChange={(event) =>
                          updateStage(stage.key, { name: event.target.value })
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Checkbox
                        checked={stage.showInFunnelChart}
                        onCheckedChange={(checked) =>
                          updateStage(stage.key, { showInFunnelChart: checked })
                        }
                        aria-label={t("showStageInFunnelChart", {
                          position: index + 1,
                        })}
                      />
                    </TableCell>
                    <TableCell>
                      <Checkbox
                        checked={stage.showInStageDistribution}
                        onCheckedChange={(checked) =>
                          updateStage(stage.key, {
                            showInStageDistribution: checked,
                          })
                        }
                        aria-label={t("showStageInStageDistribution", {
                          position: index + 1,
                        })}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={stage.probability}
                        aria-label={t("stageProbability", {
                          position: index + 1,
                        })}
                        className="w-20"
                        onChange={(event) => {
                          const parsed = Number(event.target.value);
                          const probability = Number.isFinite(parsed)
                            ? Math.min(100, Math.max(0, Math.floor(parsed)))
                            : 0;
                          updateStage(stage.key, { probability });
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <IconButton
                        label={t("removeStage", { position: index + 1 })}
                        variant="ghost"
                        size="icon-xs"
                        disabled={stages.length === 1}
                        onClick={() =>
                          setStages((current) =>
                            current.filter((entry) => entry.key !== stage.key),
                          )
                        }
                      >
                        <Trash2Icon aria-hidden />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setStages((current) => [
                  ...current,
                  {
                    key: crypto.randomUUID(),
                    name: "",
                    probability: 0,
                    showInFunnelChart: true,
                    showInStageDistribution: true,
                  },
                ])
              }
            >
              <PlusIcon data-icon="inline-start" aria-hidden />

              {t("addStage")}
            </Button>
          </div>
        </div>

        {error ? <FieldError errors={[{ message: error }]} /> : null}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button type="button" onClick={() => void save()} disabled={saving}>
          {saving ? (
            <Loader2Icon
              className="animate-spin"
              data-icon="inline-start"
              aria-hidden
            />
          ) : null}
          {pipeline ? t("saveChanges") : t("createPipeline")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function DeletePipelineDialog({
  pipeline,
  targetStages,
  onClose,
}: {
  pipeline: CrmPipeline;
  targetStages: { id: string; label: string }[];
  onClose: () => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const setPipelines = useSetPipelines();
  const [stageId, setStageId] = useState<string | undefined>(
    targetStages[0]?.id,
  );
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setDeleting(true);
    setError(null);
    const [failure, result] = await safe(
      client.crm.deletePipeline({
        id: pipeline.id,
        ...(stageId ? { moveOpportunitiesToStageId: stageId } : {}),
      }),
    );
    setDeleting(false);
    if (!result) {
      setError(crmErrorMessage(failure, t("couldnTDeleteThisPipeline")));
      return;
    }
    setPipelines((current) =>
      current.filter((entry) => entry.id !== pipeline.id),
    );
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listPipelines.queryKey(),
    });
    onClose();
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("delete")} {pipeline.name}?
          </DialogTitle>
          <DialogDescription>
            {t("thisRemovesThePipelineAndItsStagesOpportunitiesInItNeedA")}
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="delete-target-stage">
            {t("moveOpportunitiesTo")}
          </FieldLabel>
          {targetStages.length > 0 ? (
            <Select
              value={stageId}
              onValueChange={(value) => setStageId(value ?? undefined)}
            >
              <SelectTrigger id="delete-target-stage" className="w-full">
                <SelectValue>
                  {(value: unknown) =>
                    targetStages.find((stage) => stage.id === value)?.label ??
                    ""
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {targetStages.map((stage) => (
                  <SelectItem key={stage.id} value={stage.id}>
                    {stage.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <FieldDescription>
              {t("thereAreNoStagesInAnotherPipelineToMoveOpportunitiesToAd")}
            </FieldDescription>
          )}
        </Field>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void remove()}
            disabled={deleting || targetStages.length === 0}
          >
            {deleting ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : (
              <Trash2Icon data-icon="inline-start" aria-hidden />
            )}
            Delete pipeline
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
