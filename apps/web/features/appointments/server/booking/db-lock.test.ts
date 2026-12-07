import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

/**
 * There is no live database in the test environment, so the reservation's
 * concurrency guarantees are pinned by inspecting the real SQL the
 * transactional reservation runs: a workspace-level row lock inside one
 * short transaction, a half-open overlap re-check, and the pending insert —
 * in that order, with the conflict path returning null.
 */

const SOURCE_PATH = new URL(
  "../../../../../../packages/db/src/appointments.ts",
  import.meta.url,
);

async function functionSources(...names: string[]): Promise<string> {
  const source = await readFile(SOURCE_PATH, "utf8");
  return names
    .map((name) => {
      const start = source.indexOf(`async function ${name}`);
      assert.ok(start >= 0, `function ${name} exists`);
      const next = source.indexOf("\nasync function ", start + 1);
      const end = source.indexOf("\nexport ", start);
      const stop = next === -1 ? end : end === -1 ? next : Math.min(next, end);
      return source.slice(start, stop === -1 ? source.length : stop);
    })
    .join("\n");
}

test("reserveAppointment locks the workspace's appointment config row for update", async () => {
  const source = await functionSources(
    "reserveAppointment",
    "lockAppointmentConfig",
  );
  assert.match(source, /FOR UPDATE/);
  assert.match(source, /appointment_configs/);
  // The lock row is made to exist before the transaction, never inside it.
  assert.match(source, /getOrCreateAppointmentConfig/);
});

test("reserveAppointment runs lock, overlap check, and insert in one transaction", async () => {
  const source = await functionSources("reserveAppointment");
  const transactionAt = source.indexOf(".transaction(");
  const lockAt = source.indexOf("lockAppointmentConfig(");
  const overlapAt = source.indexOf("countOverlappingAppointments(");
  const insertAt = source.indexOf(".create(");
  assert.ok(transactionAt >= 0, "uses a transaction");
  assert.ok(lockAt > transactionAt, "locks inside the transaction");
  assert.ok(overlapAt > lockAt, "re-checks overlap after the lock");
  assert.ok(insertAt > overlapAt, "inserts only after the check");
  // A conflicting slot reserves nothing and reports the conflict as null.
  assert.match(source, /return null/);
});

test("the overlap check is half-open and ignores only cancelled bookings", async () => {
  const source = await functionSources(
    "lockAppointmentConfig",
    "countOverlappingAppointments",
  );
  assert.match(source, /FOR UPDATE/);
  assert.match(source, /status <> 'cancelled'/);
  assert.match(source, /end_at >/);
  assert.match(source, /start_at </);
  assert.match(source, /count\(\*\)/);
  // Touching [start, end) at a point is an overlap; equal boundaries are not.
  assert.doesNotMatch(source, /end_at >=/);
  assert.doesNotMatch(source, /start_at <=/);
});

test("moveAppointmentSlot moves only active confirmed appointments with no operation", async () => {
  const source = await functionSources(
    "moveAppointmentSlot",
    "lockAppointmentConfig",
    "countOverlappingAppointments",
  );
  assert.match(source, /FOR UPDATE/);
  assert.match(source, /status <> 'cancelled'/);
  assert.match(source, /id <>/);
  assert.match(source, /return null/);
  // Only a confirmed, unclaimed appointment can start a new move: a
  // cancelled row can never be mutated, and a booking that is still
  // settling (or already moving) cannot transition into a reschedule.
  assert.match(source, /status\.eq\("confirmed"\)/);
  assert.match(source, /pendingOperation\.isNull\(\)/);
  // The operation's fence (id/target/snapshot JSON) is written verbatim.
  assert.match(source, /pendingOperation: "reschedule"/);
  assert.match(source, /pendingOperationData: operationData/);
  // The claim is a CAS against the snapshot the caller read: a delayed
  // request whose previous slot has since changed (an earlier request
  // completed and moved the row) writes nothing.
  assert.match(source, /a\.startAt\.eq\(expectedPrevious\.startAt\)/);
  assert.match(source, /a\.endAt\.eq\(expectedPrevious\.endAt\)/);
});

test("updateAppointment applies guarded completions only to the owning operation", async () => {
  const source = await functionSources("updateAppointment");
  assert.match(source, /pendingOperation/);
  // The guard lands in the where clause, next to the workspace scope; a
  // completion can additionally pin the row's current start (CAS) and the
  // exact operation record.
  assert.match(source, /workspaceId/);
  assert.match(source, /startAt: guard\.startAt/);
  assert.match(source, /pendingOperationData: guard\.pendingOperationData/);
});

// ---------------------------------------------------------------------------
// Guarded pending-operation state

test("reserveAppointment inserts the appointment with the book operation", async () => {
  const source = await functionSources("reserveAppointment");
  assert.match(source, /pendingOperation: "book"/);
});

test("claimAppointmentOperation is a guarded conditional update", async () => {
  const source = await functionSources("claimAppointmentOperation");
  assert.match(source, /UPDATE appointments/);
  assert.match(source, /pending_operation = /);
  assert.match(source, /pending_operation IS NULL OR pending_operation = ANY/);
  assert.match(source, /status <> 'cancelled'/);
  // Claiming atomically replaces ownership and clears the previous
  // operation's fence (a cancel superseding a reschedule must not leave
  // the reschedule's data behind).
  assert.match(source, /pending_operation_data = NULL/);
  // Only the matching row updates; no row means the claim was lost.
  assert.match(source, /RETURNING id/);
});

test("findDuplicateBookingAppointment matches pending or confirmed duplicates only", async () => {
  const source = await functionSources("findDuplicateBookingAppointment");
  // Cancelled appointments are excluded; pending and confirmed both match.
  assert.match(source, /status\.neq\("cancelled"\)/);
  assert.match(source, /status\.in\(\["pending", "confirmed"\]\)/);
  assert.match(source, /visitorName/);
  assert.match(source, /visitorEmail/);
  // The token hash comes back so the regenerated token can be verified.
  assert.match(source, /selfServiceTokenHash/);
});
