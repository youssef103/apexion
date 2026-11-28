import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { hashMcpToken } from "../../../../packages/db/src/mcp-tokens.ts";
import { signMcpToken, verifyMcpSignature } from "./signing.ts";

const SECRET_A = "a".repeat(48);
const SECRET_B = "b".repeat(48);
process.env["MCP_TOKEN_SECRET"] = SECRET_A;

test("signed tokens verify and carry the dedicated prefix", async () => {
  const token = await signMcpToken();
  assert.ok(token.startsWith("scmc_"));
  assert.equal(await verifyMcpSignature(token), true);
});

test("tokens signed with a different secret are rejected", async () => {
  const token = await signMcpToken();
  process.env["MCP_TOKEN_SECRET"] = SECRET_B;
  try {
    assert.equal(await verifyMcpSignature(token), false);
  } finally {
    process.env["MCP_TOKEN_SECRET"] = SECRET_A;
  }
});

test("visitor and private-integration tokens are never accepted", async () => {
  assert.equal(await verifyMcpSignature("scpi_abc.def.ghi"), false);
  assert.equal(
    await verifyMcpSignature("eyJhbGciOiJIUzI1NiJ9.eyJub25jZSI6ImFiYyJ9.c2ln"),
    false,
  );
  assert.equal(await verifyMcpSignature("scmc_not-a-jwt"), false);
});

test("hashing is deterministic and never stores the plaintext", () => {
  const token = "scmc_aaa.bbb.ccc";
  const hash = hashMcpToken(token);
  assert.equal(hash, createHash("sha256").update(token).digest("hex"));
  assert.notEqual(hash, token);
  assert.equal(hash.length, 64);
});
