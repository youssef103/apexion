import assert from "node:assert/strict";
import test from "node:test";
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  fetchGoogleFreeBusy,
  getGoogleCalendarEvent,
  GoogleCalendarApiError,
  updateGoogleCalendarEvent,
  type GoogleCalendarEventInput,
} from "./client.ts";

// ---------------------------------------------------------------------------
// Fetch fakes

type RecordedCall = {
  url: string;
  method: string;
  headers: Headers;
  body: string;
};

type FakeFetch = typeof fetch & { calls: RecordedCall[] };

type FetchRoute = {
  urlPrefix: string;
  status: number;
  body?: unknown;
};

/** Routes by URL prefix; unmatched URLs reject with a sentinel secret. */
function fakeFetch(routes: FetchRoute[]): FakeFetch {
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const raw = init?.body;
    const body =
      raw instanceof URLSearchParams
        ? raw.toString()
        : typeof raw === "string"
          ? raw
          : "";
    const url = String(input);
    impl.calls.push({ url, method: init?.method ?? "GET", headers, body });
    const route = routes.find((candidate) =>
      url.startsWith(candidate.urlPrefix),
    );
    if (!route) throw new Error("SENTINEL-unrouted-url");
    if (route.body === undefined)
      return new Response(null, { status: route.status });
    return new Response(JSON.stringify(route.body), {
      status: route.status,
      headers: { "content-type": "application/json" },
    });
  }) as FakeFetch;
  impl.calls = [];
  return impl;
}

function rejectingFetch(error: unknown): typeof fetch {
  return (async () => {
    throw error;
  }) as typeof fetch;
}

const ACCESS = "access-token";
const CALENDAR_ID = "primary";

const EVENT_INPUT: GoogleCalendarEventInput = {
  summary: "Consultation with Ada",
  description: "Reschedule: https://app.example.com/self-service/t",
  start: { dateTime: "2026-11-20T09:00:00Z" },
  end: { dateTime: "2026-11-20T09:30:00Z" },
  attendees: [{ email: "ada@example.com", displayName: "Ada Lovelace" }],
  conferenceRequestId: "sc-appointment-1",
};

function eventResponse(overrides: Record<string, unknown> = {}) {
  return {
    id: "evt-1",
    etag: '"etag-1"',
    status: "confirmed",
    summary: EVENT_INPUT.summary,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// freeBusy

test("fetchGoogleFreeBusy posts the window and calendar and returns busy intervals", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://www.googleapis.com/calendar/v3/freeBusy",
      status: 200,
      body: {
        timeMin: "2026-11-20T00:00:00Z",
        timeMax: "2026-11-21T00:00:00Z",
        calendars: {
          primary: {
            busy: [
              { start: "2026-11-20T10:00:00Z", end: "2026-11-20T11:00:00Z" },
            ],
          },
        },
      },
    },
  ]);

  const busy = await fetchGoogleFreeBusy({
    accessToken: ACCESS,
    calendarId: CALENDAR_ID,
    timeMin: "2026-11-20T00:00:00Z",
    timeMax: "2026-11-21T00:00:00Z",
    fetchImpl,
  });

  assert.deepEqual(busy, [
    { start: "2026-11-20T10:00:00Z", end: "2026-11-20T11:00:00Z" },
  ]);

  const call = fetchImpl.calls[0]!;
  assert.equal(call.url, "https://www.googleapis.com/calendar/v3/freeBusy");
  assert.equal(call.method, "POST");
  assert.equal(call.headers.get("authorization"), `Bearer ${ACCESS}`);
  const body = JSON.parse(call.body) as Record<string, unknown>;
  assert.deepEqual(body, {
    timeMin: "2026-11-20T00:00:00Z",
    timeMax: "2026-11-21T00:00:00Z",
    items: [{ id: CALENDAR_ID }],
  });
});

