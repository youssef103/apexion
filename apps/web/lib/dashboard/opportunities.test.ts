import assert from "node:assert/strict";
import test from "node:test";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient } from "@tanstack/react-query";
import * as dashboard from "./opportunities.ts";

test("the dashboard loads the reporting range in one request", async () => {
  const rows = Array.from({ length: 205 }, () => ({
    status: "won" as const,
    stageName: "Proposal",
    amount: 100,
    source: null,
    createdAt: "2026-12-01T10:00:00Z",
  }));
  const inputs: unknown[] = [];
  const orpc = createTanstackQueryUtils({
    listOpportunities: async () => ({ opportunities: [] }),
    listDashboardOpportunities: async (input: {
      createdSince: string;
      createdBefore: string;
    }) => {
      inputs.push(input);
      assert.equal(inputs.length, 1);
      assert.deepEqual(input, {
        createdSince: "2026-09-03T00:00:00.000Z",
        createdBefore: "2026-12-02T00:00:00.000Z",
      });
      return rows;
    },
  });
  const listKey = orpc.listOpportunities.key();
  const options = orpc.listDashboardOpportunities.queryOptions(
    dashboard.dashboardOpportunitiesOptions(listKey, Date.UTC(2026, 11, 1, 12)),
  );
  const queryClient = new QueryClient();
  assert.equal((await queryClient.fetchQuery(options)).length, 205);
  assert.equal(queryClient.getQueriesData({ queryKey: listKey }).length, 1);
  const listQueryKey = orpc.listOpportunities.key({ type: "query" });
  assert.deepEqual(queryClient.getQueriesData({ queryKey: listQueryKey }), []);
});

test("a lost-only range produces a nonempty status chart", () => {
  const segments = dashboard.dashboardOpportunityStatusSegments(
    [{ status: "lost" }, { status: "lost" }],
    (key: string) => key,
  );
  assert.deepEqual(
    segments.map(({ label, value }) => [label, value]),
    [
      ["statusOpen", 0],
      ["statusWon", 0],
      ["statusLost", 2],
      ["statusAbandoned", 0],
    ],
  );
});
