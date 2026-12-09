import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import type { MailboxRecord } from "@systemcraft/db";
import type { MailboxCredentials } from "@systemcraft/shared";
import { MailboxProviderError, type ProviderContext } from "./types.ts";
import { withYahooLogin, yahooAddress } from "./yahoo.ts";

const env = process.env as unknown as Record<string, string | undefined>;
const KEYS = [
  "YAHOO_OAUTH_CLIENT_ID",
  "YAHOO_OAUTH_CLIENT_SECRET",
  "NEXT_PUBLIC_APP_URL",
] as const;
let saved: Record<string, string | undefined> = {};
beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((key) => [key, env[key]]));
  env["YAHOO_OAUTH_CLIENT_ID"] = "y-client";
  env["YAHOO_OAUTH_CLIENT_SECRET"] = "y-secret";
  env["NEXT_PUBLIC_APP_URL"] = "http://localhost:3000";
});
afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete env[key];
    else env[key] = saved[key];
  }
});

const mailbox: MailboxRecord = {
  id: "0193d0c4-3333-7000-8000-000000000003",
  workspaceId: "0193d0c4-1111-7000-8000-000000000001",
  provider: "yahoo",
  address: "owner@yahoo.com",
  displayName: null,
  credentials: null,
  status: "connected",
  statusDetail: null,
  isDefault: true,
  inboundFolderId: "Inbox",
  inboundFolderName: "Inbox",
  agentAutoReply: false,
  dailySendLimit: 300,
  campaignSharePercent: 80,
  syncState: null,
  webhookToken: "token",
  lastSyncedAt: null,
  connectedAt: "2026-12-08T00:00:00Z",
};

function context(doFetch: typeof fetch) {
  const saves: MailboxCredentials[] = [];
  const ctx: ProviderContext = {
    mailbox,
    credentials: {
      provider: "yahoo",
      accessToken: "stale-access",
      refreshToken: "refresh-1",
      // Not near expiry: only a rejected login should force a refresh.
      expiresAt: Date.now() + 60 * 60 * 1000,
    },
    saveCredentials: async (next) => {
      saves.push(next);
    },
    fetch: doFetch,
  };
  return { ctx, saves };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const refreshed = (async () =>
  json(200, {
    access_token: "fresh-access",
    refresh_token: "refresh-2",
    expires_in: 3600,
  })) as typeof fetch;

const authError = () =>
  new MailboxProviderError("auth", "The IMAP server rejected the login.");

test("a rejected Yahoo token is refreshed once and the work retried", async () => {
  const { ctx, saves } = context(refreshed);
  const tokens: string[] = [];
  const result = await withYahooLogin(ctx, "owner@yahoo.com", async (login) => {
    assert.equal(login.username, "owner@yahoo.com");
    assert.ok("accessToken" in login);
    tokens.push(login.accessToken);
    if (tokens.length === 1) throw authError();
    return "ok";
  });
  assert.equal(result, "ok");
  assert.deepEqual(tokens, ["stale-access", "fresh-access"]);
  // Yahoo rotated the refresh token: the new one is kept.
  assert.equal(saves.length, 1);
  assert.ok(saves[0]?.provider === "yahoo");
  assert.equal(
    saves[0]?.provider === "yahoo" ? saves[0].refreshToken : null,
    "refresh-2",
  );
});

test("a second rejection asks the owner to reconnect", async () => {
  const { ctx } = context(refreshed);
  let calls = 0;
  await assert.rejects(
    withYahooLogin(ctx, "owner@yahoo.com", async () => {
      calls += 1;
      throw authError();
    }),
    (error: unknown) =>
      error instanceof MailboxProviderError &&
      error.kind === "auth" &&
      /Reconnect/.test(error.message),
  );
  assert.equal(calls, 2);
});

test("other failures are not retried and keep their kind", async () => {
  const { ctx, saves } = context(refreshed);
  let calls = 0;
  await assert.rejects(
    withYahooLogin(ctx, "owner@yahoo.com", async () => {
      calls += 1;
      throw new MailboxProviderError("temporary", "IMAP timed out");
    }),
    (error: unknown) =>
      error instanceof MailboxProviderError && error.kind === "temporary",
  );
  assert.equal(calls, 1);
  assert.equal(saves.length, 0);
});

test("the Yahoo address comes from OpenID userinfo, lowercased", async () => {
  let authorization: string | null = null;
  const { ctx } = context((async (_url: string, init?: RequestInit) => {
    authorization = new Headers(init?.headers).get("authorization");
    return json(200, { sub: "GUID", email: "Owner@Yahoo.com" });
  }) as typeof fetch);
  assert.equal(await yahooAddress(ctx), "owner@yahoo.com");
  assert.equal(authorization, "Bearer stale-access");
});

test("a Yahoo app without the Email permission is explained", async () => {
  const { ctx } = context((async () =>
    json(200, { sub: "GUID" })) as typeof fetch);
  await assert.rejects(
    yahooAddress(ctx),
    (error: unknown) =>
      error instanceof MailboxProviderError &&
      error.kind === "permanent" &&
      /Email permission/.test(error.message),
  );
});

test("a refresh that lost a race uses the token another refresh saved", async () => {
  let refreshCalls = 0;
  const doFetch = (async () => {
    refreshCalls += 1;
    // Another process already rotated refresh-1 away.
    return json(400, { error: "invalid_grant" });
  }) as typeof fetch;
  const { ctx } = context(doFetch);
  ctx.credentials = {
    provider: "yahoo",
    accessToken: "expired",
    refreshToken: "refresh-1",
    expiresAt: 0,
  };
  ctx.loadSavedCredentials = async () => ({
    provider: "yahoo",
    accessToken: "from-other-refresh",
    refreshToken: "refresh-2",
    expiresAt: Date.now() + 60 * 60 * 1000,
  });
  const tokens: string[] = [];
  await withYahooLogin(ctx, "owner@yahoo.com", async (login) => {
    if ("accessToken" in login) tokens.push(login.accessToken);
  });
  assert.deepEqual(tokens, ["from-other-refresh"]);
  assert.equal(refreshCalls, 1);
});

test("a revoked grant with nothing newer saved still asks to reconnect", async () => {
  const { ctx } = context((async () =>
    json(400, { error: "invalid_grant" })) as typeof fetch);
  ctx.credentials = {
    provider: "yahoo",
    accessToken: "expired",
    refreshToken: "refresh-1",
    expiresAt: 0,
  };
  ctx.loadSavedCredentials = async () => ctx.credentials;
  await assert.rejects(
    withYahooLogin(ctx, "owner@yahoo.com", async () => "never"),
    (error: unknown) =>
      error instanceof MailboxProviderError && error.kind === "auth",
  );
});
