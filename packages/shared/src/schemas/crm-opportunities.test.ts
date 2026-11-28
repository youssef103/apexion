import assert from "node:assert/strict";
import test from "node:test";
import {
  saveCrmPipelineSchema,
  crmOpportunitySmartListSchema,
  createCrmBulkJobSchema,
  crmForecastSchema,
  crmRiskSettingsSchema,
  saveCrmOpportunityExtendedSchema,
} from "./crm-opportunities.ts";
import { crmOpportunityStatusSchema } from "./crm.ts";

const UUID = "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f";

test("opportunity statuses include abandon", () => {
  for (const status of ["open", "won", "lost", "abandon"]) {
    assert.equal(crmOpportunityStatusSchema.parse(status), status);
  }
  assert.equal(crmOpportunityStatusSchema.safeParse("closed").success, false);
});

test("a pipeline requires at least one stage and validates display colors", () => {
  const base = {
    name: "Sales",
    useOpportunityLevelProbability: false,
    displayColors: "dot" as const,
    stages: [
      {
        id: UUID,
        name: "New Lead",
        position: 0,
        probability: 20,
        showInFunnelChart: true,
        showInStageDistribution: true,
      },
    ],
  };
  assert.equal(saveCrmPipelineSchema.parse(base).stages.length, 1);
  assert.equal(
    saveCrmPipelineSchema.safeParse({ ...base, stages: [] }).success,
    false,
  );
  assert.equal(
    saveCrmPipelineSchema.safeParse({ ...base, displayColors: "rainbow" })
      .success,
    false,
  );
});

test("a saved view preserves its view type and pipeline visibility", () => {
  const parsed = crmOpportunitySmartListSchema.parse({
    id: UUID,
    name: "High value",
    viewType: "board",
    filters: { groups: [] },
    sort: null,
    columns: ["title", "amount"],
    pipelineIds: [UUID],
    isDefault: true,
    sharedWithAll: false,
    shares: [{ memberId: UUID, access: "edit" }],
    position: 0,
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
  });
  assert.equal(parsed.viewType, "board");
  assert.deepEqual(parsed.pipelineIds, [UUID]);
  assert.equal(parsed.shares[0]?.access, "edit");
});

test("bulk jobs require targets and a supported action", () => {
  const valid = {
    action: "update_stage" as const,
    targetIds: [UUID],
    payload: { stageId: UUID },
  };
  assert.equal(createCrmBulkJobSchema.parse(valid).targetIds.length, 1);
  assert.equal(
    createCrmBulkJobSchema.safeParse({ ...valid, targetIds: [] }).success,
    false,
  );
  assert.equal(
    createCrmBulkJobSchema.safeParse({ ...valid, action: "explode" }).success,
    false,
  );
});

test("association ids must be unique", () => {
  const base = {
    title: "Deal",
    companyId: UUID,
    stageId: UUID,
    status: "open" as const,
  };
  const parsed = saveCrmOpportunityExtendedSchema.safeParse({
    ...base,
    tagIds: [UUID, UUID],
  });
  assert.equal(parsed.success, false);
  assert.equal(
    saveCrmOpportunityExtendedSchema.safeParse({
      ...base,
      contactIds: [UUID, "1a2b3c4d-5e6f-4a9b-8c7d-2b3c4d5e6f7a"],
    }).success,
    true,
  );
});

test("probability and risk settings stay within bounds", () => {
  assert.equal(
    saveCrmOpportunityExtendedSchema.safeParse({
      title: "Deal",
      companyId: UUID,
      stageId: UUID,
      probability: 101,
    }).success,
    false,
  );
  assert.equal(crmRiskSettingsSchema.safeParse({ highDays: 0 }).success, false);
  assert.equal(crmRiskSettingsSchema.parse({}).highSlips, 2);
});

test("forecast rows include abandon and risk buckets", () => {
  const parsed = crmForecastSchema.parse({
    currency: "USD",
    maxPotentialRevenue: 100,
    expectedRevenue: 50,
    wonRevenue: 0,
    openOpportunities: 1,
    atRisk: [
      {
        key: "high",
        label: "High risk",
        rule: "Slipped 2+ times",
        count: 0,
        amount: 0,
      },
    ],
    dataQuality: { missingCloseDate: 1, missingValue: 0, overdue: 0 },
    rows: [
      {
        status: "abandon",
        opportunities: 1,
        maxPotentialRevenue: 100,
        expectedRevenue: 50,
        wonRevenue: 0,
        totalPotential: 100,
      },
    ],
  });
  assert.equal(parsed.rows[0]?.status, "abandon");
  assert.equal(parsed.atRisk[0]?.key, "high");
});
