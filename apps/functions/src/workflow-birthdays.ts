import type {
  BirthdayEnrollmentRow,
  EnrollmentPage,
  enqueueWorkflowJob,
} from "@systemcraft/db";

/** Rows read per query; the scan pages until a short page. */
export const BIRTHDAY_PAGE = 2000;
/** Upper bound on pages per day, so a runaway scan still ends. */
const MAX_PAGES = 100;

/**
 * Which stored birth dates count as "today" for the birthday trigger.
 * Dates are compared as UTC month and day, the same way the app shows them.
 * A 29 February birthday is celebrated on 28 February in non-leap years.
 */
export function birthdayMonthDays(now: Date): string[] {
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  const today = `${month}-${day}`;
  const year = now.getUTCFullYear();
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return today === "02-28" && !leap ? ["02-28", "02-29"] : [today];
}

/** One birthday enrollment per workflow, contact and calendar day. */
export function birthdayIdempotencyKey(input: {
  workflowId: string;
  contactId: string;
  now: Date;
}): string {
  return `birthday:${input.workflowId}:${input.contactId}:${input.now.toISOString().slice(0, 10)}`;
}

type Deps = {
  list: (
    monthDays: readonly string[],
    page: Required<EnrollmentPage>,
  ) => Promise<BirthdayEnrollmentRow[]>;
  enqueue: (
    input: Parameters<typeof enqueueWorkflowJob>[0],
  ) => Promise<{ duplicate: boolean }>;
};

// Loaded on first use so the scan's logic can be tested without a database.
const defaultDeps: Deps = {
  list: async (monthDays, page) =>
    (await import("@systemcraft/db")).listBirthdayEnrollments(monthDays, page),
  enqueue: async (input) =>
    (await import("@systemcraft/db")).enqueueWorkflowJob(input),
};

/** The UTC day last scanned by this worker; a restart just rescans once. */
let lastScannedDay = "";

export function resetBirthdayScanForTests(): void {
  lastScannedDay = "";
}

/**
 * Once per UTC day, enrolls every contact whose birthday is today into each
 * published workflow with a birthday trigger. The key carries the date, so a
 * rescan, a second worker or a restart never enrolls the same contact twice.
 */
export async function enqueueBirthdayWorkflows(
  now: Date = new Date(),
  deps: Deps = defaultDeps,
): Promise<{ scanned: boolean; enqueued: number }> {
  const day = now.toISOString().slice(0, 10);
  if (lastScannedDay === day) return { scanned: false, enqueued: 0 };
  const monthDays = birthdayMonthDays(now);
  let enqueued = 0;
  for (let index = 0; index < MAX_PAGES; index += 1) {
    const rows = await deps.list(monthDays, {
      offset: index * BIRTHDAY_PAGE,
      limit: BIRTHDAY_PAGE,
    });
    enqueued += await enqueueBirthdayRows(rows, now, day, deps);
    if (rows.length < BIRTHDAY_PAGE) break;
  }
  // Only a complete pass counts; a thrown error above retries on the next tick.
  lastScannedDay = day;
  return { scanned: true, enqueued };
}

async function enqueueBirthdayRows(
  rows: readonly BirthdayEnrollmentRow[],
  now: Date,
  day: string,
  deps: Deps,
): Promise<number> {
  let enqueued = 0;
  for (const row of rows) {
    const result = await deps.enqueue({
      workspaceId: row.workspaceId,
      workflowId: row.workflowId,
      enrollmentId: null,
      runId: null,
      kind: "enroll",
      payload: {
        workflowId: row.workflowId,
        publishedVersion: row.publishedVersion,
        triggerKind: "birthdayReminder",
        contactKey: row.contactId,
        contact: { name: row.contactName },
        data: { date: day },
      },
      idempotencyKey: birthdayIdempotencyKey({
        workflowId: row.workflowId,
        contactId: row.contactId,
        now,
      }),
    });
    if (!result.duplicate) enqueued += 1;
  }
  return enqueued;
}
