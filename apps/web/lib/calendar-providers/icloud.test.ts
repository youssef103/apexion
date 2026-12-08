import assert from "node:assert/strict";
import test from "node:test";
import { CalendarProviderError } from "../../platform/calendar/provider.ts";
import {
  IcloudAuthError,
  discoverIcloudHome,
  icloudBusy,
  icloudEvents,
  listIcloudCalendars,
  type IcloudFetch,
} from "./icloud.ts";

const account = { appleId: "a@icloud.com", appPassword: "abcd-efgh-ijkl-mnop" };

type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
};

function server(
  handler: (call: Call) => { status: number; body?: string; etag?: string },
) {
  const calls: Call[] = [];
  const doFetch: IcloudFetch = async (url, init) => {
    const call = { url, ...init };
    calls.push(call);
    const result = handler(call);
    return {
      status: result.status,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === "etag" ? (result.etag ?? null) : null,
      },
      text: async () => result.body ?? "",
    };
  };
  return { calls, doFetch };
}

test("discovery follows principal to calendar home and stays on icloud.com", async () => {
  const { doFetch, calls } = server((call) =>
    call.url === "https://caldav.icloud.com/"
      ? {
          status: 207,
          body: `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/</d:href><d:propstat><d:prop><d:current-user-principal><d:href>/123/principal/</d:href></d:current-user-principal></d:prop></d:propstat></d:response></d:multistatus>`,
        }
      : {
          status: 207,
          body: `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:href>/123/principal/</d:href><d:propstat><d:prop><c:calendar-home-set><d:href>https://p01-caldav.icloud.com:443/123/calendars/</d:href></c:calendar-home-set></d:prop></d:propstat></d:response></d:multistatus>`,
        },
  );
  const home = await discoverIcloudHome(account, doFetch);
  assert.equal(home, "https://p01-caldav.icloud.com/123/calendars/");
  assert.match(calls[0]!.headers["authorization"]!, /^Basic /);
});

test("a foreign host in an href is refused and bad credentials are reported", async () => {
  const evil = server(() => ({
    status: 207,
    body: `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/</d:href><d:propstat><d:prop><d:current-user-principal><d:href>https://evil.example.com/p/</d:href></d:current-user-principal></d:prop></d:propstat></d:response></d:multistatus>`,
  }));
  await assert.rejects(
    discoverIcloudHome(account, evil.doFetch),
    CalendarProviderError,
  );
  const denied = server(() => ({ status: 401 }));
  await assert.rejects(
    discoverIcloudHome(account, denied.doFetch),
    IcloudAuthError,
  );
});

test("calendars list keeps event calendars and marks read-only ones", async () => {
  const { doFetch } = server(() => ({
    status: 207,
    body: `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/">
      <d:response><d:href>/123/calendars/home/</d:href><d:propstat><d:prop><d:displayname>Home</d:displayname><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><a:calendar-color>#FF0000FF</a:calendar-color><c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set><d:current-user-privilege-set><d:privilege><d:write/></d:privilege></d:current-user-privilege-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
      <d:response><d:href>/123/calendars/reminders/</d:href><d:propstat><d:prop><d:displayname>Reminders</d:displayname><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><c:supported-calendar-component-set><c:comp name="VTODO"/></c:supported-calendar-component-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
      <d:response><d:href>/123/calendars/holidays/</d:href><d:propstat><d:prop><d:displayname>Holidays</d:displayname><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set><d:current-user-privilege-set><d:privilege><d:read/></d:privilege></d:current-user-privilege-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
      <d:response><d:href>/123/calendars/inbox/</d:href><d:propstat><d:prop><d:displayname>Inbox</d:displayname><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
    </d:multistatus>`,
  }));
  const list = await listIcloudCalendars(
    account,
    "https://p01-caldav.icloud.com/123/calendars/",
    doFetch,
  );
  assert.deepEqual(
    list.map((c) => [c.name, c.readOnly, c.url]),
    [
      ["Home", false, "https://p01-caldav.icloud.com/123/calendars/home/"],
      [
        "Holidays",
        true,
        "https://p01-caldav.icloud.com/123/calendars/holidays/",
      ],
    ],
  );
});

test("busy merges events from each calendar and fails closed", async () => {
  const ics = (start: string, end: string) =>
    `BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:x\nDTSTART:${start}\nDTEND:${end}\nEND:VEVENT\nEND:VCALENDAR`;
  const { doFetch } = server((call) => ({
    status: 207,
    body: `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:href>/e.ics</d:href><d:propstat><d:prop><c:calendar-data>${
      call.url.includes("home")
        ? ics("20261209T100000Z", "20261209T110000Z")
        : ics("20261210T100000Z", "20261210T110000Z")
    }</c:calendar-data></d:prop></d:propstat></d:response></d:multistatus>`,
  }));
  const busy = await icloudBusy(
    account,
    [
      "https://p01-caldav.icloud.com/c/home/",
      "https://p01-caldav.icloud.com/c/work/",
    ],
    "2026-12-07T00:00:00Z",
    "2026-12-21T00:00:00Z",
    doFetch,
  );
  assert.equal(busy.length, 2);
  const broken = server(() => ({ status: 500 }));
  await assert.rejects(
    icloudBusy(
      account,
      ["https://p01-caldav.icloud.com/c/home/"],
      "2026-12-07T00:00:00Z",
      "2026-12-21T00:00:00Z",
      broken.doFetch,
    ),
    CalendarProviderError,
  );
});

test("events: idempotent create, read back, conditional delete", async () => {
  const store = new Map<string, string>();
  const { doFetch } = server((call) => {
    const path = call.url;
    if (call.method === "PUT") {
      if (call.headers["if-none-match"] === "*" && store.has(path))
        return { status: 412 };
      store.set(path, call.body ?? "");
      return { status: 201, etag: '"e1"' };
    }
    if (call.method === "GET")
      return store.has(path)
        ? { status: 200, body: store.get(path), etag: '"e1"' }
        : { status: 404 };
    if (call.method === "DELETE")
      return store.delete(path) ? { status: 204 } : { status: 404 };
    return { status: 400 };
  });
  const client = icloudEvents(
    account,
    "https://p01-caldav.icloud.com/c/home/",
    doFetch,
  );
  const input = {
    id: "abc",
    title: "Intro, call",
    start: { dateTime: "2026-12-09T10:00:00Z" },
    end: { dateTime: "2026-12-09T10:30:00Z" },
  };
  const created = await client.createEvent(input);
  assert.equal(created.revision, '"e1"');
  await assert.rejects(
    client.createEvent(input),
    (e: unknown) =>
      e instanceof CalendarProviderError && e.kind === "already_exists",
  );
  const read = await client.getEvent("abc");
  assert.equal(read.start, "2026-12-09T10:00:00Z");
  const patched = await client.patchEvent("abc", {
    attendees: [{ email: "v@example.com", displayName: "Visitor" }],
  });
  assert.equal(patched.id, "abc");
  assert.match(
    store.get("https://p01-caldav.icloud.com/c/home/abc.ics")!,
    /ATTENDEE;CN="Visitor";RSVP=TRUE:mailto:v@example.com/,
  );
  assert.equal(
    (await client.createEvent({ ...input, id: "meet", meetingRequestId: "m" }))
      .conferenceStatus,
    "failure",
  );
  assert.equal(await client.deleteEvent("abc"), "deleted");
  assert.equal(await client.deleteEvent("abc"), "notFound");
});
