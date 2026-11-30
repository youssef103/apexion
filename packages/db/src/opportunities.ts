import { and } from "@prisma/orm-postgres/orm-client";
import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { Temporal } from "temporal-polyfill";
import { getDb, type Tx } from "./client";
import { recordAuditEvent } from "./audit";
import { asVarchar, asVarcharOrNull } from "./varchar";
import {
  isForeignKeyViolation,
  isUniqueViolation,
  MemberNotFoundError,
  StageNotFoundError,
  TagNotFoundError,
} from "./errors";

export class PipelineNotFoundError extends Error {
  constructor() {
    super("This pipeline doesn't exist in this workspace.");
    this.name = "PipelineNotFoundError";
  }
}

export class PipelineInUseError extends Error {
  constructor(
    message = "This pipeline still has opportunities.",
    readonly opportunityCount = 0,
  ) {
    super(message);
    this.name = "PipelineInUseError";
  }
}

// ---------------------------------------------------------------------------
// Records

export type CrmStageConfigRecord = {
  id: string;
  name: string;
  position: number;
  probability: number;
  showInFunnelChart: boolean;
  showInStageDistribution: boolean;
};

export type CrmPipelineRecord = {
  id: string;
  workspaceId: string;
  name: string;
  position: number;
  useOpportunityLevelProbability: boolean;
  displayColors: "none" | "dot" | "tint";
  stages: CrmStageConfigRecord[];
  createdAt: string;
  updatedAt: string;
};

export type CrmPipelineStageSave = {
  id?: string;
  name: string;
  position: number;
  probability: number;
  showInFunnelChart: boolean;
  showInStageDistribution: boolean;
};

export type CrmPipelineSave = {
  name: string;
  useOpportunityLevelProbability: boolean;
  displayColors: "none" | "dot" | "tint";
  stages: readonly CrmPipelineStageSave[];
};

export type SmartListFilters = {
  groups: {
    op: "and";
    conditions: {
      field: string;
      operator: "is" | "is_not" | "is_empty" | "is_not_empty" | "is_any_of";
      values: string[];
    }[];
  }[];
};
export type SmartListSort = {
  field: string;
  direction: "asc" | "desc";
} | null;

export type CrmOpportunitySmartListRecord = {
  id: string;
  workspaceId: string;
  name: string;
  viewType: "list" | "board";
  filters: SmartListFilters;
  sort: SmartListSort;
  columns: string[];
  pipelineIds: string[];
  isDefault: boolean;
  sharedWithAll: boolean;
  shares: { memberId: string; access: "view" | "edit" }[];
  position: number;
  createdAt: string;
  updatedAt: string;
};

export type CrmOpportunitySmartListSave = {
  name: string;
  viewType: "list" | "board";
  filters: SmartListFilters;
  sort?: SmartListSort;
  columns: readonly string[];
  pipelineIds: readonly string[];
  isDefault: boolean;
  sharedWithAll: boolean;
  shares: readonly { memberId: string; access: "view" | "edit" }[];
};

export type CrmPipelinePermissionRecord = {
  pipelineId: string;
  memberId: string;
  access: "view" | "edit" | "manage";
};

export type CrmBulkJobAction =
  | "update_stage"
  | "update_status"
  | "update_owner"
  | "delete"
  | "add_tag"
  | "remove_tag";
export type CrmBulkJobStatus = "queued" | "running" | "completed" | "failed";

export type CrmBulkJobRecord = {
  id: string;
  workspaceId: string;
  action: CrmBulkJobAction;
  status: CrmBulkJobStatus;
  revision: number;
  targetIds: string[];
  payload: Record<string, unknown> | null;
  total: number;
  processed: number;
  succeeded: number;
  failed: number;
  error: string | null;
  actorId: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
};

export type CrmBulkJobResultRecord = {
  targetId: string;
  success: boolean;
  message: string | null;
};

export type CrmForecastInput = {
  pipelineId?: string;
  from?: string;
  to?: string;
};

export type CrmRiskSettings = {
  highSlips: number;
  highDays: number;
  mediumSlips: number;
  mediumDays: number;
};

type Timestamp = { toString(): string };

// ---------------------------------------------------------------------------
// Row mappers

const pipelineFields = [
  "id",
  "workspaceId",
  "name",
  "position",
  "useOpportunityLevelProbability",
  "displayColors",
  "createdAt",
  "updatedAt",
] as const;
const stageFields = [
  "id",
  "name",
  "position",
  "probability",
  "showInFunnelChart",
  "showInStageDistribution",
] as const;

type PipelineRow = {
  id: string;
  workspaceId: string;
  name: string;
  position: number;
  useOpportunityLevelProbability: boolean;
  displayColors: "none" | "dot" | "tint";
  createdAt: Timestamp;
  updatedAt: Timestamp;
  stages: readonly {
    id: string;
    name: string;
    position: number;
    probability: number;
    showInFunnelChart: boolean;
    showInStageDistribution: boolean;
  }[];
};

function toPipelineRecord(row: PipelineRow): CrmPipelineRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    position: row.position,
    useOpportunityLevelProbability: row.useOpportunityLevelProbability,
    displayColors: row.displayColors,
    stages: row.stages.map((stage) => ({
      id: stage.id,
      name: stage.name,
      position: stage.position,
      probability: stage.probability,
      showInFunnelChart: stage.showInFunnelChart,
      showInStageDistribution: stage.showInStageDistribution,
    })),
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

const smartListFields = [
  "id",
  "workspaceId",
  "name",
  "viewType",
  "filters",
  "sort",
  "columns",
  "pipelineIds",
  "isDefault",
  "sharedWithAll",
  "position",
  "createdAt",
  "updatedAt",
] as const;

