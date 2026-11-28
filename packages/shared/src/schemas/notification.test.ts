import assert from "node:assert/strict";
import test from "node:test";
import {
  listNotificationsInputSchema,
  notificationKeys,
  notificationParamsSchema,
  notificationSchema,
  NOTIFICATION_TYPES,
} from "./notification.ts";

const id = "2b1f5f4c-3f8a-4b2e-9f1a-6c7d8e9a0b12";

const record = {
  id,
  workspaceId: id,
  recipientMemberId: id,
  type: "handoff",
  titleKey: "notifications.handoff.title",
  bodyKey: "notifications.handoff.body",
  params: { conversationId: id },
  entityType: "conversation",
  entityId: id,
  readAt: null,
  createdAt: "2026-11-28T08:00:00.000Z",
};

test("a saved notification carries keys, params, and nullable read state", () => {
  assert.deepEqual(notificationSchema.parse(record), record);
  const read = { ...record, readAt: "2026-11-28T09:00:00.000Z" };
  assert.deepEqual(notificationSchema.parse(read), read);
});

test("params accept only interpolation scalars", () => {
  assert.deepEqual(notificationParamsSchema.parse({ name: "Acme", count: 2 }), {
    name: "Acme",
    count: 2,
  });
  assert.equal(
    notificationParamsSchema.safeParse({ nested: { id } }).success,
    false,
  );
  assert.equal(notificationParamsSchema.safeParse({ id: [id] }).success, false);
  assert.equal(notificationParamsSchema.safeParse({ ok: true }).success, false);
});

test("list input validates filters and bounds and applies defaults", () => {
  assert.deepEqual(listNotificationsInputSchema.parse({}), {
    filter: "all",
    limit: 50,
    offset: 0,
  });
  assert.deepEqual(
    listNotificationsInputSchema.parse({
      filter: "unread",
      limit: 10,
      offset: 5,
    }),
    { filter: "unread", limit: 10, offset: 5 },
  );
  assert.equal(
    listNotificationsInputSchema.safeParse({ filter: "archived" }).success,
    false,
  );
  assert.equal(
    listNotificationsInputSchema.safeParse({ limit: 0 }).success,
    false,
  );
  assert.equal(
    listNotificationsInputSchema.safeParse({ limit: 101 }).success,
    false,
  );
  assert.equal(
    listNotificationsInputSchema.safeParse({ offset: -1 }).success,
    false,
  );
});

test("every notification type has a stable title and body key", () => {
  const keys = new Set<string>();
  for (const type of NOTIFICATION_TYPES) {
    const pair = notificationKeys(type);
    assert.match(pair.titleKey, /^notifications\.[A-Za-z]+\.title$/);
    assert.match(pair.bodyKey, /^notifications\.[A-Za-z]+\.body$/);
    assert.equal(keys.has(pair.titleKey), false);
    assert.equal(keys.has(pair.bodyKey), false);
    keys.add(pair.titleKey);
    keys.add(pair.bodyKey);
  }
});
