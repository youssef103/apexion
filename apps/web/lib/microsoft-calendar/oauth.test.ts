import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import {
  MicrosoftReconnectError,
  createMicrosoftTransaction,
  exchangeMicrosoftCode,
  microsoftAuthorizationUrl,
  microsoftCalendarOAuthConfigured,
  openMicrosoftTransaction,
  refreshMicrosoftTokens,
  sealMicrosoftTransaction,
} from "./oauth.ts";

const env = process.env as unknown as Record<string, string | undefined>;
const KEYS = [
  "MICROSOFT_OAUTH_CLIENT_ID",
  "MICROSOFT_OAUTH_CLIENT_SECRET",
  "MICROSOFT_OAUTH_REDIRECT_URI",
  "AGENT_CONFIG_SECRET",
] as const;
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((key) => [key, env[key]]));
  env["MICROSOFT_OAUTH_CLIENT_ID"] = "ms-client";
  env["MICROSOFT_OAUTH_CLIENT_SECRET"] = "ms-secret";
  env["MICROSOFT_OAUTH_REDIRECT_URI"] =
    "http://localhost:3000/auth/microsoft-calendar/callback";
  env["AGENT_CONFIG_SECRET"] = "KXvB5cVtLp3wO8fQ0sY1nU2hJ7dR4gE6mZiC9aTbXc0=";
});
afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete env[key];
    else env[key] = saved[key];
  }
});

const tokenFetch = (
  status: number,
  body: unknown,
  seen: URLSearchParams[] = [],
): typeof fetch =>
  (async (_url: unknown, init?: RequestInit) => {
    seen.push(new URLSearchParams(String(init?.body)));
    return Response.json(body, { status });
  }) as typeof fetch;

test("configuration requires all three values and the callback path", () => {
  assert.equal(microsoftCalendarOAuthConfigured(), true);
  env["MICROSOFT_OAUTH_REDIRECT_URI"] = "http://localhost:3000/somewhere/else";
  assert.equal(microsoftCalendarOAuthConfigured(), false);
  delete env["MICROSOFT_OAUTH_CLIENT_SECRET"];
  env["MICROSOFT_OAUTH_REDIRECT_URI"] =
    "http://localhost:3000/auth/microsoft-calendar/callback";
  assert.equal(microsoftCalendarOAuthConfigured(), false);
});

test("authorization uses PKCE and the calendar scopes", () => {
  const transaction = createMicrosoftTransaction({
    ownerId: "u",
    workspaceId: crypto.randomUUID(),
  });
  const url = new URL(microsoftAuthorizationUrl(transaction));
  assert.equal(url.hostname, "login.microsoftonline.com");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("state"), transaction.state);
  assert.match(url.searchParams.get("scope")!, /Calendars\.ReadWrite/);
  assert.match(url.searchParams.get("scope")!, /offline_access/);
  assert.notEqual(url.searchParams.get("code_challenge"), transaction.verifier);
});

test("a sealed transaction round-trips, expires and rejects tampering", () => {
  const transaction = createMicrosoftTransaction({
    ownerId: "u",
    workspaceId: crypto.randomUUID(),
  });
  const cookie = sealMicrosoftTransaction(transaction);
  assert.deepEqual(openMicrosoftTransaction(cookie), transaction);
  assert.equal(
    openMicrosoftTransaction(cookie, transaction.expiresAt + 1),
    null,
  );
  assert.equal(openMicrosoftTransaction(`${cookie.slice(0, -4)}AAAA`), null);
  assert.equal(openMicrosoftTransaction("garbage"), null);
});

test("code exchange sends the verifier and returns tokens; a missing scope is refused", async () => {
  const transaction = createMicrosoftTransaction({
    ownerId: "u",
    workspaceId: crypto.randomUUID(),
  });
  const seen: URLSearchParams[] = [];
  const tokens = await exchangeMicrosoftCode(
    "code-1",
    transaction,
    tokenFetch(
      200,
      {
        access_token: "a",
        refresh_token: "r",
        expires_in: 3600,
        scope: "Calendars.ReadWrite User.Read",
      },
      seen,
    ),
    1_000,
  );
  assert.equal(seen[0]!.get("code_verifier"), transaction.verifier);
  assert.equal(seen[0]!.get("grant_type"), "authorization_code");
  assert.deepEqual(tokens, {
    accessToken: "a",
    refreshToken: "r",
    expiresAt: 1_000 + 3_600_000,
    scopes: ["Calendars.ReadWrite", "User.Read"],
  });
  await assert.rejects(
    exchangeMicrosoftCode(
      "c",
      transaction,
      tokenFetch(200, {
        access_token: "a",
        refresh_token: "r",
        expires_in: 60,
        scope: "User.Read",
      }),
    ),
  );
});

test("refresh keeps the old refresh token when none is rotated and maps invalid_grant", async () => {
  const kept = await refreshMicrosoftTokens(
    "old-refresh",
    tokenFetch(200, { access_token: "new", expires_in: 3600 }),
    0,
  );
  assert.equal(kept.refreshToken, "old-refresh");
  assert.equal(kept.accessToken, "new");
  await assert.rejects(
    refreshMicrosoftTokens("x", tokenFetch(400, { error: "invalid_grant" })),
    MicrosoftReconnectError,
  );
  await assert.rejects(
    refreshMicrosoftTokens("x", tokenFetch(500, { error: "server_error" })),
    (e: unknown) => !(e instanceof MicrosoftReconnectError),
  );
});