type SmartListRow = {
  id: string;
  workspaceId: string;
  name: string;
  viewType: "list" | "board";
  filters: unknown;
  sort: unknown;
  columns: readonly string[];
  pipelineIds: readonly string[];
  isDefault: boolean;
  sharedWithAll: boolean;
  position: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  shares: readonly { memberId: string; access: string }[];
};

function toSmartListRecord(row: SmartListRow): CrmOpportunitySmartListRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    viewType: row.viewType,
    filters: row.filters as SmartListFilters,
    sort: (row.sort ?? null) as SmartListSort,
    columns: [...row.columns],
    pipelineIds: [...row.pipelineIds],
    isDefault: row.isDefault,
    sharedWithAll: row.sharedWithAll,
    shares: row.shares.map((share) => ({
      memberId: share.memberId,
      access: share.access === "edit" ? "edit" : "view",
    })),
    position: row.position,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

const bulkJobFields = [
  "id",
  "workspaceId",
  "action",
  "status",
  "revision",
  "targetIds",
  "payload",
  "total",
  "processed",
  "succeeded",
  "failed",
  "error",
  "actorId",
  "createdAt",
  "startedAt",
  "completedAt",
] as const;

type BulkJobRow = {
  id: string;
  workspaceId: string;
  action: CrmBulkJobAction;
  status: CrmBulkJobStatus;
  revision: number;
  targetIds: readonly string[];
  payload: unknown;
  total: number;
  processed: number;
  succeeded: number;
  failed: number;
  error: string | null;
  actorId: string | null;
  createdAt: Timestamp;
  startedAt: Timestamp | null;
  completedAt: Timestamp | null;
};

function toBulkJobRecord(row: BulkJobRow): CrmBulkJobRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    action: row.action,
    status: row.status,
    revision: row.revision,
    targetIds: [...row.targetIds],
    payload: (row.payload ?? null) as Record<string, unknown> | null,
    total: row.total,
    processed: row.processed,
    succeeded: row.succeeded,
    failed: row.failed,
    error: row.error,
    actorId: row.actorId,
    createdAt: row.createdAt.toString(),
    startedAt: row.startedAt ? row.startedAt.toString() : null,
    completedAt: row.completedAt ? row.completedAt.toString() : null,
  };
}

function asInstant(value: string | null): Temporal.Instant | null {
  return value === null ? null : Temporal.Instant.from(value);
}

// ---------------------------------------------------------------------------
// Pipelines

/** The pipeline whose positions drive the settings stage editor. */
export async function getPrimaryPipelineId(
  workspaceId: string,
): Promise<string | null> {
  const row = await getDb()
    .orm.public.CrmPipeline.select("id")
    .where({ workspaceId })
    .orderBy((pipeline) => pipeline.position.asc())
    .first();
  return row?.id ?? null;
}

function assignLegacyRows(handle: Tx, workspaceId: string, pipelineId: string) {
  return (async () => {
    await handle.orm.public.CrmStage.select("id")
      .where({ workspaceId, pipelineId: null })
      .update({ pipelineId });
    await handle.orm.public.CrmOpportunity.select("id")
      .where({ workspaceId, pipelineId: null })
      .update({ pipelineId });
  })();
}

/**
 * Workspaces created before pipelines existed have stages and opportunities
 * with no pipeline. The first pipeline read creates "Sales Pipeline" at
 * position 0 and folds those rows into it. A racing creator converges on the
 * pipeline position key inside the same transaction.
 */
export async function ensureDefaultPipeline(
  workspaceId: string,
  tx?: Tx,
): Promise<string> {
  const run = async (handle: Tx): Promise<string> => {
    const existing = await handle.orm.public.CrmPipeline.select("id")
      .where({ workspaceId })
      .orderBy((pipeline) => pipeline.position.asc())
      .first();
    if (existing) {
      await assignLegacyRows(handle, workspaceId, existing.id);
      return existing.id;
    }
    try {
      const created = await handle.orm.public.CrmPipeline.select("id").create({
        workspaceId,
        name: asVarchar<120>("Sales Pipeline"),
        position: 0,
      });
      await assignLegacyRows(handle, workspaceId, created.id);
      return created.id;
    } catch (error) {
      if (
        !isUniqueViolation(error, "crm_pipelines_workspace_id_position_key")
      ) {
        throw error;
      }
      const winner = await handle.orm.public.CrmPipeline.select("id")
        .where({ workspaceId })
        .orderBy((pipeline) => pipeline.position.asc())
        .first();
      if (!winner) throw error;
      await assignLegacyRows(handle, workspaceId, winner.id);
      return winner.id;
    }
  };
  return tx ? run(tx) : getDb().transaction((handle) => run(handle));
}

function readPipeline(
  workspaceId: string,
  id: string,
): Promise<PipelineRow | null> {
  return getDb()
    .orm.public.CrmPipeline.select(...pipelineFields)
    .include("stages", (stages) =>
      stages.select(...stageFields).orderBy((stage) => stage.position.asc()),
    )
    .where({ id, workspaceId })
    .first();
}

export async function listPipelines(
  workspaceId: string,
): Promise<CrmPipelineRecord[]> {
  await ensureDefaultPipeline(workspaceId);
  const rows = await getDb()
    .orm.public.CrmPipeline.select(...pipelineFields)
    .include("stages", (stages) =>
      stages.select(...stageFields).orderBy((stage) => stage.position.asc()),
    )
    .where({ workspaceId })
    .orderBy((pipeline) => pipeline.position.asc())
    .all();
  return rows.map(toPipelineRecord);
}

