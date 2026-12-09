import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import {
  createMailboxTransaction,
  exchangeMailboxCode,
  mailboxAuthorizationUrl,
  mailboxOAuthConfigured,
  MailboxReconnectError,
  openMailboxTransaction,
  refreshMailboxTokens,
  sealMailboxTransaction,
} from "./oauth.ts";

const env = process.env as unknown as Record<string, string | undefined>;
const KEYS = [
  "GOOGLE_OAUTH_CLIENT_ID",
  "GOOGLE_OAUTH_CLIENT_SECRET",
  "MICROSOFT_OAUTH_CLIENT_ID",
  "MICROSOFT_OAUTH_CLIENT_SECRET",
  "YAHOO_OAUTH_CLIENT_ID",
  "YAHOO_OAUTH_CLIENT_SECRET",
  "NEXT_PUBLIC_APP_URL",
  "AGENT_CONFIG_SECRET",
] as const;
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((key) => [key, env[key]]));
  env["GOOGLE_OAUTH_CLIENT_ID"] = "g-client";
  env["GOOGLE_OAUTH_CLIENT_SECRET"] = "g-secret";
  env["MICROSOFT_OAUTH_CLIENT_ID"] = "ms-client";
  env["MICROSOFT_OAUTH_CLIENT_SECRET"] = "ms-secret";
  env["YAHOO_OAUTH_CLIENT_ID"] = "y-client";
  env["YAHOO_OAUTH_CLIENT_SECRET"] = "y-secret";
  env["NEXT_PUBLIC_APP_URL"] = "http://localhost:3000";
  env["AGENT_CONFIG_SECRET"] = "KXvB5cVtLp3wO8fQ0sY1nU2hJ7dR4gE6mZiC9aTbXc0=";
});
afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete env[key];
    else env[key] = saved[key];
  }
});

const WORKSPACE = "0193d0c4-1111-7000-8000-000000000001";

function tokenFetch(status: number, body: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
}

test("configured only with a client, secret and app origin", () => {
  assert.equal(mailboxOAuthConfigured("google"), true);
  delete env["MICROSOFT_OAUTH_CLIENT_SECRET"];
  assert.equal(mailboxOAuthConfigured("outlook"), false);
});

test("Google asks for offline Gmail access with PKCE on the mailbox callback", () => {
  const transaction = createMailboxTransaction({
    provider: "google",
    ownerId: "user-1",
    workspaceId: WORKSPACE,
  });
  const url = new URL(mailboxAuthorizationUrl(transaction));
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(
    url.searchParams.get("scope"),
    "https://www.googleapis.com/auth/gmail.modify",
  );
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    "http://localhost:3000/auth/mailboxes/google/callback",
  );
  assert.equal(url.searchParams.get("state"), transaction.state);
});

test("Outlook asks for mail read and send", () => {
  const transaction = createMailboxTransaction({
    provider: "outlook",
    ownerId: "user-1",
    workspaceId: WORKSPACE,
  });
  const scopes = new URL(mailboxAuthorizationUrl(transaction)).searchParams
    .get("scope")
    ?.split(" ");
  assert.deepEqual(scopes, [
    "offline_access",
    "User.Read",
    "Mail.ReadWrite",
    "Mail.Send",
  ]);
});

test("a sealed transaction opens only unexpired and untampered", () => {
  const transaction = createMailboxTransaction({
    provider: "outlook",
    ownerId: "user-1",
    workspaceId: WORKSPACE,
  });
  const cookie = sealMailboxTransaction(transaction);
  assert.deepEqual(openMailboxTransaction(cookie), transaction);
  assert.equal(openMailboxTransaction(cookie, transaction.expiresAt + 1), null);
  assert.equal(openMailboxTransaction(`${cookie.slice(0, -4)}AAAA`), null);
  assert.equal(openMailboxTransaction("not-a-cookie"), null);
});

