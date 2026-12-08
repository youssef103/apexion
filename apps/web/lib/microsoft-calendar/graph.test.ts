import assert from "node:assert/strict";
import test from "node:test";
import { CalendarProviderError } from "../../platform/calendar/provider.ts";
import {
  GraphAuthError,
  graphBusy,
  graphEvents,
  listGraphCalendars,
  type GraphFetch,
} from "./graph.ts";

function fake(
  handler: (
    url: string,
    init: { method: string; headers: Record<string, string>; body?: string },
  ) => { status: number; body?: unknown },
) {
  const calls: {
    url: string;
    method: string;
    headers: Record<string, string>;
    body?: string;
  }[] = [];
  const doFetch: GraphFetch = async (url, init) => {
    calls.push({ url, ...init });
    const result = handler(url, init);
    return { status: result.status, json: async () => result.body ?? {} };
  };
  return { calls, doFetch };
}

test("calendars list pages and flags read-only ones", async () => {
  const { doFetch } = fake((url) =>
    url.includes("page2")
      ? {
          status: 200,
          body: { value: [{ id: "c2", name: "Shared", canEdit: false }] },
        }
      : {
          status: 200,
          body: {
            value: [{ id: "c1", name: "Calendar", canEdit: true }],
            "@odata.nextLink": "https://graph.microsoft.com/v1.0/page2",
          },
        },
  );
  assert.deepEqual(await listGraphCalendars("t", doFetch), [
    { id: "c1", name: "Calendar", readOnly: false },
    { id: "c2", name: "Shared", readOnly: true },
  ]);
});

test("busy skips free, working-elsewhere and cancelled, and reads UTC", async () => {
  const { doFetch, calls } = fake(() => ({
    status: 200,
    body: {
      value: [
        {
          showAs: "busy",
          start: { dateTime: "2026-12-09T10:00:00.0000000" },
          end: { dateTime: "2026-12-09T11:00:00.0000000" },
        },
        {
          showAs: "free",
          start: { dateTime: "2026-12-09T12:00:00.0000000" },
          end: { dateTime: "2026-12-09T13:00:00.0000000" },
        },
        {
          showAs: "workingElsewhere",
          start: { dateTime: "2026-12-09T14:00:00.0000000" },
          end: { dateTime: "2026-12-09T15:00:00.0000000" },
        },
        {
          showAs: "busy",
          isCancelled: true,
          start: { dateTime: "2026-12-09T16:00:00.0000000" },
          end: { dateTime: "2026-12-09T17:00:00.0000000" },
        },
        {
          showAs: "tentative",
          start: { dateTime: "2026-12-09T18:00:00.0000000" },
          end: { dateTime: "2026-12-09T19:00:00.0000000" },
        },
      ],
    },
  }));
  const busy = await graphBusy(
    "t",
    ["c1"],
    "2026-12-07T00:00:00Z",
    "2026-12-21T00:00:00Z",
    doFetch,
  );
  assert.deepEqual(busy, [
    { start: "2026-12-09T10:00:00.000Z", end: "2026-12-09T11:00:00.000Z" },
    { start: "2026-12-09T18:00:00.000Z", end: "2026-12-09T19:00:00.000Z" },
  ]);
  assert.equal(calls[0]!.headers["prefer"], 'outlook.timezone="UTC"');
});

test("busy fails closed and auth errors are distinct", async () => {
  await assert.rejects(
    graphBusy("t", ["c1"], "a", "b", fake(() => ({ status: 500 })).doFetch),
    CalendarProviderError,
  );
  await assert.rejects(
    graphBusy("t", ["c1"], "a", "b", fake(() => ({ status: 401 })).doFetch),
    GraphAuthError,
  );
});

