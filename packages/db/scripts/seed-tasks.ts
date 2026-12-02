#!/usr/bin/env -S node
/* Idempotent demo seed for task boards: a second board, extra column, tags,
 * and tasks spread across columns with priorities, due dates, and tags.
 * Re-running it only adds what's missing (matched by title/name). */
import type { CrmTaskBoardValue } from "../src/tasks";
import { readFileSync } from "node:fs";
import { Temporal } from "temporal-polyfill";

for (const line of readFileSync("../../apps/web/.env.local", "utf8").split(
  "\n",
)) {
  const match = line.trim().match(/^([A-Z0-9_]+)=(.*)$/);
  if (match)
    process.env[match[1]] ??= match[2].replace(/^["']|["']$/g, "").trim();
}
process.env["DATABASE_URL"] ??= process.env["DATABASE_URL_UNPOOLED"];

const db = await import("../src/index.ts");

const now = Temporal.Now.instant();
const daysFromNow = (days: number) =>
  now.add({ hours: days * 24 }).toString({ smallestUnit: "second" });

// The demo workspaces share this database; target the one whose CRM already
// has tasks (the owner's active workspace), not merely the first row.
const anchor = await db
  .getDb()
  .orm.public.CrmTask.select("id", "workspaceId")
  .where({ title: "Send proposal" })
  .first();
const allWorkspaces = await db
  .getDb()
  .orm.public.Workspace.select("id", "name", "createdAt")
  .all();
allWorkspaces.sort((a, b) =>
  String(a.createdAt).localeCompare(String(b.createdAt)),
);
const target =
  (anchor &&
    allWorkspaces.find((ws) => ws.id === anchor.workspaceId)) ||
  allWorkspaces[0];
if (!target) {
  console.error("no workspace found");
  process.exit(1);
}
const workspaceId = target.id;
console.log(`target workspace: ${target.name}`);
const log = (label: string) => console.log(`ok - ${label}`);

// Undo any earlier run that landed on a different workspace.
const SEED_TITLES = [
  "Chase the signed contract back",
  "Send the Q3 pricing one-pager",
  "Renew Harbor Dental's plan",
  "Prep the demo for Meridian Realty",
  "Draft the win-back email",
  "Collect onboarding documents",
  "Kickoff call with the new account",
  "Set up the payment link",
  "Waiting on brand assets",
  "Welcome sequence reviewed",
];
for (const ws of allWorkspaces) {
  if (ws.id === workspaceId) continue;
  for (const title of SEED_TITLES) {
    const stray = await db
      .getDb()
      .orm.public.CrmTask.select("id")
      .where({ workspaceId: ws.id, title })
      .first();
    if (stray) await db.deleteTask(ws.id, stray.id);
  }
  const boards = await db
    .getDb()
    .orm.public.CrmTaskBoard.select("id", "name")
    .where({ workspaceId: ws.id })
    .all();
  const extra = boards.find((board) => board.name === "Client onboarding");
  if (extra) {
    try {
      await db.deleteTaskBoard(ws.id, extra.id);
    } catch {
      // A board holding tasks was not ours to delete; leave it.
    }
  }
}

// -- Tags -------------------------------------------------------------------
const tagNames = ["VIP", "Follow-up", "Payment"];
const tagIdsByName = new Map<string, string>();
for (const name of tagNames) {
  const found = await db
    .getDb()
    .orm.public.CrmTag.select("id")
    .where({ workspaceId, name })
    .first();
  if (found) {
    tagIdsByName.set(name, found.id);
    continue;
  }
  const created = await db
    .getDb()
    .orm.public.CrmTag.select("id")
    .create({ workspaceId, name });
  tagIdsByName.set(name, created.id);
  log(`tag ${name}`);
}

// -- Contacts and one assignee ----------------------------------------------
const contacts = await db
  .getDb()
  .orm.public.CrmContact.select("id", "name")
  .where({ workspaceId })
  .orderBy((c) => c.createdAt.asc())
  .all();
const member =
  (await db
    .getDb()
    .orm.public.Member.select("id")
    .where({ workspaceId, role: "owner" })
    .first()) ??
  (await db
    .getDb()
    .orm.public.Member.select("id")
    .where({ workspaceId })
    .first());

// -- Boards -------------------------------------------------------------------
const boards = await db.listTaskBoards(workspaceId);
const defaultBoard = boards[0];
if (!defaultBoard) {
  console.error("the default task board was not ensured");
  process.exit(1);
}

let onboardingBoard = boards.find(
  (board) => board.name === "Client onboarding",
);
if (!onboardingBoard) {
  onboardingBoard = await db.createTaskBoard(workspaceId, {
    name: "Client onboarding",
  });
  log("board Client onboarding");
}
const hasWaiting = onboardingBoard.columns.some(
  (column) => column.name === "Waiting on client",
);
const waitingAfterDone = (() => {
  const waiting = onboardingBoard?.columns.find(
    (column) => column.name === "Waiting on client",
  );
  const terminal = onboardingBoard?.columns.find(
    (column) => column.terminal,
  );
  return !!waiting && !!terminal && waiting.position > terminal.position;
})();
if (waitingAfterDone && onboardingBoard) {
  const waiting = onboardingBoard.columns.find(
    (column) => column.name === "Waiting on client",
  );
  if (waiting) await db.deleteTaskColumn(workspaceId, waiting.id);
  await db.createTaskColumn(workspaceId, {
    boardId: onboardingBoard.id,
    name: "Waiting on client",
  });
  log("column Waiting on client reordered before Done");
} else if (!hasWaiting && onboardingBoard) {
  await db.createTaskColumn(workspaceId, {
    boardId: onboardingBoard.id,
    name: "Waiting on client",
  });
  onboardingBoard = (await db.listTaskBoards(workspaceId)).find(
    (board) => board.id === onboardingBoard.id,
  );
  log("column Waiting on client");
}

const lane = (
  board: CrmTaskBoardValue,
  wanted: "first" | "in_progress" | "waiting" | "terminal",
) => {
  const open = board.columns.filter((column) => !column.terminal);
  switch (wanted) {
    case "first":
      return open[0] ?? null;
    case "in_progress":
      return open[1] ?? open[0] ?? null;
    case "waiting":
      return (
        board.columns.find((column) => column.name === "Waiting on client") ??
        null
      );
    case "terminal":
      return board.columns.find((column) => column.terminal) ?? null;
  }
};

// -- Tasks -------------------------------------------------------------------
type SeedTask = {
  title: string;
  description?: string;
  board: "default" | "onboarding";
  column: "first" | "in_progress" | "waiting" | "terminal";
  priority: "none" | "low" | "medium" | "high" | "urgent";
  due?: string;
  tags?: string[];
  contact?: number;
  contactCount?: number;
};

const seedTasks: SeedTask[] = [
  {
    title: "Chase the signed contract back",
    description: "Second reminder; escalate to the owner if it stays unsigned.",
    board: "default",
    column: "first",
    priority: "urgent",
    due: daysFromNow(-2),
    tags: ["Follow-up", "VIP"],
  },
  {
    title: "Send the Q3 pricing one-pager",
    board: "default",
    column: "first",
    priority: "high",
    due: daysFromNow(2),
    tags: ["VIP"],
    contactCount: 2,
  },
  {
    title: "Renew Harbor Dental's plan",
    description: "The term ends this month; confirm the seat count first.",
    board: "default",
    column: "first",
    priority: "medium",
    due: daysFromNow(9),
    tags: ["Payment"],
  },
  {
    title: "Prep the demo for Meridian Realty",
    board: "default",
    column: "in_progress",
    priority: "high",
    due: daysFromNow(0),
  },
  {
    title: "Draft the win-back email",
    description: "Reference the last two support tickets, keep it short.",
    board: "default",
    column: "in_progress",
    priority: "low",
    due: daysFromNow(4),
    tags: ["Follow-up"],
  },
  {
    title: "Collect onboarding documents",
    board: "default",
    column: "terminal",
    priority: "medium",
    due: daysFromNow(-6),
  },
  {
    title: "Kickoff call with the new account",
    board: "onboarding",
    column: "in_progress",
    priority: "high",
    due: daysFromNow(0),
    tags: ["VIP"],
  },
  {
    title: "Set up the payment link",
    board: "onboarding",
    column: "first",
    priority: "urgent",
    due: daysFromNow(-1),
    tags: ["Payment"],
  },
  {
    title: "Waiting on brand assets",
    description: "Logo files were requested twice; nudge again Friday.",
    board: "onboarding",
    column: "waiting",
    priority: "medium",
  },
  {
    title: "Welcome sequence reviewed",
    board: "onboarding",
    column: "terminal",
    priority: "none",
    due: daysFromNow(-10),
  },
];

const existing = await db.listTasks(workspaceId);
const byTitle = new Map(existing.map((task) => [task.title, task]));
const finalBoards = await db.listTaskBoards(workspaceId);
const boardFor = (seed: SeedTask) =>
  finalBoards.find((board) =>
    seed.board === "default"
      ? board.id === defaultBoard.id
      : board.id === onboardingBoard?.id,
  ) ?? null;

for (const seed of seedTasks) {
  const board = boardFor(seed);
  const column = board ? lane(board, seed.column) : null;
  const picked =
    contacts.length === 0
      ? []
      : [
          ...(seed.contactCount
            ? contacts.slice(0, seed.contactCount)
            : [contacts[seed.contact ?? 0]]),
        ].map((contact) => (contact ? contact.id : undefined));
  const contactIds = picked.filter((id): id is string => id !== undefined);
  const tagIds = (seed.tags ?? [])
    .map((name) => tagIdsByName.get(name))
    .filter((id): id is string => id !== undefined);
  const current = byTitle.get(seed.title);
  if (current) {
    // Reconcile placement and attributes so the demo stays on message.
    await db.updateTask(workspaceId, current.id, {
      priority: seed.priority,
      ...(seed.due ? { dueAt: Temporal.Instant.from(seed.due) } : {}),
      ...(column ? { columnId: column.id } : {}),
      ...(member ? { assigneeId: member.id } : {}),
      contactIds,
      tagIds,
    });
    continue;
  }
  const created = await db.createTask(workspaceId, {
    title: seed.title,
    ...(seed.description ? { description: seed.description } : {}),
    ...(seed.due ? { dueAt: Temporal.Instant.from(seed.due) } : {}),
    priority: seed.priority,
    ...(column ? { columnId: column.id } : {}),
    ...(member ? { assigneeId: member.id } : {}),
    contactIds,
    tagIds,
  });
  log(`task ${created.title} → ${column?.name ?? "default"}`);
}

console.log("seed-tasks: done");
