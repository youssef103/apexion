import assert from "node:assert/strict";
import test from "node:test";
import { Temporal } from "temporal-polyfill";
import { CalendarNotConnectedError } from "../../../../packages/shared/src/errors.ts";
import type { GoogleCalendarFetch } from "../google-calendar/client.ts";
import { GoogleCalendarConnectionInvalidError } from "../google-calendar/tokens.ts";
import {
  CalendarProviderError,
  type CalendarEventInput,
} from "./calendar-provider.ts";
import { googleCalendarAdapter } from "./google-calendar-adapter.ts";

const eventBody = {
  id: "event-1",
  etag: '"etag-1"',
  start: { dateTime: "2026-12-01T10:00:00Z" },
  end: { dateTime: "2026-12-01T10:30:00Z" },
  hangoutLink: "https://meet.google.com/abc-defg-hij",
  conferenceData: {
    createRequest: {
      requestId: "appointment-1",
      status: { statusCode: "success" },
    },
  },
};

test("Google adapter routes availability and event operations through its fetch", async () => {
  const requests: Array<{ url: URL; init?: RequestInit }> = [];
  const fetchImpl: GoogleCalendarFetch = async (input, init) => {
    const url = input instanceof URL ? input : new URL(input.toString());
    requests.push({ url, init });
    if (url.pathname.endsWith("/freeBusy")) {
      return Response.json({
        calendars: {
          primary: {
            busy: [
              { start: "2026-12-01T11:00:00Z", end: "2026-12-01T12:00:00Z" },
            ],
          },
        },
      });
    }
    if (init?.method === "DELETE") return new Response(null, { status: 204 });
    return Response.json(eventBody);
  };
  const adapter = googleCalendarAdapter("access-token", fetchImpl);
  const event: CalendarEventInput = {
    title: "Intro call",
    start: { dateTime: "2026-12-01T10:00:00Z", timeZone: "UTC" },
    end: { dateTime: "2026-12-01T10:30:00Z", timeZone: "UTC" },
    id: "event-1",
    meetingRequestId: "appointment-1",
  };

  const created = await adapter.events.createEvent(event);
  const fetched = await adapter.events.getEvent("event-1");
  const patched = await adapter.events.patchEvent(
    "event-1",
    { title: "Updated call" },
    '"etag-1"',
  );
  const deleted = await adapter.events.deleteEvent("event-1", '"etag-1"');
  const busy = await adapter.busy(
    Temporal.Instant.from("2026-12-01T10:00:00Z").toString(),
    Temporal.Instant.from("2026-12-01T12:00:00Z").toString(),
  );

  assert.equal(created.id, "event-1");
  assert.equal(fetched.conferenceUrl, eventBody.hangoutLink);
  assert.equal(fetched.meetingRequestId, "appointment-1");
  assert.equal(patched.revision, '"etag-1"');
  assert.equal(deleted, "deleted");
  assert.deepEqual(busy, [
    { start: "2026-12-01T11:00:00Z", end: "2026-12-01T12:00:00Z" },
  ]);
  assert.deepEqual(
    requests.map(({ url }) => url.pathname),
    [
      "/calendar/v3/calendars/primary/events",
      "/calendar/v3/calendars/primary/events/event-1",
      "/calendar/v3/calendars/primary/events/event-1",
      "/calendar/v3/calendars/primary/events/event-1",
      "/calendar/v3/freeBusy",
    ],
  );
  assert.ok(
    requests.every(
      ({ init }) =>
        new Headers(init?.headers).get("authorization") ===
        "Bearer access-token",
    ),
  );
  assert.equal(
    requests[2]?.init?.headers &&
      new Headers(requests[2].init.headers).get("if-match"),
    '"etag-1"',
  );
  const createBody = JSON.parse(String(requests[0]?.init?.body)) as {
    summary?: string;
    conferenceData?: { createRequest?: { requestId?: string } };
  };
  assert.equal(createBody.summary, "Intro call");
  assert.equal(
    createBody.conferenceData?.createRequest?.requestId,
    "appointment-1",
  );
  const patchBody = JSON.parse(String(requests[2]?.init?.body)) as {
    summary?: string;
  };
  assert.equal(patchBody.summary, "Updated call");
});

test("Google adapter preserves sanitized provider failures", async () => {
  const fetchImpl: GoogleCalendarFetch = async () =>
    Response.json(
      { error: { errors: [{ reason: "backendError" }] } },
      { status: 503 },
    );
  const adapter = googleCalendarAdapter("access-token", fetchImpl);

  await assert.rejects(
    adapter.events.getEvent("event-1"),
    (error: unknown) =>
      error instanceof CalendarProviderError &&
      error.kind === "unavailable" &&
      error.message === "Google Calendar request failed (HTTP 503).",
  );
});

test("workspace calendar uses workspace credentials and distinguishes disconnects from transient errors", async (t) => {
  const transientError = new Error("Temporary connection failure");
  t.mock.module("@systemcraft/shared", {
    namedExports: { CalendarNotConnectedError },
  });
  t.mock.module("../google-calendar/connection.ts", {
    namedExports: {
      GoogleCalendarConnectionInvalidError,
      async googleCalendarAccessTokenForWorkspace(workspaceId: string) {
        if (workspaceId === "connected") return "workspace-token";
        if (workspaceId === "disconnected") {
          throw new GoogleCalendarConnectionInvalidError("Reconnect required");
        }
        throw transientError;
      },
    },
  });
  const request = t.mock.method(
    globalThis,
    "fetch",
    async (_url: URL, init: RequestInit) => {
      assert.equal(
        new Headers(init.headers).get("authorization"),
        "Bearer workspace-token",
      );
      return Response.json(eventBody);
    },
  );

  const { calendarForWorkspace } = await import("./workspace-calendar.ts");
  const calendar = await calendarForWorkspace("connected");
  assert.equal((await calendar.events.getEvent("event-1")).id, "event-1");
  await assert.rejects(
    calendarForWorkspace("disconnected"),
    CalendarNotConnectedError,
  );
  await assert.rejects(
    calendarForWorkspace("transient"),
    (error) => error === transientError,
  );
  assert.equal(request.mock.callCount(), 1);
});