export async function createPipeline(
  workspaceId: string,
  input: CrmPipelineSave,
): Promise<CrmPipelineRecord> {
  const id = await getDb().transaction(async (tx) => {
    // Legacy rows must be folded into the default pipeline before a new
    // pipeline writes stages at the same positions, or the unique
    // (pipeline_id, position) key collides on the later lazy backfill.
    await ensureDefaultPipeline(workspaceId, tx);
    const existing = await tx.orm.public.CrmPipeline.select("position")
      .where({ workspaceId })
      .all();
    const position =
      existing.reduce((max, row) => Math.max(max, row.position), -1) + 1;
    const created = await tx.orm.public.CrmPipeline.select("id").create({
      workspaceId,
      name: asVarchar<120>(input.name),
      position,
      useOpportunityLevelProbability: input.useOpportunityLevelProbability,
      displayColors: input.displayColors,
    });
    const ordered = [...input.stages].sort((a, b) => a.position - b.position);
    for (const [index, stage] of ordered.entries()) {
      await tx.orm.public.CrmStage.select("id").create({
        workspaceId,
        pipelineId: created.id,
        name: asVarchar<60>(stage.name),
        position: index,
        probability: stage.probability,
        showInFunnelChart: stage.showInFunnelChart,
        showInStageDistribution: stage.showInStageDistribution,
      });
    }
    return created.id;
  });
  const row = await readPipeline(workspaceId, id);
  if (!row) throw new Error("The pipeline row is gone.");
  return toPipelineRecord(row);
}

export async function updatePipeline(
  workspaceId: string,
  id: string,
  input: CrmPipelineSave,
): Promise<CrmPipelineRecord | null> {
  const updated = await getDb().transaction(async (tx) => {
    const pipeline = await tx.orm.public.CrmPipeline.select("id")
      .where({ id, workspaceId })
      .first();
    if (!pipeline) return null;
    const existing = await tx.orm.public.CrmStage.select(...stageFields)
      .where((stage) =>
        and(stage.workspaceId.eq(workspaceId), stage.pipelineId.eq(id)),
      )
      .all();
    const byId = new Map(existing.map((stage) => [stage.id, stage]));
    for (const stage of input.stages) {
      if (stage.id !== undefined && !byId.has(stage.id)) {
        throw new StageNotFoundError();
      }
    }
    const keptIds = new Set(
      input.stages.flatMap((stage) =>
        stage.id !== undefined ? [stage.id] : [],
      ),
    );
    for (const stage of existing) {
      if (keptIds.has(stage.id)) continue;
      try {
        await tx.orm.public.CrmStage.select("id")
          .where({ id: stage.id, workspaceId })
          .delete();
      } catch (error) {
        if (isForeignKeyViolation(error)) {
          const inUse = await tx.orm.public.CrmOpportunity.select("id")
            .where({ workspaceId, stageId: stage.id })
            .all();
          throw new StageInUseForPipelineError(inUse.length);
        }
        throw error;
      }
    }
    const kept = input.stages.filter(
      (stage): stage is CrmPipelineStageSave & { id: string } =>
        stage.id !== undefined,
    );
    for (const [index, stage] of kept.entries()) {
      await tx.orm.public.CrmStage.select("id")
        .where({ id: stage.id, workspaceId })
        .update({ position: -(index + 1) });
    }
    for (const [index, stage] of kept.entries()) {
      await tx.orm.public.CrmStage.select("id")
        .where({ id: stage.id, workspaceId })
        .update({
          name: asVarchar<60>(stage.name),
          position: index,
          probability: stage.probability,
          showInFunnelChart: stage.showInFunnelChart,
          showInStageDistribution: stage.showInStageDistribution,
        });
    }
    const created = input.stages.filter((stage) => stage.id === undefined);
    const orderedNew = [...created].sort((a, b) => a.position - b.position);
    for (const [offset, stage] of orderedNew.entries()) {
      await tx.orm.public.CrmStage.select("id").create({
        workspaceId,
        pipelineId: id,
        name: asVarchar<60>(stage.name),
        position: kept.length + offset,
        probability: stage.probability,
        showInFunnelChart: stage.showInFunnelChart,
        showInStageDistribution: stage.showInStageDistribution,
      });
    }
    return tx.orm.public.CrmPipeline.select("id")
      .where({ id, workspaceId })
      .update({
        name: asVarchar<120>(input.name),
        useOpportunityLevelProbability: input.useOpportunityLevelProbability,
        displayColors: input.displayColors,
      });
  });
  if (!updated) return null;
  const row = await readPipeline(workspaceId, id);
  if (!row) throw new Error("The pipeline row is gone.");
  return toPipelineRecord(row);
}

export class StageInUseForPipelineError extends Error {
  constructor(public readonly opportunityCount: number) {
    super("A stage still holding opportunities can't be removed.");
    this.name = "StageInUseForPipelineError";
  }
}

