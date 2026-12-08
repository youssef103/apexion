import assert from "node:assert/strict";
import { test } from "node:test";
import { createAutosaveQueue } from "./autosave-queue.ts";

type Settings = { title: string };

function setup(options: { valid?: () => boolean; fail?: () => boolean } = {}) {
  let current: Settings = { title: "a" };
  const saves: string[] = [];
  const statuses: string[] = [];
  const queue = createAutosaveQueue<Settings>({
    widgetId: "w1",
    initialSerialized: "a",
    parse: () =>
      (options.valid?.() ?? true)
        ? { success: true, settings: current }
        : { success: false },
    serialize: (settings) => settings.title,
    save: async (entry) => {
      if (options.fail?.()) throw new Error("boom");
      saves.push(`${entry.widgetId}:${entry.settings.title}`);
    },
    onStatus: (status) => statuses.push(status),
  });
  return {
    queue,
    saves,
    statuses,
    edit: (title: string) => {
      current = { title };
    },
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("an unchanged form saves nothing and stays idle", () => {
  const { queue, saves, statuses } = setup();
  queue.schedule(0);
  assert.equal(queue.status(), "idle");
  assert.deepEqual(saves, []);
  assert.deepEqual(statuses, ["idle"]);
});

test("an edit is saved after its delay and reported as saved", async () => {
  const { queue, saves, edit } = setup();
  edit("b");
  queue.schedule(5);
  assert.equal(queue.status(), "pending");
  await new Promise((resolve) => setTimeout(resolve, 30));
  await settle();
  assert.deepEqual(saves, ["w1:b"]);
  assert.equal(queue.status(), "saved");
});

test("rapid edits collapse into the newest snapshot", async () => {
  const { queue, saves, edit } = setup();
  edit("b");
  queue.schedule(20);
  edit("c");
  queue.schedule(20);
  await new Promise((resolve) => setTimeout(resolve, 60));
  await settle();
  assert.deepEqual(saves, ["w1:c"]);
});

test("an invalid form is not saved and reads as invalid", () => {
  const { queue, saves } = setup({ valid: () => false });
  queue.schedule(0);
  assert.equal(queue.status(), "invalid");
  assert.deepEqual(saves, []);
});

test("a failed save reports failed and retry sends it again", async () => {
  let failing = true;
  const { queue, saves, edit } = setup({ fail: () => failing });
  edit("b");
  queue.schedule(0);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settle();
  assert.equal(queue.status(), "failed");
  failing = false;
  queue.sendNow();
  await settle();
  await settle();
  assert.deepEqual(saves, ["w1:b"]);
  assert.equal(queue.status(), "saved");
});

test("leaving the page sends a pending edit and drops the timer", async () => {
  const { queue, saves, edit } = setup();
  edit("b");
  queue.schedule(10_000);
  queue.dispose();
  await settle();
  await settle();
  assert.deepEqual(saves, ["w1:b"]);
});

test("leaving the page with nothing pending sends nothing", async () => {
  const { queue, saves } = setup();
  queue.dispose();
  await settle();
  assert.deepEqual(saves, []);
});
