import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

/**
 * There is no live database or Google in the test environment, so the
 * service's operation transitions are pinned by inspecting the real source:
 * recovery-before-eligibility ordering, no-supersede claims, target-bound
 * reconcile, and the eligibility guards between operations.
 */

const SOURCE_PATH = new URL("./service.ts", import.meta.url);

async function functionSource(name: string): Promise<string> {
  const source = await readFile(SOURCE_PATH, "utf8");
  const start = source.indexOf(`function ${name}`);
  assert.ok(start >= 0, `function ${name} exists`);
  const next = source.indexOf("\nfunction ", start + 1);
  const nextExport = source.indexOf("\nexport ", start);
  const candidates = [next, nextExport].filter((i) => i > start);
  const stop = candidates.length ? Math.min(...candidates) : source.length;
  return source.slice(start, stop);
}

/** The slice of an object literal between two callback keys. */
function callbackSource(
  source: string,
  startMarker: string,
  endMarker: string,
): string {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `${startMarker} exists`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  return source.slice(start, end === -1 ? source.length : end);
}

test("bookAppointment recovers an existing booking before any eligibility check", async () => {
  const source = await functionSource("bookAppointment");
  const duplicateAt = source.indexOf("findDuplicateBookingAppointment");
  const offeredAt = source.indexOf("isSlotOffered");
  assert.ok(duplicateAt > 0 && offeredAt > 0);
  assert.ok(
    duplicateAt < offeredAt,
    "recovery runs before the notice/horizon checks",
  );
});

test("rescheduleAppointment handles operation state before eligibility", async () => {
  const source = await functionSource("rescheduleAppointment");
  const pendingOpAt = source.indexOf('record.pendingOperation === "cancel"');
  const bookingOpAt = source.indexOf('record.pendingOperation === "book"');
  const rescheduleOpAt = source.indexOf(
    'record.pendingOperation === "reschedule"',
  );
  const offeredAt = source.indexOf("isSlotOffered");
  // A cancellation or an unsettled booking blocks the reschedule first, and
  // a same-target reconcile of an in-flight reschedule runs without any
  // horizon/notice checks.
  assert.ok(pendingOpAt > 0 && pendingOpAt < offeredAt);
  assert.ok(bookingOpAt > 0 && bookingOpAt < offeredAt);
  assert.ok(rescheduleOpAt > 0 && rescheduleOpAt < offeredAt);
  // A pending booking can never start a new move.
  assert.match(source, /status !== "confirmed"/);
});

test("confirmation clears the book operation and its fence", async () => {
  const source = await functionSource("persistenceFor");
  const confirm = callbackSource(source, "confirm:", "cancel:");
  // A confirmed appointment must not keep `pendingOperation: book` around:
  // that would block later cancel/reschedule/duplicate recovery.
  assert.match(confirm, /pendingOperation: null/);
  assert.match(confirm, /pendingOperationData: null/);
});

test("cancelAppointment supersedes only a reschedule, never a booking", async () => {
  const source = await functionSource("cancelAppointment");
  assert.match(source, /CANCEL_CLAIM_FROM/);
  // An in-flight booking settle must finish first; a reschedule may be
  // superseded (ETag-conditional mutations make that safe).
  assert.match(source, /pendingOperation === "book"/);
  assert.doesNotMatch(source, /pendingOperation === "reschedule"/);
});

test("the reschedule claim CAS guards against the snapshot the caller read", async () => {
  const source = await functionSource("rescheduleAppointment");
  const callAt = source.indexOf("moveAppointmentSlot(");
  assert.ok(callAt > 0);
  // The expected previous slot rides with the claim: a delayed request
  // whose snapshot no longer matches writes nothing.
  const previousAt = source.indexOf("record.endAt", callAt);
  assert.ok(previousAt > callAt, "the expected previous slot guards the move");
});

test("a confirmed duplicate is only recoverable when nothing is in flight", async () => {
  const source = await functionSource("recoverDuplicateBooking");
  // A pending cancel or reschedule owns the appointment: the recovery is a
  // retryable conflict, never a false success.
  assert.match(source, /pendingOperation === "cancel"/);
  assert.match(source, /pendingOperation === "reschedule"/);
  // A pending booking resumes by reclaiming the book operation itself.
  assert.match(source, /claimAppointmentOperation/);
  assert.match(source, /"book"/);
});

test("the reschedule operation record carries its fence into the move", async () => {
  const source = await functionSource("rescheduleAppointment");
  // The operation data written to the DB includes the operation id, the
  // target, and the pre-move snapshot.
  assert.match(source, /rescheduleOperationData\(/);
  assert.match(source, /targetStartAt: input\.start/);
  assert.match(source, /status: "confirmed"/);
  // Same-target recovery is target-bound: a different target is a conflict.
  assert.match(source, /targetStartAt/);
  // The snapshot builder itself carries the pre-move status.
  const builder = await functionSource("rescheduleOperationData");
  assert.match(builder, /previousStatus: input\.previous\.status/);
});