export async function deletePipeline(
  workspaceId: string,
  id: string,
  moveOpportunitiesToStageId?: string,
): Promise<boolean> {
  await getDb().transaction(async (tx) => {
    const pipeline = await tx.orm.public.CrmPipeline.select("id")
      .where({ id, workspaceId })
      .first();
    if (!pipeline) throw new PipelineNotFoundError();
    const stageIds = (
      await tx.orm.public.CrmStage.select("id")
        .where((stage) =>
          and(stage.workspaceId.eq(workspaceId), stage.pipelineId.eq(id)),
        )
        .all()
    ).map((stage) => stage.id);
    const inPipeline = await tx.orm.public.CrmOpportunity.select("id")
      .where({ workspaceId, pipelineId: id })
      .all();
    const inStages = stageIds.length
      ? await tx.orm.public.CrmOpportunity.select("id")
          .where((opportunity) =>
            and(
              opportunity.workspaceId.eq(workspaceId),
              opportunity.stageId.in(stageIds),
            ),
          )
          .all()
      : [];
    const affected = new Set([...inPipeline, ...inStages].map((row) => row.id));
    if (affected.size > 0) {
      if (!moveOpportunitiesToStageId) {
        throw new PipelineInUseError(
          `This pipeline still has ${affected.size} opportunities. Move them before deleting it.`,
          affected.size,
        );
      }
      if (stageIds.includes(moveOpportunitiesToStageId)) {
        throw new PipelineInUseError(
          "Pick a stage outside this pipeline to move its opportunities to.",
          affected.size,
        );
      }
      const target = await tx.orm.public.CrmStage.select("id", "pipelineId")
        .where({ id: moveOpportunitiesToStageId, workspaceId })
        .first();
      if (!target) throw new StageNotFoundError();
      for (const opportunityId of affected) {
        await tx.orm.public.CrmOpportunity.select("id")
          .where({ id: opportunityId, workspaceId })
          .update({
            stageId: moveOpportunitiesToStageId,
            pipelineId: target.pipelineId,
          });
      }
    }
    try {
      await tx.orm.public.CrmPipeline.select("id")
        .where({ id, workspaceId })
        .delete();
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new PipelineInUseError();
      }
      throw error;
    }
    const smartLists = await tx.orm.public.CrmOpportunitySmartList.select(
      "id",
      "pipelineIds",
    )
      .where({ workspaceId })
      .all();
    for (const list of smartLists) {
      if (!list.pipelineIds.includes(id)) continue;
      await tx.orm.public.CrmOpportunitySmartList.select("id")
        .where({ id: list.id, workspaceId })
        .update({
          pipelineIds: list.pipelineIds.filter(
            (pipelineId) => pipelineId !== id,
          ),
        });
    }
    const remaining = await tx.orm.public.CrmPipeline.select("id")
      .where({ workspaceId })
      .orderBy((pipeline) => pipeline.position.asc())
      .all();
    for (const [index, row] of remaining.entries()) {
      await tx.orm.public.CrmPipeline.select("id")
        .where({ id: row.id, workspaceId })
        .update({ position: index });
    }
  });
  return true;
}

export async function reorderPipelines(
  workspaceId: string,
  ids: readonly string[],
): Promise<CrmPipelineRecord[]> {
  await ensureDefaultPipeline(workspaceId);
  await getDb().transaction(async (tx) => {
    const existing = await tx.orm.public.CrmPipeline.select("id")
      .where({ workspaceId })
      .all();
    const known = new Set(existing.map((row) => row.id));
    const wanted = new Set(ids);
    for (const id of ids) {
      if (!known.has(id)) throw new PipelineNotFoundError();
    }
    for (const id of known) {
      if (!wanted.has(id)) throw new PipelineNotFoundError();
    }
    for (const [index, id] of ids.entries()) {
      await tx.orm.public.CrmPipeline.select("id")
        .where({ id, workspaceId })
        .update({ position: -(index + 1) });
    }
    for (const [index, id] of ids.entries()) {
      await tx.orm.public.CrmPipeline.select("id")
        .where({ id, workspaceId })
        .update({ position: index });
    }
  });
  return listPipelines(workspaceId);
}

// ---------------------------------------------------------------------------
// Opportunity smart lists

async function assertShareMembers(
  tx: Tx,
  workspaceId: string,
  shares: readonly { memberId: string; access: string }[],
): Promise<void> {
  for (const share of shares) {
    const member = await tx.orm.public.Member.select("id")
      .where({ id: share.memberId, workspaceId })
      .first();
    if (!member) throw new MemberNotFoundError();
  }
}

async function rewriteShares(
  tx: Tx,
  listId: string,
  shares: readonly { memberId: string; access: "view" | "edit" }[],
): Promise<void> {
  await tx.orm.public.CrmOpportunitySmartListShare.select("memberId")
    .where({ listId })
    .delete();
  for (const share of shares) {
    await tx.orm.public.CrmOpportunitySmartListShare.select("memberId").create({
      listId,
      memberId: share.memberId,
      access: share.access,
    });
  }
}

export async function listOpportunitySmartLists(
  workspaceId: string,
): Promise<CrmOpportunitySmartListRecord[]> {
  const rows = await getDb()
    .orm.public.CrmOpportunitySmartList.select(...smartListFields)
    .include("shares", (shares) => shares.select("memberId", "access"))
    .where({ workspaceId })
    .orderBy((list) => list.position.asc())
    .all();
  return rows.map(toSmartListRecord);
}

export async function createOpportunitySmartList(
  workspaceId: string,
  input: CrmOpportunitySmartListSave,
): Promise<CrmOpportunitySmartListRecord> {
  const id = await getDb().transaction(async (tx) => {
    await assertShareMembers(tx, workspaceId, input.shares);
    const positions = await tx.orm.public.CrmOpportunitySmartList.select(
      "position",
    )
      .where({ workspaceId })
      .all();
    const position =
      positions.reduce((max, row) => Math.max(max, row.position), -1) + 1;
    const created = await tx.orm.public.CrmOpportunitySmartList.select(
      "id",
    ).create({
      workspaceId,
      name: asVarchar<80>(input.name),
      viewType: input.viewType,
      filters: input.filters,
      sort: input.sort ?? null,
      columns: [...input.columns],
      pipelineIds: [...input.pipelineIds],
      isDefault: input.isDefault,
      sharedWithAll: input.sharedWithAll,
      position,
    });
    await rewriteShares(tx, created.id, input.shares);
    return created.id;
  });
  const row = await readSmartList(workspaceId, id);
  if (!row) throw new Error("The smart list row is gone.");
  return toSmartListRecord(row);
}

