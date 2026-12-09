import assert from "node:assert/strict";
import test from "node:test";
import {
  campaignBatchSize,
  campaignDailyCap,
  planCampaign,
  remainingFor,
} from "./budget.ts";

const settings = { dailySendLimit: 1000, campaignSharePercent: 80 };

test("campaigns stay inside their share so 1:1 mail always has room", () => {
  assert.equal(campaignDailyCap(settings), 800);
  assert.equal(
    remainingFor("campaign", settings, { total: 800, campaign: 800 }),
    0,
  );
  // Replies still have the 200 the campaign share leaves free.
  assert.equal(
    remainingFor("reply", settings, { total: 800, campaign: 800 }),
    200,
  );
});

test("1:1 mail can use the whole limit; campaigns never exceed what's left overall", () => {
  assert.equal(
    remainingFor("booking", settings, { total: 0, campaign: 0 }),
    1000,
  );
  // Heavy 1:1 use squeezes campaigns, never the other way round.
  assert.equal(
    remainingFor("campaign", settings, { total: 950, campaign: 0 }),
    50,
  );
  assert.equal(
    remainingFor("workflow", settings, { total: 1200, campaign: 0 }),
    0,
  );
});

test("the share is clamped to 0-95%", () => {
  assert.equal(
    campaignDailyCap({ dailySendLimit: 100, campaignSharePercent: 150 }),
    95,
  );
  assert.equal(
    campaignDailyCap({ dailySendLimit: 100, campaignSharePercent: -5 }),
    0,
  );
});

test("a campaign that fits today isn't throttled", () => {
  assert.deepEqual(planCampaign(300, settings, { total: 100, campaign: 100 }), {
    recipients: 300,
    availableNow: 700,
    perDay: 800,
    days: 1,
    throttled: false,
  });
});

test("a large campaign is spread over days", () => {
  const plan = planCampaign(2500, settings, { total: 100, campaign: 100 });
  assert.equal(plan.throttled, true);
  assert.equal(plan.availableNow, 700);
  // 700 today, then 800 + 800 + 200.
  assert.equal(plan.days, 4);
});

test("a 0% share can't send campaigns at all", () => {
  const plan = planCampaign(
    10,
    { dailySendLimit: 500, campaignSharePercent: 0 },
    {
      total: 0,
      campaign: 0,
    },
  );
  assert.equal(plan.perDay, 0);
  assert.equal(plan.days, 0);
});

test("a run sends at most a minute's worth", () => {
  assert.equal(campaignBatchSize(settings, { total: 0, campaign: 0 }, 30), 30);
  assert.equal(
    campaignBatchSize(settings, { total: 790, campaign: 790 }, 30),
    10,
  );
});
