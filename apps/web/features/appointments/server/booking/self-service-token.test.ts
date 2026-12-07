import assert from "node:assert/strict";
import test from "node:test";
import { Temporal } from "temporal-polyfill";
import {
  createSelfServiceToken,
  hashSelfServiceToken,
  verifySelfServiceToken,
} from "./self-service-token.ts";
import { SignJWT } from "jose";

// The token module reads the same server-side secret as the widget tokens.
process.env["VISITOR_TOKEN_SECRET"] ??= Buffer.from(
  "test-secret-for-self-service-tokens-32bytes!",
).toString("base64");

const APPOINTMENT_ID = "018f1ac0-5f1e-7000-8000-000000000001";
const WORKSPACE_ID = "018f1ac0-5f1e-7000-8000-000000000002";

test("create and verify round-trips the scoped claims", async () => {
  const token = await createSelfServiceToken({
    appointmentId: APPOINTMENT_ID,
    workspaceId: WORKSPACE_ID,
  });
  const claims = await verifySelfServiceToken(token);
  assert.ok(claims);
  assert.equal(claims.appointmentId, APPOINTMENT_ID);
  assert.equal(claims.workspaceId, WORKSPACE_ID);
  assert.equal(typeof claims.issuedAt, "number");
});

test("create issues a scoped token bound to its appointment", async () => {
  const first = await createSelfServiceToken({
    appointmentId: APPOINTMENT_ID,
    workspaceId: WORKSPACE_ID,
  });
  const second = await createSelfServiceToken({
    appointmentId: "018f1ac0-5f1e-7000-8000-000000000009",
    workspaceId: WORKSPACE_ID,
  });
  assert.notEqual(first, second);
  assert.ok(first.length > 100 && first.length <= 4096);
  // A token is only about its own appointment.
  const claims = await verifySelfServiceToken(second);
  assert.equal(claims?.appointmentId, "018f1ac0-5f1e-7000-8000-000000000009");
});

test("verification rejects a wrong-audience token", async () => {
  // A widget visitor token (audience "widget") must never open a booking.
  const widgetToken = await new SignJWT({
    wid: WORKSPACE_ID,
    host: "example.com",
    vsk: "secret",
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject("018f1ac0-5f1e-7000-8000-000000000003")
    .setAudience("widget")
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(
      new Uint8Array(
        Buffer.from(process.env["VISITOR_TOKEN_SECRET"]!, "base64"),
      ),
    );
  assert.equal(await verifySelfServiceToken(widgetToken), null);
});

test("verification rejects a tampered or foreign-claims token", async () => {
  const token = await createSelfServiceToken({
    appointmentId: APPOINTMENT_ID,
    workspaceId: WORKSPACE_ID,
  });
  const [header, , signature] = token.split(".");
  const forgedPayload = Buffer.from(
    JSON.stringify({
      sub: "018f1ac0-5f1e-7000-8000-000000000009",
      wid: WORKSPACE_ID,
      iat: 1_700_000_000,
    }),
  )
    .toString("base64url")
    .replace(/=+$/, "");
  assert.equal(
    await verifySelfServiceToken(`${header}.${forgedPayload}.${signature}`),
    null,
  );
  assert.equal(await verifySelfServiceToken(`${token}x`), null);
  assert.equal(await verifySelfServiceToken("garbage"), null);
  assert.equal(await verifySelfServiceToken(""), null);
});

test("verification rejects claims of the wrong shape", async () => {
  const key = new Uint8Array(
    Buffer.from(process.env["VISITOR_TOKEN_SECRET"]!, "base64"),
  );
  const noWorkspace = await new SignJWT({ sub: APPOINTMENT_ID })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(APPOINTMENT_ID)
    .setAudience("booking-self-service")
    .setIssuedAt()
    .sign(key);
  assert.equal(await verifySelfServiceToken(noWorkspace), null);
});

test("verification does not expire the token", async () => {
  // The self-service token has no expiry; invalidation happens when the
  // appointment is cancelled, by clearing the stored hash.
  const key = new Uint8Array(
    Buffer.from(process.env["VISITOR_TOKEN_SECRET"]!, "base64"),
  );
  const old = await new SignJWT({
    sub: APPOINTMENT_ID,
    wid: WORKSPACE_ID,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(APPOINTMENT_ID)
    .setAudience("booking-self-service")
    .setIssuedAt(1_000_000_000)
    .sign(key);
  const claims = await verifySelfServiceToken(old);
  assert.ok(claims);
  assert.equal(claims.issuedAt, 1_000_000_000);
});

test("hashSelfServiceToken hashes the raw token as SHA-256 hex", async () => {
  const token = await createSelfServiceToken({
    appointmentId: APPOINTMENT_ID,
    workspaceId: WORKSPACE_ID,
  });
  const hash = hashSelfServiceToken(token);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hashSelfServiceToken(token), hash);
  const other = hashSelfServiceToken(`${token}x`);
  assert.notEqual(hash, other);
});

test("a token recreated from the persisted creation time is byte-identical", async () => {
  // A lost booking response regenerates the same JWT from stable data
  // (appointment id, workspace id, persisted `createdAt`) without ever
  // storing the raw token.
  const issuedAt = Temporal.Instant.from("2026-11-20T09:00:00Z");
  const original = await createSelfServiceToken({
    appointmentId: APPOINTMENT_ID,
    workspaceId: WORKSPACE_ID,
    issuedAt,
  });
  const recreated = await createSelfServiceToken({
    appointmentId: APPOINTMENT_ID,
    workspaceId: WORKSPACE_ID,
    issuedAt,
  });
  assert.equal(recreated, original);
  assert.equal(hashSelfServiceToken(recreated), hashSelfServiceToken(original));
  const claims = await verifySelfServiceToken(recreated);
  assert.ok(claims);
  assert.equal(claims.appointmentId, APPOINTMENT_ID);
  assert.equal(claims.workspaceId, WORKSPACE_ID);
  assert.equal(claims.issuedAt, Math.floor(issuedAt.epochMilliseconds / 1000));
});