function readSmartList(
  workspaceId: string,
  id: string,
): Promise<SmartListRow | null> {
  return getDb()
    .orm.public.CrmOpportunitySmartList.select(...smartListFields)
    .include("shares", (shares) => shares.select("memberId", "access"))
    .where({ id, workspaceId })
    .first();
}

export async function updateOpportunitySmartList(
  workspaceId: string,
  id: string,
  input: CrmOpportunitySmartListSave,
): Promise<CrmOpportunitySmartListRecord | null> {
  const updated = await getDb().transaction(async (tx) => {
    const list = await tx.orm.public.CrmOpportunitySmartList.select("id")
      .where({ id, workspaceId })
      .first();
    if (!list) return false;
    await assertShareMembers(tx, workspaceId, input.shares);
    await tx.orm.public.CrmOpportunitySmartList.select("id")
      .where({ id, workspaceId })
      .update({
        name: asVarchar<80>(input.name),
        viewType: input.viewType,
        filters: input.filters,
        sort: input.sort ?? null,
        columns: [...input.columns],
        pipelineIds: [...input.pipelineIds],
        isDefault: input.isDefault,
        sharedWithAll: input.sharedWithAll,
      });
    await rewriteShares(tx, id, input.shares);
    return true;
  });
  if (!updated) return null;
  const row = await readSmartList(workspaceId, id);
  if (!row) throw new Error("The smart list row is gone.");
  return toSmartListRecord(row);
}

export async function deleteOpportunitySmartList(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const deleted = await getDb()
    .orm.public.CrmOpportunitySmartList.select("id")
    .where({ id, workspaceId })
    .delete();
  return deleted !== null;
}

// ---------------------------------------------------------------------------
// Pipeline permissions

/** v1 has one member per workspace; a missing row means full owner access. */
export async function listPipelinePermissions(
  workspaceId: string,
): Promise<CrmPipelinePermissionRecord[]> {
  await ensureDefaultPipeline(workspaceId);
  const [pipelines, members] = await Promise.all([
    getDb().orm.public.CrmPipeline.select("id").where({ workspaceId }).all(),
    getDb().orm.public.Member.select("id").where({ workspaceId }).all(),
  ]);
  const workspacePipelineIds = pipelines.map((pipeline) => pipeline.id);
  const stored = await getDb()
    .orm.public.CrmPipelinePermission.select("pipelineId", "memberId", "access")
    .where((permission) => permission.pipelineId.in(workspacePipelineIds))
    .all();
  const storedKeys = new Set(
    stored.map(
      (permission) => `${permission.pipelineId}:${permission.memberId}`,
    ),
  );
  const result: CrmPipelinePermissionRecord[] = stored.map((permission) => ({
    pipelineId: permission.pipelineId,
    memberId: permission.memberId,
    access:
      permission.access === "view" || permission.access === "edit"
        ? permission.access
        : "manage",
  }));
  for (const pipeline of pipelines) {
    for (const member of members) {
      if (!storedKeys.has(`${pipeline.id}:${member.id}`)) {
        result.push({
          pipelineId: pipeline.id,
          memberId: member.id,
          access: "manage",
        });
      }
    }
  }
  return result;
}

export async function updatePipelinePermissions(
  workspaceId: string,
  input: {
    pipelineId: string;
    permissions: readonly {
      memberId: string;
      access: "view" | "edit" | "manage";
    }[];
  },
): Promise<CrmPipelinePermissionRecord[]> {
  await getDb().transaction(async (tx) => {
    const pipeline = await tx.orm.public.CrmPipeline.select("id")
      .where({ id: input.pipelineId, workspaceId })
      .first();
    if (!pipeline) throw new PipelineNotFoundError();
    await assertShareMembers(
      tx,
      workspaceId,
      input.permissions.map((permission) => ({
        memberId: permission.memberId,
        access: permission.access,
      })),
    );
    await tx.orm.public.CrmPipelinePermission.select("pipelineId")
      .where({ pipelineId: input.pipelineId })
      .delete();
    for (const permission of input.permissions) {
      await tx.orm.public.CrmPipelinePermission.select("pipelineId").create({
        pipelineId: input.pipelineId,
        memberId: permission.memberId,
        access: permission.access,
      });
    }
  });
  return listPipelinePermissions(workspaceId);
}

// ---------------------------------------------------------------------------
// Forecast

export async function getRiskSettings(
  workspaceId: string,
): Promise<CrmRiskSettings> {
  const row = await getDb()
    .orm.public.CrmSettings.select(
      "riskHighSlips",
      "riskHighDays",
      "riskMediumSlips",
      "riskMediumDays",
    )
    .where({ workspaceId })
    .first();
  return {
    highSlips: row?.riskHighSlips ?? 2,
    highDays: row?.riskHighDays ?? 14,
    mediumSlips: row?.riskMediumSlips ?? 1,
    mediumDays: row?.riskMediumDays ?? 7,
  };
}

export async function updateRiskSettings(
  workspaceId: string,
  settings: CrmRiskSettings,
): Promise<CrmRiskSettings> {
  await getDb()
    .orm.public.CrmSettings.select("id")
    .where({ workspaceId })
    .update({
      riskHighSlips: settings.highSlips,
      riskHighDays: settings.highDays,
      riskMediumSlips: settings.mediumSlips,
      riskMediumDays: settings.mediumDays,
    });
  return getRiskSettings(workspaceId);
}

const FORECAST_STATUSES = ["open", "won", "lost", "abandon"] as const;

function dayValue(date: string): number {
  return Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / 86_400_000;
}