test("fetchGoogleFreeBusy rejects per-calendar errors instead of reporting free time", async () => {
  // Every non-empty per-calendar `errors` array must fail closed — with or
  // without a `reason`, and regardless of the reason's content.
  for (const errors of [
    [{ reason: "SENSITIVE-provider-reason" }],
    [{}],
    [{ reason: "" }],
    ["SENSITIVE-non-object-entry"],
  ]) {
    const fetchImpl = fakeFetch([
      {
        urlPrefix: "https://www.googleapis.com/calendar/v3/freeBusy",
        status: 200,
        body: { calendars: { primary: { errors, busy: [] } } },
      },
    ]);
    await assert.rejects(
      fetchGoogleFreeBusy({
        accessToken: ACCESS,
        calendarId: CALENDAR_ID,
        timeMin: "2026-11-20T00:00:00Z",
        timeMax: "2026-11-21T00:00:00Z",
        fetchImpl,
      }),
      (error: unknown) => {
        assert.ok(error instanceof GoogleCalendarApiError);
        // Fixed local text plus the numeric status only.
        assert.ok(error.message.includes("free/busy error (HTTP 200)."));
        assert.ok(!error.message.includes("SENSITIVE"));
        return true;
      },
      `accepted as free: ${JSON.stringify(errors)}`,
    );
  }
});

test("fetchGoogleFreeBusy rejects malformed timestamps", async () => {
  for (const bad of [
    { start: "not-a-time", end: "2026-11-20T11:00:00Z" },
    { start: "2026-11-20T10:00:00", end: "2026-11-20T11:00:00Z" },
    { start: "", end: "2026-11-20T11:00:00Z" },
  ]) {
    const fetchImpl = fakeFetch([
      {
        urlPrefix: "https://www.googleapis.com/calendar/v3/freeBusy",
        status: 200,
        body: { calendars: { primary: { busy: [bad] } } },
      },
    ]);
    await assert.rejects(
      fetchGoogleFreeBusy({
        accessToken: ACCESS,
        calendarId: CALENDAR_ID,
        timeMin: "2026-11-20T00:00:00Z",
        timeMax: "2026-11-21T00:00:00Z",
        fetchImpl,
      }),
      GoogleCalendarApiError,
      `accepted: ${JSON.stringify(bad)}`,
    );
  }
});

test("fetchGoogleFreeBusy rejects empty and reversed intervals", async () => {
  for (const bad of [
    { start: "2026-11-20T11:00:00Z", end: "2026-11-20T10:00:00Z" },
    { start: "2026-11-20T10:00:00Z", end: "2026-11-20T10:00:00Z" },
  ]) {
    const fetchImpl = fakeFetch([
      {
        urlPrefix: "https://www.googleapis.com/calendar/v3/freeBusy",
        status: 200,
        body: { calendars: { primary: { busy: [bad] } } },
      },
    ]);
    await assert.rejects(
      fetchGoogleFreeBusy({
        accessToken: ACCESS,
        calendarId: CALENDAR_ID,
        timeMin: "2026-11-20T00:00:00Z",
        timeMax: "2026-11-21T00:00:00Z",
        fetchImpl,
      }),
      GoogleCalendarApiError,
      `accepted: ${JSON.stringify(bad)}`,
    );
  }
});

test("fetchGoogleFreeBusy rejects API errors with fixed local text and numeric status only", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://www.googleapis.com/calendar/v3/freeBusy",
      status: 403,
      body: {
        error: {
          code: 403,
          message: "SENSITIVE-provider-message",
          status: "SENSITIVE-provider-status",
          errors: [{ reason: "SENSITIVE-provider-reason" }],
        },
      },
    },
  ]);
  await assert.rejects(
    fetchGoogleFreeBusy({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      timeMin: "2026-11-20T00:00:00Z",
      timeMax: "2026-11-21T00:00:00Z",
      fetchImpl,
    }),
    (error: unknown) => {
      assert.ok(error instanceof GoogleCalendarApiError);
      assert.equal(error.status, 403);
      // Unknown provider codes are dropped entirely.
      assert.equal(error.code, null);
      assert.equal(error.message, "Google Calendar request failed (HTTP 403).");
      return true;
    },
  );
});