test("create is idempotent per appointment and requests Teams for remote meetings", async () => {
  let existing: Record<string, unknown> | null = null;
  const { doFetch, calls } = fake((url, init) => {
    if (init.method === "GET" && url.includes("$filter"))
      return { status: 200, body: { value: existing ? [existing] : [] } };
    if (init.method === "POST") {
      existing = {
        id: "AAMk-long-graph-id",
        "@odata.etag": 'W/"x"',
        start: { dateTime: "2026-12-09T10:00:00.0000000" },
        end: { dateTime: "2026-12-09T10:30:00.0000000" },
        onlineMeeting: {
          joinUrl: "https://teams.microsoft.com/l/meetup-join/1",
        },
      };
      return { status: 201, body: existing };
    }
    return { status: 400 };
  });
  const client = graphEvents("t", "c1", doFetch);
  const key = client.eventIdForAppointment(
    "11111111-2222-3333-4444-555555555555",
  );
  assert.equal(key, "11111111222233334444555555555555");
  const created = await client.createEvent({
    id: key,
    title: "Intro",
    start: { dateTime: "2026-12-09T10:00:00Z" },
    end: { dateTime: "2026-12-09T10:30:00Z" },
    meetingRequestId: key,
  });
  assert.equal(
    created.conferenceUrl,
    "https://teams.microsoft.com/l/meetup-join/1",
  );
  assert.equal(created.conferenceStatus, "success");
  const post = JSON.parse(calls.find((c) => c.method === "POST")!.body!);
  assert.equal(post.isOnlineMeeting, true);
  assert.equal(post.transactionId, key);
  assert.equal(post.start.dateTime, "2026-12-09T10:00:00");
  await assert.rejects(
    client.createEvent({
      id: key,
      title: "Intro",
      start: { dateTime: "2026-12-09T10:00:00Z" },
      end: { dateTime: "2026-12-09T10:30:00Z" },
    }),
    (e: unknown) =>
      e instanceof CalendarProviderError && e.kind === "already_exists",
  );
  assert.equal((await client.getEvent(key)).id, "AAMk-long-graph-id");
});

test("a requested meeting with no join link reports failure; patch, conflict and delete map errors", async () => {
  const noTeams = fake((_u, init) =>
    init.method === "GET"
      ? { status: 200, body: { value: [] } }
      : {
          status: 201,
          body: {
            id: "e1",
            "@odata.etag": "v1",
            start: { dateTime: "2026-12-09T10:00:00" },
            end: { dateTime: "2026-12-09T10:30:00" },
          },
        },
  );
  const created = await graphEvents("t", "c1", noTeams.doFetch).createEvent({
    id: "k".repeat(32),
    title: "x",
    start: { dateTime: "2026-12-09T10:00:00Z" },
    end: { dateTime: "2026-12-09T10:30:00Z" },
    meetingRequestId: "m",
  });
  assert.equal(created.conferenceStatus, "failure");

  const status = (code: number) =>
    graphEvents("t", "c1", fake(() => ({ status: code, body: {} })).doFetch);
  await assert.rejects(
    status(412).patchEvent("e1", { title: "y" }, "v0"),
    (e: unknown) =>
      e instanceof CalendarProviderError && e.kind === "version_conflict",
  );
  assert.equal(await status(404).deleteEvent("e1"), "notFound");
  assert.equal(await status(204).deleteEvent("e1"), "deleted");
  const withAttendee = fake(() => ({
    status: 200,
    body: {
      id: "e1",
      "@odata.etag": "v2",
      start: { dateTime: "2026-12-09T10:00:00" },
      end: { dateTime: "2026-12-09T10:30:00" },
    },
  }));
  await graphEvents("t", "c1", withAttendee.doFetch).patchEvent(
    "e1",
    { attendees: [{ email: "v@example.com", displayName: "Visitor" }] },
    "v1",
  );
  const sent = JSON.parse(withAttendee.calls[0]!.body!);
  assert.deepEqual(sent.attendees, [
    {
      emailAddress: { address: "v@example.com", name: "Visitor" },
      type: "required",
    },
  ]);
  assert.equal(withAttendee.calls[0]!.headers["if-match"], "v1");
});