export async function getForecast(
  workspaceId: string,
  query: CrmForecastInput,
): Promise<{
  currency: string;
  maxPotentialRevenue: number;
  expectedRevenue: number;
  wonRevenue: number;
  openOpportunities: number;
  atRisk: {
    key: "high" | "medium" | "low";
    label: string;
    rule: string;
    count: number;
    amount: number;
  }[];
  dataQuality: {
    missingCloseDate: number;
    missingValue: number;
    overdue: number;
  };
  rows: {
    status: (typeof FORECAST_STATUSES)[number];
    opportunities: number;
    maxPotentialRevenue: number;
    expectedRevenue: number;
    wonRevenue: number;
    totalPotential: number;
  }[];
}> {
  await ensureDefaultPipeline(workspaceId);
  const [settings, opportunities, auditEvents] = await Promise.all([
    getDb()
      .orm.public.CrmSettings.select("currency")
      .where({ workspaceId })
      .first(),
    getDb()
      .orm.public.CrmOpportunity.select(
        "id",
        "amount",
        "probability",
        "status",
        "expectedCloseDate",
      )
      .include("stage", (stage) => stage.select("probability"))
      .include("pipeline", (pipeline) =>
        pipeline.select("useOpportunityLevelProbability"),
      )
      .where((opportunity) =>
        query.pipelineId
          ? and(
              opportunity.workspaceId.eq(workspaceId),
              opportunity.pipelineId.eq(query.pipelineId),
            )
          : opportunity.workspaceId.eq(workspaceId),
      )
      .all(),
    getDb()
      .orm.public.CrmAuditEvent.select("entityId", "summary", "action")
      .where((event) =>
        and(
          event.workspaceId.eq(workspaceId),
          event.entityType.eq("opportunity"),
          event.action.eq("edited"),
        ),
      )
      .all(),
  ]);

  const risk = await getRiskSettings(workspaceId);
  const slips = new Map<string, number>();
  for (const event of auditEvents) {
    if (event.summary?.includes("expectedCloseDate")) {
      slips.set(event.entityId, (slips.get(event.entityId) ?? 0) + 1);
    }
  }

  const rows = FORECAST_STATUSES.map((status) => ({
    status,
    opportunities: 0,
    maxPotentialRevenue: 0,
    expectedRevenue: 0,
    wonRevenue: 0,
    totalPotential: 0,
  }));
  const byStatus = new Map(rows.map((row) => [row.status, row]));
  const atRisk = {
    high: { count: 0, amount: 0 },
    medium: { count: 0, amount: 0 },
    low: { count: 0, amount: 0 },
  };
  const dataQuality = {
    missingCloseDate: 0,
    missingValue: 0,
    overdue: 0,
  };
  const today = dayValue(new Date().toISOString().slice(0, 10));

  for (const opportunity of opportunities) {
    if (
      query.from &&
      (!opportunity.expectedCloseDate ||
        dayValue(opportunity.expectedCloseDate) < dayValue(query.from))
    ) {
      continue;
    }
    if (
      query.to &&
      (!opportunity.expectedCloseDate ||
        dayValue(opportunity.expectedCloseDate) > dayValue(query.to))
    ) {
      continue;
    }
    const amount = opportunity.amount === null ? 0 : Number(opportunity.amount);
    const row = byStatus.get(opportunity.status) ?? rows[0]!;
    const stageProbability = opportunity.stage?.probability ?? 0;
    const probability =
      opportunity.pipeline?.useOpportunityLevelProbability &&
      opportunity.probability !== null
        ? opportunity.probability
        : stageProbability;
    row.opportunities += 1;
    row.maxPotentialRevenue += amount;
    row.totalPotential += amount;
    if (opportunity.status === "won") {
      row.wonRevenue += amount;
      row.expectedRevenue += amount;
    } else if (opportunity.status === "open") {
      row.expectedRevenue += (amount * probability) / 100;
    }
    if (opportunity.amount === null) dataQuality.missingValue += 1;
    if (!opportunity.expectedCloseDate) {
      dataQuality.missingCloseDate += 1;
    } else if (opportunity.status === "open") {
      const daysUntil = dayValue(opportunity.expectedCloseDate) - today;
      const count = slips.get(opportunity.id) ?? 0;
      if (daysUntil < 0) dataQuality.overdue += 1;
      let bucket: keyof typeof atRisk | null = null;
      if (count >= risk.highSlips && daysUntil <= risk.highDays) {
        bucket = "high";
      } else if (count >= risk.mediumSlips && daysUntil <= risk.mediumDays) {
        bucket = "medium";
      } else if (daysUntil <= 0) {
        bucket = "low";
      }
      if (bucket) {
        atRisk[bucket].count += 1;
        atRisk[bucket].amount += amount;
      }
    }
  }

  const currency = settings?.currency ?? "USD";
  return {
    currency,
    maxPotentialRevenue: rows.reduce(
      (sum, row) => sum + row.maxPotentialRevenue,
      0,
    ),
    expectedRevenue: rows.reduce((sum, row) => sum + row.expectedRevenue, 0),
    wonRevenue: rows.reduce((sum, row) => sum + row.wonRevenue, 0),
    openOpportunities: byStatus.get("open")?.opportunities ?? 0,
    atRisk: [
      {
        key: "high" as const,
        label: "High risk",
        rule: `${risk.highSlips}+ close-date changes within ${risk.highDays} days`,
        count: atRisk.high.count,
        amount: atRisk.high.amount,
      },
      {
        key: "medium" as const,
        label: "Medium risk",
        rule: `${risk.mediumSlips}+ close-date change within ${risk.mediumDays} days`,
        count: atRisk.medium.count,
        amount: atRisk.medium.amount,
      },
      {
        key: "low" as const,
        label: "Low risk",
        rule: "Close date has passed",
        count: atRisk.low.count,
        amount: atRisk.low.amount,
      },
    ],
    dataQuality,
    rows,
  };
}

// ---------------------------------------------------------------------------
// Bulk jobs (web-app side)