test("a grant without the mailbox scope is refused", async () => {
  const transaction = createMailboxTransaction({
    provider: "google",
    ownerId: "user-1",
    workspaceId: WORKSPACE,
  });
  await assert.rejects(
    exchangeMailboxCode(
      "code",
      transaction,
      tokenFetch(200, {
        access_token: "a",
        refresh_token: "r",
        expires_in: 3600,
        scope: "openid",
      }),
    ),
    /permission wasn't granted/,
  );
  const tokens = await exchangeMailboxCode(
    "code",
    transaction,
    tokenFetch(200, {
      access_token: "a",
      refresh_token: "r",
      expires_in: 3600,
      scope: "https://www.googleapis.com/auth/gmail.modify",
    }),
    1_000,
  );
  assert.deepEqual(tokens, {
    accessToken: "a",
    refreshToken: "r",
    expiresAt: 3_601_000,
  });
});

test("a revoked refresh token asks the owner to reconnect", async () => {
  await assert.rejects(
    refreshMailboxTokens(
      "outlook",
      "old",
      tokenFetch(400, { error: "invalid_grant" }),
    ),
    MailboxReconnectError,
  );
  // A refresh that returns no new refresh token keeps the old one.
  const tokens = await refreshMailboxTokens(
    "google",
    "keep-me",
    tokenFetch(200, { access_token: "new", expires_in: 60 }),
    0,
  );
  assert.equal(tokens.refreshToken, "keep-me");
});

/** A token endpoint double that records each request body. */
function recordingFetch(body: unknown) {
  const sent: URLSearchParams[] = [];
  const doFetch = (async (_url: string, init?: RequestInit) => {
    sent.push(new URLSearchParams(String(init?.body ?? "")));
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { sent, doFetch };
}

test("Yahoo is configured only with its own client and secret", () => {
  assert.equal(mailboxOAuthConfigured("yahoo"), true);
  delete env["YAHOO_OAUTH_CLIENT_SECRET"];
  assert.equal(mailboxOAuthConfigured("yahoo"), false);
  assert.equal(mailboxOAuthConfigured("google"), true);
});

test("Yahoo asks for its address and mail read/write, without PKCE", () => {
  const transaction = createMailboxTransaction({
    provider: "yahoo",
    ownerId: "user-1",
    workspaceId: WORKSPACE,
  });
  const url = new URL(mailboxAuthorizationUrl(transaction));
  assert.equal(url.origin, "https://api.login.yahoo.com");
  assert.equal(url.pathname, "/oauth2/request_auth");
  assert.equal(url.searchParams.get("client_id"), "y-client");
  assert.equal(url.searchParams.get("scope"), "openid email mail-w");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    "http://localhost:3000/auth/mailboxes/yahoo/callback",
  );
  assert.equal(url.searchParams.get("state"), transaction.state);
  assert.ok(url.searchParams.get("nonce"));
  // Yahoo doesn't document PKCE; the sealed state cookie protects the flow.
  assert.equal(url.searchParams.get("code_challenge"), null);
});

test("a Yahoo grant needs no echoed scope and sends no PKCE verifier", async () => {
  const transaction = createMailboxTransaction({
    provider: "yahoo",
    ownerId: "user-1",
    workspaceId: WORKSPACE,
  });
  const { sent, doFetch } = recordingFetch({
    access_token: "a",
    refresh_token: "r",
    expires_in: 3600,
    id_token: "x.y.z",
    xoauth_yahoo_guid: "GUID",
  });
  const tokens = await exchangeMailboxCode("code", transaction, doFetch, 0);
  assert.deepEqual(tokens, {
    accessToken: "a",
    refreshToken: "r",
    expiresAt: 3_600_000,
  });
  assert.equal(sent[0]?.get("code_verifier"), null);
  assert.equal(
    sent[0]?.get("redirect_uri"),
    "http://localhost:3000/auth/mailboxes/yahoo/callback",
  );
});

test("a Yahoo refresh sends the redirect URI and keeps a rotated refresh token", async () => {
  const { sent, doFetch } = recordingFetch({
    access_token: "new-access",
    refresh_token: "rotated",
    expires_in: 3600,
  });
  const tokens = await refreshMailboxTokens("yahoo", "old", doFetch, 0);
  assert.equal(tokens.refreshToken, "rotated");
  assert.equal(
    sent[0]?.get("redirect_uri"),
    "http://localhost:3000/auth/mailboxes/yahoo/callback",
  );
  await assert.rejects(
    refreshMailboxTokens(
      "yahoo",
      "old",
      tokenFetch(400, { error: "invalid_grant" }),
    ),
    (error: unknown) =>
      error instanceof MailboxReconnectError && /Yahoo/.test(error.message),
  );
});
