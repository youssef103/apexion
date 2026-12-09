import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { encryptSecret } from "@/lib/crypto/secrets";
import {
  openMailboxCredentials,
  sealMailboxCredentials,
} from "./credentials.ts";

const env = process.env as unknown as Record<string, string | undefined>;
let saved: string | undefined;
before(() => {
  saved = env["AGENT_CONFIG_SECRET"];
  env["AGENT_CONFIG_SECRET"] = "KXvB5cVtLp3wO8fQ0sY1nU2hJ7dR4gE6mZiC9aTbXc0=";
});
after(() => {
  if (saved === undefined) delete env["AGENT_CONFIG_SECRET"];
  else env["AGENT_CONFIG_SECRET"] = saved;
});

test("credentials round-trip through the sealed blob", () => {
  const credentials = {
    provider: "imap" as const,
    imap: { host: "imap.example.com", port: 993, secure: true },
    smtp: { host: "smtp.example.com", port: 587, secure: false },
    username: "ada",
    password: "app-password",
  };
  const stored = sealMailboxCredentials(credentials);
  assert.equal(JSON.stringify(stored).includes("app-password"), false);
  assert.deepEqual(openMailboxCredentials(stored), credentials);
});

test("a Resend channel account copied by the migration still opens", () => {
  const legacy = encryptSecret(
    JSON.stringify({
      channel: "email",
      apiKey: "re_123",
      fromEmail: "support@acme.test",
      webhookSecret: "whsec_abc",
    }),
  );
  assert.deepEqual(openMailboxCredentials(legacy), {
    provider: "resend",
    apiKey: "re_123",
    webhookSecret: "whsec_abc",
  });
});

test("a disconnected mailbox has nothing to open", () => {
  assert.throws(() => openMailboxCredentials(null), /no saved credentials/);
});