export type CrmBulkJobCreate = {
  action: CrmBulkJobAction;
  targetIds: readonly string[];
  payload: Record<string, unknown>;
};

export async function createBulkJob(
  workspaceId: string,
  input: CrmBulkJobCreate,
  actorId: string | null,
): Promise<CrmBulkJobRecord> {
  const targets = [...new Set(input.targetIds)];
  const row = await getDb().transaction(async (tx) => {
    await assertAllBulkTargets(tx, workspaceId, targets);
    await assertBulkPayload(tx, workspaceId, input.payload);
    return tx.orm.public.CrmBulkJob.select(...bulkJobFields).create({
      workspaceId,
      action: input.action,
      targetIds: targets,
      payload: input.payload as JsonValue,
      total: targets.length,
      actorId,
    });
  });
  return toBulkJobRecord(row);
}

async function assertAllBulkTargets(
  tx: Tx,
  workspaceId: string,
  targetIds: readonly string[],
): Promise<void> {
  if (targetIds.length === 0) return;
  const rows = await tx.orm.public.CrmOpportunity.select("id")
    .where((opportunity) =>
      and(
        opportunity.workspaceId.eq(workspaceId),
        opportunity.id.in([...targetIds]),
      ),
    )
    .all();
  if (rows.length !== targetIds.length) {
    throw new Error("An opportunity isn't in this workspace.");
  }
}

async function assertBulkPayload(
  tx: Tx,
  workspaceId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const stageId = payload["stageId"];
  if (typeof stageId === "string") {
    const stage = await tx.orm.public.CrmStage.select("id")
      .where({ id: stageId, workspaceId })
      .first();
    if (!stage) throw new StageNotFoundError();
  }
  const tagId = payload["tagId"];
  if (typeof tagId === "string") {
    const tag = await tx.orm.public.CrmTag.select("id")
      .where({ id: tagId, workspaceId })
      .first();
    if (!tag) throw new TagNotFoundError();
  }
  const ownerId = payload["ownerId"];
  if (typeof ownerId === "string") {
    const owner = await tx.orm.public.Member.select("id")
      .where({ id: ownerId, workspaceId })
      .first();
    if (!owner) throw new MemberNotFoundError();
  }
}

export async function listBulkJobs(
  workspaceId: string,
  query: {
    from?: string;
    to?: string;
    status?: CrmBulkJobStatus;
    action?: CrmBulkJobAction;
    page: number;
    pageSize: number;
  },
): Promise<{ jobs: CrmBulkJobRecord[] }> {
  const rows = await getDb()
    .orm.public.CrmBulkJob.select(...bulkJobFields)
    .where({ workspaceId })
    .orderBy((job) => job.createdAt.desc())
    .all();
  const from = query.from ? Date.parse(query.from) : null;
  const to = query.to ? Date.parse(query.to) : null;
  const filtered = rows.filter((row) => {
    if (query.status && row.status !== query.status) return false;
    if (query.action && row.action !== query.action) return false;
    const created = Date.parse(row.createdAt.toString());
    if (from !== null && Number.isFinite(from) && created < from) return false;
    if (to !== null && Number.isFinite(to) && created > to) return false;
    return true;
  });
  const start = (query.page - 1) * query.pageSize;
  return {
    jobs: filtered.slice(start, start + query.pageSize).map(toBulkJobRecord),
  };
}

export async function getBulkJob(
  workspaceId: string,
  id: string,
): Promise<(CrmBulkJobRecord & { results: CrmBulkJobResultRecord[] }) | null> {
  const row = await getDb()
    .orm.public.CrmBulkJob.select(...bulkJobFields)
    .include("results", (results) =>
      results
        .select("targetId", "success", "message")
        .orderBy((result) => result.createdAt.asc()),
    )
    .where({ id, workspaceId })
    .first();
  if (!row) return null;
  return {
    ...toBulkJobRecord(row),
    results: row.results.map((result) => ({
      targetId: result.targetId,
      success: result.success,
      message: result.message,
    })),
  };
}

// ---------------------------------------------------------------------------
// Bulk jobs (Neon Function worker side)

export async function getBulkJobRecord(
  workspaceId: string,
  jobId: string,
): Promise<CrmBulkJobRecord | null> {
  const row = await getDb()
    .orm.public.CrmBulkJob.select(...bulkJobFields)
    .where({ id: jobId, workspaceId })
    .first();
  return row ? toBulkJobRecord(row) : null;
}

/**
 * Claims a queued or resumed running job while its revision still matches.
 * Allowing `running` is what lets a multi-batch job continue after its first
 * batch: each advance writes a new revision, so a stale claimant still loses.
 */
export async function claimBulkJob(
  workspaceId: string,
  jobId: string,
  revision: number,
): Promise<CrmBulkJobRecord | null> {
  const row = await getDb()
    .orm.public.CrmBulkJob.select(...bulkJobFields)
    .where({ id: jobId, workspaceId, revision })
    .where((job) => job.status.in(["queued", "running"]))
    .update({
      status: "running",
      revision: revision + 1,
      startedAt: Temporal.Now.instant(),
    });
  return row ? toBulkJobRecord(row) : null;
}

export async function advanceBulkJob(
  workspaceId: string,
  jobId: string,
  revision: number,
  patch: {
    processed: number;
    succeeded: number;
    failed: number;
    status?: CrmBulkJobStatus;
    error?: string | null;
    completedAt?: string | null;
  },
): Promise<CrmBulkJobRecord | null> {
  const row = await getDb()
    .orm.public.CrmBulkJob.select(...bulkJobFields)
    .where({ id: jobId, workspaceId, revision, status: "running" })
    .update({
      processed: patch.processed,
      succeeded: patch.succeeded,
      failed: patch.failed,
      revision: revision + 1,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.error !== undefined
        ? { error: asVarcharOrNull<500>(patch.error) }
        : {}),
      ...(patch.completedAt !== undefined
        ? { completedAt: asInstant(patch.completedAt) }
        : {}),
    });
  return row ? toBulkJobRecord(row) : null;
}

