import assert from "node:assert/strict";
import test, { after, before, mock } from "node:test";

const sends: unknown[] = [];
let outcome: Record<string, unknown> = {
  status: "sent",
  mailboxId: "m1",
  messageId: "<x>",
};

mock.module("@systemcraft/db", {
  namedExports: {
    findMailboxByAddress: async (_workspaceId: string, address: string) =>
      address === "sales@acme.test" ? { id: "mailbox-sales" } : null,
    getWorkspaceFeatures: async () => ({
      workflows: true,
      disabledLocationFeatures: [],
      disabledSocialPlatforms: [],
    }),
  },
});
mock.module(new URL("./send.ts", import.meta.url).href, {
  namedExports: {
    sendFromMailbox: async (request: unknown) => {
      sends.push(request);
      return outcome;
    },
    describeSendOutcome: () => "The mailbox reached its sending limit.",
  },
});

const { handleWorkflowSendEmail, workflowSendSignature } =
  await import("./workflow-send.ts");

const SECRET = "functions-secret-for-tests";
const env = process.env as unknown as Record<string, string | undefined>;
let saved: string | undefined;
before(() => {
  saved = env["FUNCTIONS_SECRET"];
  env["FUNCTIONS_SECRET"] = SECRET;
});
after(() => {
  if (saved === undefined) delete env["FUNCTIONS_SECRET"];
  else env["FUNCTIONS_SECRET"] = saved;
});

function body(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    workspaceId: "0193d0c4-1111-7000-8000-000000000001",
    idempotencyKey: "run-1:node-1",
    mailbox: "",
    to: "ada@example.com",
    subject: "Hello",
    body: "Hi Ada",
    expiresAt: Date.now() + 30_000,
    ...overrides,
  });
}
const signed = (raw: string) => workflowSendSignature(SECRET, raw);

test("an unsigned or wrongly signed request is refused", async () => {
  const raw = body();
  assert.equal(await handleWorkflowSendEmail(raw, null), "unauthorized");
  assert.equal(
    await handleWorkflowSendEmail(raw, "a".repeat(64)),
    "unauthorized",
  );
  assert.equal(
    await handleWorkflowSendEmail(raw, signed(body({ to: "eve@example.com" }))),
    "unauthorized",
  );
  assert.equal(sends.length, 0);
});

test("an expired or far-future request is refused even when signed", async () => {
  for (const expiresAt of [Date.now() - 1, Date.now() + 10 * 60_000]) {
    const raw = body({ expiresAt });
    assert.equal(
      await handleWorkflowSendEmail(raw, signed(raw)),
      "unauthorized",
    );
  }
});

test("a signed but malformed request is invalid", async () => {
  const raw = body({ to: "not-an-address" });
  assert.equal(await handleWorkflowSendEmail(raw, signed(raw)), "invalid");
});

test("a valid step sends once per step key from the default mailbox", async () => {
  sends.length = 0;
  const raw = body();
  const result = await handleWorkflowSendEmail(raw, signed(raw));
  assert.deepEqual(result, {
    status: "sent",
    detail: "Sent email to ada@example.com",
  });
  assert.deepEqual(sends[0], {
    workspaceId: "0193d0c4-1111-7000-8000-000000000001",
    mailboxId: null,
    purpose: "workflow",
    idempotencyKey: "workflow:run-1:node-1",
    email: { to: ["ada@example.com"], subject: "Hello", text: "Hi Ada" },
  });
});

test("a named mailbox must belong to the workspace", async () => {
  sends.length = 0;
  let raw = body({ mailbox: "sales@acme.test" });
  await handleWorkflowSendEmail(raw, signed(raw));
  assert.equal((sends[0] as { mailboxId: string }).mailboxId, "mailbox-sales");
  raw = body({ mailbox: "someone@else.test" });
  const skipped = await handleWorkflowSendEmail(raw, signed(raw));
  assert.equal(typeof skipped === "object" && skipped.status, "skipped");
  assert.equal(sends.length, 1);
});

test("an over-budget mailbox fails the step so the run shows it", async () => {
  outcome = { status: "over_budget", mailboxId: "m1" };
  const raw = body({ idempotencyKey: "run-2:node-1" });
  const result = await handleWorkflowSendEmail(raw, signed(raw));
  assert.equal(typeof result === "object" && result.status, "failed");
});
