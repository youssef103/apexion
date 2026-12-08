import assert from "node:assert/strict";
import test from "node:test";
import { Temporal } from "temporal-polyfill";
import {
  CalendarCannotBookError,
  CalendarNotConnectedError,
  WorkspaceCalendarNotFoundError,
} from "@systemcraft/shared";
import type { GoogleCalendarFetch } from "@/lib/google-calendar/client";
import { GoogleCalendarConnectionInvalidError } from "@/lib/google-calendar/tokens";
import {
  CalendarProviderError,
  type CalendarEventInput,
} from "@/platform/calendar/provider";
import { googleCalendarAdapter } from "./google-calendar-adapter.ts";

/** Stand-ins for the connection store, which these Google-only cases never reach. */
const providerStubs = {
  getProviderConnection: async () => null,
  markProviderConnectionNeedsReconnect: async () => undefined,
  replaceProviderCredentialsIfCurrent: async () => false,
};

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
    namedExports: {
      CalendarCannotBookError,
      CalendarNotConnectedError,
      WorkspaceCalendarNotFoundError,
    },
  });
  t.mock.module("@systemcraft/db", {
    namedExports: { ...providerStubs, listWorkspaceCalendars: async () => [] },
  });
  t.mock.module("@/lib/google-calendar/connection", {
    namedExports: {
      GOOGLE_CALENDAR_ID: "primary",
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

test("workspace calendar checks busy time on every blocking calendar and books on the event calendar", async (t) => {
  t.mock.module("@systemcraft/shared", {
    namedExports: {
      CalendarCannotBookError,
      CalendarNotConnectedError,
      WorkspaceCalendarNotFoundError,
    },
  });
  t.mock.module("@systemcraft/db", {
    namedExports: {
      ...providerStubs,
      listWorkspaceCalendars: async () => [
        {
          id: "id-primary",
          provider: "google",
          externalId: "primary",
          blocksBusy: true,
        },
        {
          provider: "google",
          externalId: "team@example.com",
          blocksBusy: true,
        },
        {
          id: "id-birthdays",
          provider: "google",
          externalId: "birthdays",
          blocksBusy: false,
        },
        {
          id: "id-work@example.com",
          provider: "google",
          externalId: "work@example.com",
          blocksBusy: false,
        },
      ],
    },
  });
  t.mock.module("@/lib/google-calendar/connection", {
    namedExports: {
      GOOGLE_CALENDAR_ID: "primary",
      GoogleCalendarConnectionInvalidError,
      googleCalendarAccessTokenForWorkspace: async () => "workspace-token",
    },
  });
  const urls: string[] = [];
  const freeBusyIds: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    urls.push(url.toString());
    if (url.pathname.endsWith("/freeBusy")) {
      const body = JSON.parse(String(init.body)) as {
        items: Array<{ id: string }>;
      };
      const id = body.items[0]!.id;
      freeBusyIds.push(id);
      return Response.json({
        calendars: {
          [id]: {
            busy:
              id === "team@example.com"
                ? [
                    {
                      start: "2026-12-01T10:00:00Z",
                      end: "2026-12-01T11:00:00Z",
                    },
                  ]
                : [],
          },
        },
      });
    }
    return Response.json(eventBody);
  });

  const { calendarForWorkspace } =
    // @ts-expect-error the query string busts the module cache between tests
    await import("./workspace-calendar.ts?multi-calendar");
  const calendar = await calendarForWorkspace("connected", "work@example.com");
  const busy = await calendar.busy(
    "2026-12-01T00:00:00Z",
    "2026-12-02T00:00:00Z",
  );
  assert.deepEqual(busy, [
    { start: "2026-12-01T10:00:00Z", end: "2026-12-01T11:00:00Z" },
  ]);
  assert.deepEqual([...freeBusyIds].sort(), [
    "primary",
    "team@example.com",
    "work@example.com",
  ]);
  await calendar.events.getEvent("event-1");
  assert.ok(urls.at(-1)!.includes("/calendars/work%40example.com/events/"));
});

test("a type's own calendar wins, read-only calendars never take bookings", async (t) => {
  t.mock.module("@systemcraft/shared", {
    namedExports: {
      CalendarCannotBookError,
      CalendarNotConnectedError,
      WorkspaceCalendarNotFoundError,
    },
  });
  t.mock.module("@systemcraft/db", {
    namedExports: {
      ...providerStubs,
      listWorkspaceCalendars: async () => [
        {
          id: "cal-main",
          provider: "google",
          externalId: "main",
          isDefault: true,
          readOnly: false,
          blocksBusy: true,
        },
        {
          id: "cal-team",
          provider: "google",
          externalId: "team",
          isDefault: false,
          readOnly: false,
          blocksBusy: true,
        },
        {
          id: "cal-holidays",
          provider: "google",
          externalId: "holidays",
          isDefault: false,
          readOnly: true,
          blocksBusy: true,
        },
      ],
    },
  });
  t.mock.module("@/lib/google-calendar/connection", {
    namedExports: {
      GOOGLE_CALENDAR_ID: "primary",
      GoogleCalendarConnectionInvalidError,
      googleCalendarAccessTokenForWorkspace: async () => "token",
    },
  });
  const { defaultBookingCalendarId, assertBookableCalendar } =
    // @ts-expect-error the query string busts the module cache between tests
    await import("./workspace-calendar.ts?type-calendar");
  assert.equal(await defaultBookingCalendarId("w"), "main");
  assert.equal(await defaultBookingCalendarId("w", "cal-team"), "team");
  // A read-only or removed calendar falls back to the default.
  assert.equal(await defaultBookingCalendarId("w", "cal-holidays"), "main");
  assert.equal(await defaultBookingCalendarId("w", "gone"), "main");
  await assertBookableCalendar("w", null);
  await assertBookableCalendar("w", "cal-team");
  await assert.rejects(
    assertBookableCalendar("w", "cal-holidays"),
    CalendarCannotBookError,
  );
  await assert.rejects(
    assertBookableCalendar("w", "gone"),
    WorkspaceCalendarNotFoundError,
  );
});

test("busy time unions Google with a calendar link, and a broken link fails closed", async (t) => {
  class FeedError extends Error {}
  t.mock.module("@systemcraft/shared", {
    namedExports: {
      CalendarCannotBookError,
      CalendarNotConnectedError,
      WorkspaceCalendarNotFoundError,
    },
  });
  t.mock.module("@systemcraft/db", {
    namedExports: {
      ...providerStubs,
      listWorkspaceCalendars: async () => [
        {
          id: "g",
          provider: "google",
          externalId: "primary",
          blocksBusy: true,
          connectionId: null,
          isDefault: true,
          readOnly: false,
        },
        {
          id: "i",
          provider: "ics",
          externalId: "feed-1",
          blocksBusy: true,
          connectionId: "conn-ics",
          isDefault: false,
          readOnly: true,
        },
        {
          id: "j",
          provider: "ics",
          externalId: "feed-2",
          blocksBusy: false,
          connectionId: "conn-off",
          isDefault: false,
          readOnly: true,
        },
      ],
    },
  });
  t.mock.module("@/lib/google-calendar/connection", {
    namedExports: {
      GOOGLE_CALENDAR_ID: "primary",
      GoogleCalendarConnectionInvalidError,
      googleCalendarAccessTokenForWorkspace: async () => "token",
    },
  });
  let feedFails = false;
  const asked: string[] = [];
  t.mock.module("@/lib/calendar-providers/ics-feed", {
    namedExports: {
      IcsFeedError: FeedError,
      async icsFeedBusy(url: string) {
        asked.push(url);
        if (feedFails) throw new FeedError("down");
        return [{ start: "2026-12-01T13:00:00Z", end: "2026-12-01T14:00:00Z" }];
      },
    },
  });
  t.mock.module("@/lib/calendar-providers/access", {
    namedExports: {
      microsoftAccessToken: async () => "ms",
      requireConnection: async (_w: string, id: string) => ({
        id,
        provider: "ics",
      }),
    },
  });
  t.mock.module("@/lib/calendar-providers/credentials", {
    namedExports: {
      ProviderCredentialsInvalidError: class extends Error {},
      icloudCredentialsSchema: {},
      icsCredentialsSchema: {},
      openCredentials: (record: { id: string }) => ({
        url: `https://feeds.example.com/${record.id}.ics`,
      }),
    },
  });
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    if (url.pathname.endsWith("/freeBusy")) {
      return Response.json({
        calendars: {
          primary: {
            busy: [
              { start: "2026-12-01T10:00:00Z", end: "2026-12-01T11:00:00Z" },
            ],
          },
        },
      });
    }
    return Response.json({});
  });
  const { calendarForWorkspace } =
    // @ts-expect-error the query string busts the module cache between tests
    await import("./workspace-calendar.ts?mixed-providers");
  const calendar = await calendarForWorkspace("w");
  const busy = await calendar.busy(
    "2026-12-01T00:00:00Z",
    "2026-12-02T00:00:00Z",
  );
  assert.equal(busy.length, 2);
  // Only the feed set to block busy time is read.
  assert.deepEqual(asked, ["https://feeds.example.com/conn-ics.ics"]);

  feedFails = true;
  await assert.rejects(
    calendar.busy("2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"),
    CalendarNotConnectedError,
  );
  // A link can't hold events, so booking onto it is refused up front.
  await assert.rejects(
    calendarForWorkspace("w", "feed-1"),
    CalendarCannotBookError,
  );
});