/** Stores up to 100 per-target outcomes; the worker batches its calls. */
export async function recordBulkJobResults(
  workspaceId: string,
  jobId: string,
  results: readonly {
    targetId: string;
    success: boolean;
    message?: string | null;
  }[],
): Promise<void> {
  const batch = results.slice(0, 100);
  if (batch.length === 0) return;
  await getDb().transaction(async (tx) => {
    const job = await tx.orm.public.CrmBulkJob.select("id")
      .where({ id: jobId, workspaceId })
      .first();
    if (!job) throw new Error("The bulk job isn't in this workspace.");
    const existing = await tx.orm.public.CrmBulkJobResult.select("targetId")
      .where({ jobId, workspaceId })
      .all();
    const recorded = new Set(existing.map((row) => row.targetId));
    for (const result of batch) {
      if (recorded.has(result.targetId)) continue;
      await tx.orm.public.CrmBulkJobResult.select("id").create({
        workspaceId,
        jobId,
        targetId: result.targetId,
        success: result.success,
        message: asVarcharOrNull<300>(result.message ?? null),
      });
    }
  });
}

/** Queued jobs plus in-flight jobs that need another batch. */
export async function listQueuedBulkJobs(
  limit = 20,
): Promise<{ workspaceId: string; id: string }[]> {
  const rows = await getDb()
    .orm.public.CrmBulkJob.select("workspaceId", "id")
    .where((job) => job.status.in(["queued", "running"]))
    .orderBy((job) => job.createdAt.asc())
    .limit(limit)
    .all();
  return rows.map((row) => ({ workspaceId: row.workspaceId, id: row.id }));
}

/** One idempotent opportunity mutation for a bulk job's target. */
export async function applyBulkJobAction(
  workspaceId: string,
  action: CrmBulkJobAction,
  targetId: string,
  payload: Record<string, unknown>,
  actorId: string | null,
): Promise<void> {
  await getDb().transaction(async (tx) => {
    const opportunity = await tx.orm.public.CrmOpportunity.select("id", "title")
      .where({ id: targetId, workspaceId })
      .first();
    if (!opportunity)
      throw new Error("This opportunity isn't in this workspace.");
    const audit = actorId ? { actorId } : undefined;
    const edited = (summary: string) =>
      audit
        ? recordAuditEvent(tx, workspaceId, {
            entityType: "opportunity",
            entityId: targetId,
            entityLabel: opportunity.title,
            action: "edited",
            summary,
            actorId,
          })
        : Promise.resolve();

    switch (action) {
      case "update_stage": {
        const stageId = payload["stageId"];
        if (typeof stageId !== "string") throw new StageNotFoundError();
        const stage = await tx.orm.public.CrmStage.select("id", "pipelineId")
          .where({ id: stageId, workspaceId })
          .first();
        if (!stage) throw new StageNotFoundError();
        await tx.orm.public.CrmOpportunity.select("id")
          .where({ id: targetId, workspaceId })
          .update({
            stageId,
            pipelineId: stage.pipelineId,
          });
        await edited("stage");
        return;
      }
      case "update_status": {
        const status = payload["status"];
        if (
          status !== "open" &&
          status !== "won" &&
          status !== "lost" &&
          status !== "abandon"
        ) {
          throw new Error("Pick a valid opportunity status.");
        }
        await tx.orm.public.CrmOpportunity.select("id")
          .where({ id: targetId, workspaceId })
          .update({ status });
        await edited("status");
        return;
      }
      case "update_owner": {
        const ownerId = payload["ownerId"];
        if (ownerId !== null && typeof ownerId !== "string") {
          throw new MemberNotFoundError();
        }
        if (typeof ownerId === "string") {
          const owner = await tx.orm.public.Member.select("id")
            .where({ id: ownerId, workspaceId })
            .first();
          if (!owner) throw new MemberNotFoundError();
        }
        await tx.orm.public.CrmOpportunity.select("id")
          .where({ id: targetId, workspaceId })
          .update({ ownerId });
        await edited("owner");
        return;
      }
      case "delete": {
        await tx.orm.public.CrmOpportunity.select("id")
          .where({ id: targetId, workspaceId })
          .delete();
        if (audit) {
          await recordAuditEvent(tx, workspaceId, {
            entityType: "opportunity",
            entityId: targetId,
            entityLabel: opportunity.title,
            action: "deleted",
            actorId,
          });
        }
        return;
      }
      case "add_tag":
      case "remove_tag": {
        const tagId = payload["tagId"];
        if (typeof tagId !== "string") throw new TagNotFoundError();
        const tag = await tx.orm.public.CrmTag.select("id")
          .where({ id: tagId, workspaceId })
          .first();
        if (!tag) throw new TagNotFoundError();
        if (action === "add_tag") {
          const existing = await tx.orm.public.CrmOpportunityTag.select("tagId")
            .where({ opportunityId: targetId, tagId })
            .first();
          if (!existing) {
            await tx.orm.public.CrmOpportunityTag.select("tagId").create({
              opportunityId: targetId,
              tagId,
            });
          }
        } else {
          await tx.orm.public.CrmOpportunityTag.select("tagId")
            .where({ opportunityId: targetId, tagId })
            .delete();
        }
        await edited("tag");
        return;
      }
      default: {
        const exhaustive: never = action;
        throw new Error(`Unknown bulk job action: ${String(exhaustive)}`);
      }
    }
  });
}