test("known Calendar error codes surface only through the error code field", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://www.googleapis.com/calendar/v3/freeBusy",
      status: 403,
      body: { error: { status: "PERMISSION_DENIED" } },
    },
  ]);
  await assert.rejects(
    fetchGoogleFreeBusy({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      timeMin: "2026-11-20T00:00:00Z",
      timeMax: "2026-11-21T00:00:00Z",
      fetchImpl,
    }),
    (error: unknown) => {
      assert.ok(error instanceof GoogleCalendarApiError);
      assert.equal(error.code, "PERMISSION_DENIED");
      assert.ok(!error.message.includes("PERMISSION_DENIED"));
      assert.equal(error.message, "Google Calendar request failed (HTTP 403).");
      return true;
    },
  );
});

test("provider string error fields are bounded before any use", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://www.googleapis.com/calendar/v3/freeBusy",
      status: 500,
      body: { error: { status: "x".repeat(200) } },
    },
  ]);
  await assert.rejects(
    fetchGoogleFreeBusy({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      timeMin: "2026-11-20T00:00:00Z",
      timeMax: "2026-11-21T00:00:00Z",
      fetchImpl,
    }),
    (error: unknown) => {
      assert.ok(error instanceof GoogleCalendarApiError);
      assert.equal(error.code, null);
      assert.equal(error.message, "Google Calendar request failed (HTTP 500).");
      return true;
    },
  );
});

test("fetchGoogleFreeBusy rejects a malformed response", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://www.googleapis.com/calendar/v3/freeBusy",
      status: 200,
      body: { unexpected: true },
    },
  ]);
  await assert.rejects(
    fetchGoogleFreeBusy({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      timeMin: "2026-11-20T00:00:00Z",
      timeMax: "2026-11-21T00:00:00Z",
      fetchImpl,
    }),
    GoogleCalendarApiError,
  );
});

test("fetchGoogleFreeBusy sanitizes network failures", async () => {
  const fetchImpl = rejectingFetch(new Error("SENSITIVE-network-secret"));
  await assert.rejects(
    fetchGoogleFreeBusy({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      timeMin: "2026-11-20T00:00:00Z",
      timeMax: "2026-11-21T00:00:00Z",
      fetchImpl,
    }),
    (error: unknown) => {
      assert.ok(error instanceof GoogleCalendarApiError);
      assert.ok(!error.message.includes("SENSITIVE"));
      assert.ok(error.message.includes("Google Calendar"));
      return true;
    },
  );
});

// ---------------------------------------------------------------------------
// Event creation

