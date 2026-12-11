import assert from "node:assert/strict";
import test from "node:test";
import {
  datedIdempotencyKey,
  enqueueDatedWorkflows,
  resetDatedScansForTests,
} from "./workflow-dated-triggers.ts";

const row = {
  workspaceId: "00000000-0000-4000-8000-000000000001",
  workflowId: "00000000-0000-4000-8000-000000000002",
  publishedVersion: 2,
  contactId: "00000000-0000-4000-8000-000000000003",
  contactName: "Ada",
  nodeId: "00000000-0000-4000-8000-000000000004",
  sourceId: "00000000-0000-4000-8000-000000000005",
};

function makeDeps(failTasks = false) {
  const keys = new Set<string>();
  const calls: string[] = [];
  const payloads: Array<Record<string, unknown>> = [];
  return {
    calls,
    payloads,
    deps: {
      list: async (kind: string) => {
        calls.push(kind);
        if (failTasks && kind === "taskReminder") throw new Error("db down");
        return [row];
      },
      enqueue: async (input: {
        idempotencyKey: string;
        payload: Record<string, unknown>;
      }) => {
        payloads.push(input.payload);
        const duplicate = keys.has(input.idempotencyKey);
        keys.add(input.idempotencyKey);
        return { duplicate };
      },
    },
  };
}

test("each date trigger is scanned once per day and enrolls once", async () => {
  resetDatedScansForTests();
  const { deps, calls, payloads } = makeDeps();
  const morning = new Date("2026-12-11T06:00:00Z");
  const first = await enqueueDatedWorkflows(morning, deps as never);
  const all = [
    "taskReminder",
    "customDateReminder",
    "scheduler",
    "contactEngagementScore",
  ];
  assert.deepEqual(first.scanned, all);
  assert.equal(first.enqueued, 4);
  assert.deepEqual(
    payloads.map((p) => p["triggerKind"]),
    all,
  );
  // Same day: nothing to scan.
  const again = await enqueueDatedWorkflows(
    new Date("2026-12-11T18:00:00Z"),
    deps as never,
  );
  assert.deepEqual(again, { scanned: [], enqueued: 0, failed: [] });
  assert.equal(calls.length, 4);
  // A restarted worker rescans, but the dated keys make every row a duplicate.
  resetDatedScansForTests();
  assert.equal(
    (await enqueueDatedWorkflows(morning, deps as never)).enqueued,
    0,
  );
});

test("one failing scan does not block the other and is retried", async () => {
  resetDatedScansForTests();
  const failing = makeDeps(true);
  const now = new Date("2026-12-11T06:00:00Z");
  const first = await enqueueDatedWorkflows(now, failing.deps as never);
  assert.deepEqual(first.failed, ["taskReminder"]);
  assert.deepEqual(first.scanned, [
    "customDateReminder",
    "scheduler",
    "contactEngagementScore",
  ]);
  const healthy = makeDeps();
  const retry = await enqueueDatedWorkflows(now, healthy.deps as never);
  assert.deepEqual(retry.scanned, ["taskReminder"]);
});

test("the key separates triggers, sources and days", () => {
  const base = { kind: "taskReminder" as const, row, day: "2026-12-11" };
  const key = datedIdempotencyKey(base);
  assert.notEqual(key, datedIdempotencyKey({ ...base, day: "2026-12-12" }));
  assert.notEqual(
    key,
    datedIdempotencyKey({ ...base, row: { ...row, nodeId: "other" } }),
  );
  assert.notEqual(
    key,
    datedIdempotencyKey({ ...base, row: { ...row, sourceId: "other" } }),
  );
});

test("an engagement score enrolls a contact once ever, not once per day", () => {
  const base = { kind: "contactEngagementScore" as const, row };
  assert.equal(
    datedIdempotencyKey({ ...base, day: "2026-12-11" }),
    datedIdempotencyKey({ ...base, day: "2027-01-02" }),
  );
});

test("a dated scan pages past the first page of rows", async () => {
  resetDatedScansForTests();
  const total = 2000 + 5;
  const offsets: number[] = [];
  const deps = {
    list: async (
      kind: string,
      _day: string,
      page: { offset: number; limit: number },
    ) => {
      if (kind !== "taskReminder") return [];
      offsets.push(page.offset);
      const count = Math.max(0, Math.min(page.limit, total - page.offset));
      return Array.from({ length: count }, (_, index) => ({
        ...row,
        contactId: `contact-${page.offset + index}`,
      }));
    },
    enqueue: async () => ({ duplicate: false }),
  };
  const result = await enqueueDatedWorkflows(
    new Date("2026-12-11T06:00:00Z"),
    deps as never,
  );
  assert.equal(result.enqueued, total);
  assert.deepEqual(offsets, [0, 2000]);
});
