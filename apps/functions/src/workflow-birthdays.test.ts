import assert from "node:assert/strict";
import test from "node:test";
import {
  BIRTHDAY_PAGE,
  birthdayIdempotencyKey,
  birthdayMonthDays,
  enqueueBirthdayWorkflows,
  resetBirthdayScanForTests,
} from "./workflow-birthdays.ts";

const row = {
  workspaceId: "00000000-0000-4000-8000-000000000001",
  workflowId: "00000000-0000-4000-8000-000000000002",
  publishedVersion: 3,
  contactId: "00000000-0000-4000-8000-000000000003",
  contactName: "Ada",
};

test("birthday scan enrolls each contact once per day", async () => {
  resetBirthdayScanForTests();
  const keys = new Set<string>();
  const asked: string[][] = [];
  const deps = {
    list: async (days: readonly string[]) => {
      asked.push([...days]);
      return [row];
    },
    enqueue: async (input: { idempotencyKey: string }) => {
      const duplicate = keys.has(input.idempotencyKey);
      keys.add(input.idempotencyKey);
      return { duplicate };
    },
  };
  const morning = new Date("2026-12-11T06:00:00Z");
  const first = await enqueueBirthdayWorkflows(morning, deps as never);
  assert.deepEqual(first, { scanned: true, enqueued: 1 });
  assert.deepEqual(asked, [["12-11"]]);
  // Same day: no second scan.
  assert.deepEqual(
    await enqueueBirthdayWorkflows(
      new Date("2026-12-11T18:00:00Z"),
      deps as never,
    ),
    { scanned: false, enqueued: 0 },
  );
  // A restarted worker rescans, but the dated key makes it a duplicate.
  resetBirthdayScanForTests();
  assert.deepEqual(await enqueueBirthdayWorkflows(morning, deps as never), {
    scanned: true,
    enqueued: 0,
  });
  // The next day enrolls again.
  assert.deepEqual(
    await enqueueBirthdayWorkflows(
      new Date("2026-12-12T06:00:00Z"),
      deps as never,
    ),
    { scanned: true, enqueued: 1 },
  );
});

test("a failed scan is retried on the next tick", async () => {
  resetBirthdayScanForTests();
  let calls = 0;
  const deps = {
    list: async () => {
      calls += 1;
      if (calls === 1) throw new Error("db down");
      return [];
    },
    enqueue: async () => ({ duplicate: false }),
  };
  const now = new Date("2026-12-11T06:00:00Z");
  await assert.rejects(enqueueBirthdayWorkflows(now, deps as never));
  assert.deepEqual(await enqueueBirthdayWorkflows(now, deps as never), {
    scanned: true,
    enqueued: 0,
  });
});

test("birthdayMonthDays moves 29 February to 28 February in common years", () => {
  assert.deepEqual(birthdayMonthDays(new Date("2026-02-28T05:00:00Z")), [
    "02-28",
    "02-29",
  ]);
  assert.deepEqual(birthdayMonthDays(new Date("2028-02-28T05:00:00Z")), [
    "02-28",
  ]);
  assert.deepEqual(birthdayMonthDays(new Date("2028-02-29T05:00:00Z")), [
    "02-29",
  ]);
  assert.deepEqual(birthdayMonthDays(new Date("2026-12-01T00:00:00Z")), [
    "12-01",
  ]);
});

test("birthday keys differ per day and contact", () => {
  const base = {
    workflowId: "w",
    contactId: "c",
    now: new Date("2026-12-11T01:00:00Z"),
  };
  assert.equal(birthdayIdempotencyKey(base), "birthday:w:c:2026-12-11");
  assert.notEqual(
    birthdayIdempotencyKey(base),
    birthdayIdempotencyKey({ ...base, now: new Date("2027-12-11T01:00:00Z") }),
  );
});

test("birthday scan pages past the first page of contacts", async () => {
  resetBirthdayScanForTests();
  const total = BIRTHDAY_PAGE + 3;
  const offsets: number[] = [];
  const deps = {
    list: async (
      _days: readonly string[],
      page: { offset: number; limit: number },
    ) => {
      offsets.push(page.offset);
      const count = Math.max(0, Math.min(page.limit, total - page.offset));
      return Array.from({ length: count }, (_, index) => ({
        ...row,
        contactId: `contact-${page.offset + index}`,
      }));
    },
    enqueue: async () => ({ duplicate: false }),
  };
  const result = await enqueueBirthdayWorkflows(
    new Date("2026-12-11T06:00:00Z"),
    deps as never,
  );
  assert.deepEqual(result, { scanned: true, enqueued: total });
  assert.deepEqual(offsets, [0, BIRTHDAY_PAGE]);
});