test("createGoogleCalendarEvent inserts with sendUpdates=all and a Meet request", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 200,
      body: eventResponse({
        conferenceData: {
          createRequest: {
            requestId: "sc-appointment-1",
            status: { statusCode: "pending" },
          },
        },
      }),
    },
  ]);

  const created = await createGoogleCalendarEvent({
    accessToken: ACCESS,
    calendarId: CALENDAR_ID,
    event: EVENT_INPUT,
    fetchImpl,
  });

  assert.equal(created.id, "evt-1");
  assert.equal(created.meetLink, null);
  assert.equal(created.conferenceRequestId, "sc-appointment-1");
  assert.equal(created.conferenceStatus, "pending");

  const call = fetchImpl.calls[0]!;
  const url = new URL(call.url);
  assert.equal(
    url.origin + url.pathname,
    `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
  );
  assert.equal(url.searchParams.get("sendUpdates"), "all");
  assert.equal(url.searchParams.get("conferenceDataVersion"), "1");
  assert.equal(call.method, "POST");
  assert.equal(call.headers.get("authorization"), `Bearer ${ACCESS}`);
  const body = JSON.parse(call.body) as Record<string, unknown>;
  assert.equal(body.summary, EVENT_INPUT.summary);
  assert.deepEqual(body.start, { dateTime: EVENT_INPUT.start.dateTime });
  assert.deepEqual(body.end, { dateTime: EVENT_INPUT.end.dateTime });
  const conference = body.conferenceData as {
    createRequest: {
      requestId: string;
      conferenceSolutionKey: { type: string };
    };
  };
  assert.equal(conference.createRequest.requestId, "sc-appointment-1");
  assert.equal(
    conference.createRequest.conferenceSolutionKey.type,
    "hangoutsMeet",
  );
});

test("createGoogleCalendarEvent sends an explicitly provided event id", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 200,
      body: eventResponse(),
    },
  ]);

  await createGoogleCalendarEvent({
    accessToken: ACCESS,
    calendarId: CALENDAR_ID,
    event: { ...EVENT_INPUT, id: "018f1ac05f1e70008000000000000001" },
    fetchImpl,
  });

  const body = JSON.parse(fetchImpl.calls[0]!.body) as Record<string, unknown>;
  // The deterministic id makes a retried insert target the same event.
  assert.equal(body.id, "018f1ac05f1e70008000000000000001");
});

test("createGoogleCalendarEvent reads the Meet link once the conference succeeded", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 200,
      body: eventResponse({
        hangoutLink: "https://meet.google.com/abc-defg-hij",
        conferenceData: {
          createRequest: {
            requestId: "sc-appointment-1",
            status: { statusCode: "success" },
          },
          entryPoints: [
            {
              entryPointType: "video",
              uri: "https://meet.google.com/abc-defg-hij",
            },
          ],
        },
      }),
    },
  ]);

  const created = await createGoogleCalendarEvent({
    accessToken: ACCESS,
    calendarId: CALENDAR_ID,
    event: EVENT_INPUT,
    fetchImpl,
  });

  assert.equal(created.meetLink, "https://meet.google.com/abc-defg-hij");
  assert.equal(created.conferenceStatus, "success");
});

test("createGoogleCalendarEvent rejects API errors", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 409,
      body: {
        error: {
          code: 409,
          status: "SENSITIVE-provider-status",
          message: "The requested identifier already exists.",
        },
      },
    },
  ]);
  await assert.rejects(
    createGoogleCalendarEvent({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      event: EVENT_INPUT,
      fetchImpl,
    }),
    (error: unknown) => {
      assert.ok(error instanceof GoogleCalendarApiError);
      assert.equal(error.status, 409);
      assert.ok(!error.message.includes("SENSITIVE"));
      assert.ok(!error.message.includes("identifier already exists"));
      assert.equal(error.message, "Google Calendar request failed (HTTP 409).");
      return true;
    },
  );
});

// ---------------------------------------------------------------------------
// Event update

test("updateGoogleCalendarEvent patches with sendUpdates=all and conference data", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 200,
      body: eventResponse(),
    },
  ]);

  await updateGoogleCalendarEvent({
    accessToken: ACCESS,
    calendarId: CALENDAR_ID,
    eventId: "evt-1",
    event: {
      start: { dateTime: "2026-11-21T10:00:00Z" },
      end: { dateTime: "2026-11-21T10:30:00Z" },
      conferenceRequestId: "sc-appointment-1",
    },
    ifMatch: '"etag-1"',
    fetchImpl,
  });

  const call = fetchImpl.calls[0]!;
  const url = new URL(call.url);
  assert.equal(
    url.origin + url.pathname,
    `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events/evt-1`,
  );
  assert.equal(url.searchParams.get("sendUpdates"), "all");
  assert.equal(url.searchParams.get("conferenceDataVersion"), "1");
  assert.equal(call.method, "PATCH");
  assert.equal(call.headers.get("if-match"), '"etag-1"');
  const body = JSON.parse(call.body) as Record<string, unknown>;
  assert.equal(body.summary, undefined);
  assert.deepEqual(body.start, { dateTime: "2026-11-21T10:00:00Z" });
});

// ---------------------------------------------------------------------------
// Event deletion

test("deleteGoogleCalendarEvent deletes and treats already-gone events as deleted", async () => {
  const ok = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 204,
    },
  ]);
  assert.equal(
    await deleteGoogleCalendarEvent({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      eventId: "evt-1",
      ifMatch: '"etag-1"',
      fetchImpl: ok,
    }),
    "deleted",
  );
  const call = ok.calls[0]!;
  assert.equal(call.method, "DELETE");
  assert.equal(new URL(call.url).searchParams.get("sendUpdates"), "all");
  assert.equal(call.headers.get("if-match"), '"etag-1"');

  const gone = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 410,
      body: { error: { code: 410, status: "gone" } },
    },
  ]);
  assert.equal(
    await deleteGoogleCalendarEvent({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      eventId: "evt-1",
      ifMatch: '"etag-1"',
      fetchImpl: gone,
    }),
    "notFound",
  );

  const broken = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 500,
      body: { error: { code: 500, status: "backendError" } },
    },
  ]);
  await assert.rejects(
    deleteGoogleCalendarEvent({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      eventId: "evt-1",
      ifMatch: '"etag-1"',
      fetchImpl: broken,
    }),
    GoogleCalendarApiError,
  );
});

// ---------------------------------------------------------------------------
// Meet status reads

test("event parsing preserves conference-status precedence and fallbacks", async () => {
  const videoEntryPoint = {
    entryPointType: "video",
    uri: "https://meet.google.com/abc-defg-hij",
  };
  const cases: { conferenceData: unknown; expected: string }[] = [
    { conferenceData: undefined, expected: "none" },
    { conferenceData: {}, expected: "pending" },
    {
      conferenceData: { entryPoints: [videoEntryPoint] },
      expected: "success",
    },
    {
      conferenceData: { entryPoints: [{ entryPointType: "phone" }] },
      expected: "pending",
    },
  ];
  for (const statusCode of ["success", "failure", "pending", "unknown"]) {
    for (const hasVideo of [false, true]) {
      cases.push({
        conferenceData: {
          createRequest: { status: { statusCode } },
          entryPoints: hasVideo ? [videoEntryPoint] : [],
        },
        expected:
          statusCode === "unknown"
            ? hasVideo
              ? "success"
              : "pending"
            : statusCode,
      });
    }
  }
  for (const { conferenceData, expected } of cases) {
    const fetchImpl = fakeFetch([
      {
        urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
        status: 200,
        body: eventResponse({ conferenceData }),
      },
    ]);
    const event = await getGoogleCalendarEvent({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      eventId: "evt-1",
      fetchImpl,
    });
    assert.equal(
      event.conferenceStatus,
      expected,
      JSON.stringify(conferenceData),
    );
  }
});

test("getGoogleCalendarEvent reads the current Meet link and conference state", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 200,
      body: eventResponse({
        conferenceData: {
          createRequest: {
            requestId: "sc-appointment-1",
            status: { statusCode: "success" },
          },
          entryPoints: [
            {
              entryPointType: "video",
              uri: "https://meet.google.com/abc-defg-hij",
            },
          ],
        },
      }),
    },
  ]);

  const event = await getGoogleCalendarEvent({
    accessToken: ACCESS,
    calendarId: CALENDAR_ID,
    eventId: "evt-1",
    fetchImpl,
  });

  assert.equal(event.id, "evt-1");
  assert.equal(event.meetLink, "https://meet.google.com/abc-defg-hij");
  assert.equal(event.conferenceStatus, "success");
  assert.equal(
    new URL(fetchImpl.calls[0]!.url).pathname,
    `/calendar/v3/calendars/${CALENDAR_ID}/events/evt-1`,
  );
});

// ---------------------------------------------------------------------------
// Conditional (ETag) mutations

test("getGoogleCalendarEvent projects the etag and current start/end", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 200,
      body: eventResponse({
        etag: '"etag-1"',
        start: { dateTime: "2026-11-20T09:00:00Z" },
        end: { dateTime: "2026-11-20T09:30:00Z" },
      }),
    },
  ]);

  const event = await getGoogleCalendarEvent({
    accessToken: ACCESS,
    calendarId: CALENDAR_ID,
    eventId: "evt-1",
    fetchImpl,
  });

  assert.equal(event.etag, '"etag-1"');
  assert.equal(event.start, "2026-11-20T09:00:00Z");
  assert.equal(event.end, "2026-11-20T09:30:00Z");
});

test("updateGoogleCalendarEvent sends If-Match when an etag is given", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 200,
      body: eventResponse(),
    },
  ]);

  await updateGoogleCalendarEvent({
    accessToken: ACCESS,
    calendarId: CALENDAR_ID,
    eventId: "evt-1",
    event: { start: { dateTime: "2026-11-25T10:00:00Z" } },
    ifMatch: '"etag-1"',
    fetchImpl,
  });

  assert.equal(fetchImpl.calls[0]!.headers.get("if-match"), '"etag-1"');
});

test("deleteGoogleCalendarEvent sends If-Match when an etag is given", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 204,
    },
  ]);

  await deleteGoogleCalendarEvent({
    accessToken: ACCESS,
    calendarId: CALENDAR_ID,
    eventId: "evt-1",
    ifMatch: '"etag-1"',
    fetchImpl,
  });

  assert.equal(fetchImpl.calls[0]!.headers.get("if-match"), '"etag-1"');
});

test("a stale conditional write surfaces as a 412 GoogleCalendarApiError", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 412,
      body: { error: { code: 412, status: "FAILED_PRECONDITION" } },
    },
  ]);

  await assert.rejects(
    updateGoogleCalendarEvent({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      eventId: "evt-1",
      event: { start: { dateTime: "2026-11-25T10:00:00Z" } },
      ifMatch: '"etag-0"',
      fetchImpl,
    }),
    (error: unknown) => {
      assert.ok(error instanceof GoogleCalendarApiError);
      assert.equal(error.status, 412);
      return true;
    },
  );
});

test("an event response without an ETag fails closed", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 200,
      body: eventResponse({ etag: undefined }),
    },
  ]);

  await assert.rejects(
    getGoogleCalendarEvent({
      accessToken: ACCESS,
      calendarId: CALENDAR_ID,
      eventId: "evt-1",
      fetchImpl,
    }),
    GoogleCalendarApiError,
  );
});

test("updateGoogleCalendarEvent never writes without a nonempty If-Match", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 200,
      body: eventResponse(),
    },
  ]);

  for (const ifMatch of [undefined, null, ""]) {
    await assert.rejects(
      updateGoogleCalendarEvent({
        accessToken: ACCESS,
        calendarId: CALENDAR_ID,
        eventId: "evt-1",
        event: { start: { dateTime: "2026-11-25T10:00:00Z" } },
        ifMatch,
        fetchImpl,
      }),
    );
  }
  assert.equal(
    fetchImpl.calls.length,
    0,
    "no request is issued without an ETag",
  );
});

test("deleteGoogleCalendarEvent never deletes without a nonempty If-Match", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: `https://www.googleapis.com/calendar/v3/calendars/${CALENDAR_ID}/events`,
      status: 204,
    },
  ]);

  for (const ifMatch of [undefined, null, ""]) {
    await assert.rejects(
      deleteGoogleCalendarEvent({
        accessToken: ACCESS,
        calendarId: CALENDAR_ID,
        eventId: "evt-1",
        ifMatch,
        fetchImpl,
      }),
    );
  }
  assert.equal(
    fetchImpl.calls.length,
    0,
    "no request is issued without an ETag",
  );
});
