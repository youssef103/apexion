import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

/**
 * There is no live database or Google in the test environment, so the owner
 * operations are pinned by inspecting the real source: the cancel's
 * claim-before-remote ordering, its no-supersede rule for in-flight
 * bookings, the force-complete of a pending-cancel on a disconnected
 * calendar, the settings' lazy-create and schedule fallback, and the
 * handler wiring that keeps workspace identity in the procedure context.
 */

const SERVICE_PATH = new URL("./service.ts", import.meta.url);
const HANDLERS_PATH = new URL(
  "../orpc/handlers/appointments.ts",
  import.meta.url,
);

async function serviceSource(): Promise<string> {
  return readFile(SERVICE_PATH, "utf8");
}

async function functionSource(name: string): Promise<string> {
  const source = await serviceSource();
  const start = source.indexOf(`function ${name}`);
  const startExport = source.indexOf(`export async function ${name}`);
  assert.ok(start >= 0 || startExport >= 0, `function ${name} exists`);
  const from = startExport >= 0 ? startExport : start;
  const next = source.indexOf("\nfunction ", from + 1);
  const nextExport = source.indexOf("\nexport ", from + 1);
  const candidates = [next, nextExport].filter((i) => i > from);
  const stop = candidates.length ? Math.min(...candidates) : source.length;
  return source.slice(from, stop);
}

test("cancelOwnerAppointment refuses to supersede an in-flight booking", async () => {
  const source = await functionSource("cancelOwnerAppointment");
  const bookAt = source.indexOf('pendingOperation === "book"');
  const claimAt = source.indexOf("claimAppointmentOperation");
  assert.ok(bookAt > 0, "the booking check exists");
  assert.ok(claimAt > bookAt, "the booking check precedes the claim");
  assert.match(source, /throw new BookingConflictError/);
});

test("cancelOwnerAppointment claims with the shared cancel policy", async () => {
  const source = await functionSource("cancelOwnerAppointment");
  assert.match(source, /"cancel"/);
  assert.match(source, /CANCEL_CLAIM_FROM/);
  // The remote delete reuses the shared conditional-cancel semantics.
  assert.match(source, /cancelAppointmentEvent\(/);
});

test("a disconnected calendar force-completes the pending-cancel locally", async () => {
  const source = await functionSource("cancelOwnerAppointment");
  const catchAt = source.indexOf("catch (error)");
  assert.ok(catchAt > 0, "the token acquisition is guarded");
  const disconnectedAt = source.indexOf(
    "error instanceof CalendarNotConnectedError",
  );
  assert.ok(disconnectedAt > catchAt, "only a confirmed disconnect forces");
  const forceAt = source.indexOf("persistenceFor(workspaceId).cancel(");
  assert.ok(forceAt > disconnectedAt, "the local cancel completes the claim");
  assert.match(source, /remoteEventRemoved: false/);
});

test("a reachable calendar reports the remote event as removed", async () => {
  const source = await functionSource("cancelOwnerAppointment");
  assert.match(source, /remoteEventRemoved: true/);
  // Remote failures keep the pending-cancel retryable and surface the
  // declared conflict, never a raw provider error.
  const catchBlock = source.slice(
    source.indexOf("let applied: boolean"),
    source.indexOf("remoteEventRemoved: true"),
  );
  assert.match(catchBlock, /throw new BookingConflictError/);
});

test("an already-cancelled appointment is answered idempotently", async () => {
  const source = await functionSource("cancelOwnerAppointment");
  const cancelledAt = source.indexOf('record.status === "cancelled"');
  const claimAt = source.indexOf("claimAppointmentOperation");
  assert.ok(cancelledAt > 0 && cancelledAt < claimAt);
  assert.match(source, /remoteEventRemoved: null/);
});

test("owner settings create the config lazily and validate stored schedules", async () => {
  const get = await functionSource("getOwnerBookingSettings");
  assert.match(get, /getOrCreateAppointmentConfig/);
  const update = await functionSource("updateOwnerBookingSettings");
  const createAt = update.indexOf("getOrCreateAppointmentConfig");
  const writeAt = update.indexOf("updateAppointmentConfig");
  assert.ok(
    createAt > 0 && writeAt > createAt,
    "the row exists before the write",
  );
  const mapper = await functionSource("bookingSettingsFromConfig");
  assert.match(mapper, /weeklyScheduleSchema\.safeParse/);
  assert.match(mapper, /NOT_CONFIGURED_SCHEDULE/);
});

test("the type projection derives its status from the archive time", async () => {
  const source = await functionSource("toAppointmentType");
  assert.match(source, /archivedAt === null \? "active" : "archived"/);
  // Edits never touch appointments' snapshots: only title and duration.
  assert.match(source, /record\.title/);
  assert.match(source, /record\.durationMinutes/);
  assert.doesNotMatch(source, /startAt|status.*appointment/i);
});

test("the appointments list uses the workspace-scoped range helpers", async () => {
  const source = await functionSource("listOwnerAppointments");
  assert.match(source, /listPastAppointments\(workspaceId/);
  assert.match(source, /listUpcomingAppointments\(workspaceId/);
  // The projection never exposes token hashes or credential material.
  assert.match(source, /records\.map\(toOwnerAppointment\)/);
  const ownerProjection = await functionSource("toOwnerAppointment");
  const visitorProjection = await functionSource("toAppointment");
  for (const field of ["internalNotes", "contactId", "opportunityId"]) {
    assert.ok(ownerProjection.includes(field));
    assert.ok(!visitorProjection.includes(field));
  }
});

test("owner handlers take workspace identity from the procedure context", async () => {
  const source = await readFile(HANDLERS_PATH, "utf8");
  const handlers = source.match(
    /export const \w+ =\s*\n?\s*ownerProcedure\.appointments\.\w+\.handler/g,
  );
  assert.ok(handlers, "every handler is an ownerProcedure appointments one");
  const exports = source.match(/export const \w+\s*=/g);
  assert.equal(handlers.length, exports?.length);
  // Workspace identity comes from the context, never from client input.
  assert.doesNotMatch(source, /input\.workspaceId/);
  assert.match(source, /context\.workspaceId/);
});
