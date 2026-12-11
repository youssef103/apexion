import type {
  DatedEnrollmentRow,
  EnrollmentPage,
  enqueueWorkflowJob,
} from "@systemcraft/db";

type DatedKind =
  | "taskReminder"
  | "customDateReminder"
  | "scheduler"
  | "contactEngagementScore";

const DATED_KINDS: readonly DatedKind[] = [
  "taskReminder",
  "customDateReminder",
  "scheduler",
  "contactEngagementScore",
];

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** Rows read per query, by kind; each scan pages until a short page. */
const PAGE_SIZE: Record<DatedKind, number> = {
  taskReminder: 2000,
  customDateReminder: 2000,
  scheduler: 2000,
  contactEngagementScore: 2000,
};
/** Upper bound on pages per kind and day, so a runaway scan still ends. */
const MAX_PAGES = 100;

/** A score trigger enrolls a contact once ever; the others once per day. */
const ONCE_EVER: readonly DatedKind[] = ["contactEngagementScore"];

type Deps = {
  list: (
    kind: DatedKind,
    day: string,
    page: Required<EnrollmentPage>,
  ) => Promise<DatedEnrollmentRow[]>;
  enqueue: (
    input: Parameters<typeof enqueueWorkflowJob>[0],
  ) => Promise<{ duplicate: boolean }>;
};

// Loaded on first use so the scan's logic can be tested without a database.
const defaultDeps: Deps = {
  list: async (kind, day, page) => {
    const db = await import("@systemcraft/db");
    switch (kind) {
      case "taskReminder":
        return db.listTaskReminderEnrollments(day, page);
      case "customDateReminder":
        return db.listCustomDateEnrollments(day, page);
      case "scheduler": {
        const date = new Date(`${day}T00:00:00Z`);
        return db.listSchedulerEnrollments(
          {
            weekday: WEEKDAYS[date.getUTCDay()]!,
            dayOfMonth: date.getUTCDate(),
          },
          page,
        );
      }
      case "contactEngagementScore":
        return db.listEngagementScoreEnrollments(page);
    }
  },
  enqueue: async (input) =>
    (await import("@systemcraft/db")).enqueueWorkflowJob(input),
};

/**
 * One enrollment per trigger step, source (task or field), contact and day.
 * The date is in the key, so rescans and restarts never enroll twice.
 */
export function datedIdempotencyKey(input: {
  kind: DatedKind;
  row: Pick<
    DatedEnrollmentRow,
    "workflowId" | "nodeId" | "sourceId" | "contactId"
  >;
  day: string;
}): string {
  const { row } = input;
  const when = ONCE_EVER.includes(input.kind) ? "once" : input.day;
  return `${input.kind}:${row.workflowId}:${row.nodeId}:${row.sourceId}:${row.contactId}:${when}`;
}

/** The UTC day each kind was last scanned by this worker; a restart rescans once. */
const lastScannedDay = new Map<DatedKind, string>();

export function resetDatedScansForTests(): void {
  lastScannedDay.clear();
}

/**
 * Once per UTC day, enrolls contacts for the date-based triggers: open tasks
 * that fall due and custom date fields that come up. Each kind is scanned and
 * retried on its own, so one failing query never blocks the other.
 */
export async function enqueueDatedWorkflows(
  now: Date = new Date(),
  deps: Deps = defaultDeps,
): Promise<{ scanned: DatedKind[]; enqueued: number; failed: DatedKind[] }> {
  const day = now.toISOString().slice(0, 10);
  const scanned: DatedKind[] = [];
  const failed: DatedKind[] = [];
  let enqueued = 0;
  for (const kind of DATED_KINDS) {
    if (lastScannedDay.get(kind) === day) continue;
    try {
      const limit = PAGE_SIZE[kind];
      for (let index = 0; index < MAX_PAGES; index += 1) {
        const rows = await deps.list(kind, day, {
          offset: index * limit,
          limit,
        });
        enqueued += await enqueueDatedRows(kind, rows, day, deps);
        if (rows.length < limit) break;
      }
      lastScannedDay.set(kind, day);
      scanned.push(kind);
    } catch {
      failed.push(kind);
    }
  }
  return { scanned, enqueued, failed };
}

async function enqueueDatedRows(
  kind: DatedKind,
  rows: readonly DatedEnrollmentRow[],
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
        triggerKind: kind,
        contactKey: row.contactId,
        contact: { name: row.contactName },
        data: { date: day, sourceId: row.sourceId },
      },
      idempotencyKey: datedIdempotencyKey({ kind, row, day }),
    });
    if (!result.duplicate) enqueued += 1;
  }
  return enqueued;
}
