import assert from "node:assert/strict";
import crypto from "node:crypto";
import test, { beforeEach, afterEach } from "node:test";
import { SignJWT, exportJWK } from "jose";
import {
  createGoogleCalendarTransaction,
  exchangeGoogleCalendarCode,
  googleCalendarAuthorizationUrl,
  googleCalendarOAuthConfigured,
  mergeFreshTokens,
  openSealedGoogleCalendarTransaction,
  refreshGoogleCalendarTokens,
  revokeGoogleCalendarToken,
  sealGoogleCalendarTransaction,
  type GoogleCalendarTokenSet,
} from "./oauth.ts";

// ---------------------------------------------------------------------------
// Test environment

const ENV_KEYS = [
  "GOOGLE_OAUTH_CLIENT_ID",
  "GOOGLE_OAUTH_CLIENT_SECRET",
  "GOOGLE_OAUTH_REDIRECT_URI",
] as const;

const TEST_ENV: Record<(typeof ENV_KEYS)[number], string> = {
  GOOGLE_OAUTH_CLIENT_ID: "test-client-id",
  GOOGLE_OAUTH_CLIENT_SECRET: "test-client-secret",
  GOOGLE_OAUTH_REDIRECT_URI:
    "http://localhost:3000/auth/google-calendar/callback",
};

/** Test-only encryption key for the sealed-transaction roundtrips. */
const TEST_AGENT_CONFIG_SECRET = "KXvB5cVtLp3wO8fQ0sY1nU2hJ7dR4gE6mZiC9aTbXc0=";

let savedEnv: Record<string, string | undefined> = {};
let savedNodeEnv: string | undefined;

/** Next types mark `NODE_ENV` read-only; tests need to toggle it. */
const env = process.env as unknown as Record<string, string | undefined>;

beforeEach(() => {
  savedEnv = {};
  for (const key of [...ENV_KEYS, "AGENT_CONFIG_SECRET"]) {
    savedEnv[key] = env[key];
  }
  for (const key of ENV_KEYS) {
    env[key] = TEST_ENV[key];
  }
  env["AGENT_CONFIG_SECRET"] ??= TEST_AGENT_CONFIG_SECRET;
  savedNodeEnv = env["NODE_ENV"];
  env["NODE_ENV"] = "test";
});

afterEach(() => {
  for (const key of [...ENV_KEYS, "AGENT_CONFIG_SECRET"]) {
    if (savedEnv[key] === undefined) delete env[key];
    else env[key] = savedEnv[key];
  }
  if (savedNodeEnv === undefined) delete env["NODE_ENV"];
  else env["NODE_ENV"] = savedNodeEnv;
});

// ---------------------------------------------------------------------------
// Fetch fakes

type RecordedCall = {
  url: string;
  method: string;
  headers: Headers;
  body: string;
};

type FakeFetch = typeof fetch & { calls: RecordedCall[] };

type FetchRoute = {
  /** Response for URLs starting with this prefix. */
  urlPrefix: string;
  status: number;
  body: unknown;
};

/** Routes by URL prefix; unmatched URLs reject with a sentinel secret. */
function fakeFetch(routes: FetchRoute[]): FakeFetch {
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const raw = init?.body;
    const body =
      raw instanceof URLSearchParams
        ? raw.toString()
        : typeof raw === "string"
          ? raw
          : "";
    const url = String(input);
    impl.calls.push({ url, method: init?.method ?? "GET", headers, body });
    const route = routes.find((candidate) =>
      url.startsWith(candidate.urlPrefix),
    );
    if (!route) throw new Error("SENTINEL-unrouted-url");
    return new Response(JSON.stringify(route.body), {
      status: route.status,
      headers: { "content-type": "application/json" },
    });
  }) as FakeFetch;
  impl.calls = [];
  return impl;
}

function rejectingFetch(error: unknown): typeof fetch {
  return (async () => {
    throw error;
  }) as typeof fetch;
}

const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events.owned",
  "https://www.googleapis.com/auth/calendar.events.freebusy",
];
const GRANTED_SCOPE = [...CALENDAR_SCOPES, "openid"].join(" ");

// ---------------------------------------------------------------------------
// Local OIDC signing keys (never live Google calls)

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const otherPrivateKey = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
}).privateKey;

const JWKS = {
  keys: [
    {
      ...(await exportJWK(publicKey)),
      kid: "test-key",
      alg: "RS256",
      use: "sig",
    },
  ],
};

async function signIdToken(
  claims: Record<string, unknown>,
  key: crypto.KeyObject = privateKey,
): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .sign(key);
}

function idTokenClaims(overrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: "https://accounts.google.com",
    aud: "test-client-id",
    sub: "google-sub-1",
    nonce: "unused-by-default",
    iat: now,
    exp: now + 3600,
    ...overrides,
  };
}

const TOKEN_ROUTES = (idToken: string): FetchRoute[] => [
  {
    urlPrefix: "https://oauth2.googleapis.com/token",
    status: 200,
    body: {
      access_token: "at-1",
      refresh_token: "rt-1",
      expires_in: 3600,
      scope: GRANTED_SCOPE,
      token_type: "Bearer",
      id_token: idToken,
    },
  },
  {
    urlPrefix: "https://www.googleapis.com/oauth2/v3/certs",
    status: 200,
    body: JWKS,
  },
];

function transaction() {
  return createGoogleCalendarTransaction({
    ownerId: "owner-1",
    workspaceId: "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f",
  });
}

const STORED_TOKENS: GoogleCalendarTokenSet = {
  accessToken: "old-access",
  refreshToken: "old-refresh",
  scopes: CALENDAR_SCOPES,
  subject: "google-sub-1",
  expiresAt: Date.now() + 60 * 60 * 1000,
};

// ---------------------------------------------------------------------------
// Configuration

test("googleCalendarOAuthConfigured reads the Google OAuth env vars", () => {
  assert.equal(googleCalendarOAuthConfigured(), true);
});

test("googleCalendarOAuthConfigured is false without configuration", () => {
  delete env["GOOGLE_OAUTH_CLIENT_ID"];
  assert.equal(googleCalendarOAuthConfigured(), false);
});

test("googleCalendarOAuthConfigured rejects a wrong callback path", () => {
  env["GOOGLE_OAUTH_REDIRECT_URI"] =
    "http://localhost:3000/auth/openai/callback";
  assert.equal(googleCalendarOAuthConfigured(), false);
});

test("googleCalendarOAuthConfigured requires https for the callback in production", () => {
  env["NODE_ENV"] = "production";
  assert.equal(googleCalendarOAuthConfigured(), false);
  env["GOOGLE_OAUTH_REDIRECT_URI"] =
    "https://app.example.com/auth/google-calendar/callback";
  assert.equal(googleCalendarOAuthConfigured(), true);
});

// ---------------------------------------------------------------------------
// Transactions

test("createGoogleCalendarTransaction binds owner, workspace and expiry", () => {
  const first = createGoogleCalendarTransaction({
    ownerId: "owner-1",
    workspaceId: "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f",
  });
  const second = createGoogleCalendarTransaction({
    ownerId: "owner-1",
    workspaceId: "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f",
  });

  assert.equal(first.ownerId, "owner-1");
  assert.equal(first.workspaceId, "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f");
  assert.equal(first.clientId, "test-client-id");
  assert.equal(first.redirectUri, TEST_ENV.GOOGLE_OAUTH_REDIRECT_URI);
  assert.notEqual(first.state, second.state);
  assert.notEqual(first.nonce, second.nonce);
  assert.ok(first.state.length >= 32);
  assert.ok(first.nonce.length >= 32);
  assert.ok(first.expiresAt > Date.now() + 9 * 60 * 1000);
  assert.ok(first.expiresAt <= Date.now() + 10 * 60 * 1000);
});

test("sealed transactions survive a roundtrip and reject tampering", () => {
  const original = transaction();
  const sealed = sealGoogleCalendarTransaction(original);
  assert.deepEqual(openSealedGoogleCalendarTransaction(sealed), original);

  assert.equal(openSealedGoogleCalendarTransaction("garbage"), null);
  const flipped = sealed.slice(0, -4) + "AAAA";
  assert.equal(openSealedGoogleCalendarTransaction(flipped), null);
});

test("expired transactions read as absent", () => {
  const sealed = sealGoogleCalendarTransaction({
    ...transaction(),
    expiresAt: Date.now() - 1000,
  });
  assert.equal(openSealedGoogleCalendarTransaction(sealed), null);
});

// ---------------------------------------------------------------------------
// Authorization URL

test("googleCalendarAuthorizationUrl requests offline access with minimal scopes and a nonce", () => {
  const transaction_ = transaction();
  const url = new URL(googleCalendarAuthorizationUrl(transaction_));

  assert.equal(
    url.origin + url.pathname,
    "https://accounts.google.com/o/oauth2/v2/auth",
  );
  assert.equal(url.searchParams.get("client_id"), "test-client-id");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    TEST_ENV.GOOGLE_OAUTH_REDIRECT_URI,
  );
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("state"), transaction_.state);
  assert.equal(url.searchParams.get("nonce"), transaction_.nonce);
  const scopes = (url.searchParams.get("scope") ?? "").split(" ");
  for (const scope of [...CALENDAR_SCOPES, "openid"]) {
    assert.ok(scopes.includes(scope), `scope missing: ${scope}`);
  }
  assert.ok(![...url.searchParams.values()].includes("test-client-secret"));
});

// ---------------------------------------------------------------------------
// Code exchange with ID-token account binding

test("exchangeGoogleCalendarCode posts the code and verifies the ID token", async () => {
  const transaction_ = transaction();
  const idToken = await signIdToken(
    idTokenClaims({ nonce: transaction_.nonce }),
  );
  const fetchImpl = fakeFetch(TOKEN_ROUTES(idToken));

  const fresh = await exchangeGoogleCalendarCode(
    { code: "abc", transaction: transaction_ },
    { fetchImpl },
  );

  assert.equal(fresh.accessToken, "at-1");
  assert.equal(fresh.refreshToken, "rt-1");
  assert.equal(fresh.subject, "google-sub-1");
  assert.equal(fresh.scopes.length, 3);
  assert.ok(fresh.expiresAt > Date.now() + 30 * 60 * 1000);

  const tokenCall = fetchImpl.calls[0]!;
  assert.equal(tokenCall.url, "https://oauth2.googleapis.com/token");
  assert.equal(tokenCall.method, "POST");
  assert.equal(
    tokenCall.headers.get("authorization"),
    `Basic ${Buffer.from("test-client-id:test-client-secret").toString("base64")}`,
  );
  const body = new URLSearchParams(tokenCall.body);
  assert.equal(body.get("grant_type"), "authorization_code");
  assert.equal(body.get("code"), "abc");
  assert.equal(body.get("redirect_uri"), TEST_ENV.GOOGLE_OAUTH_REDIRECT_URI);
  assert.equal(body.get("client_id"), "test-client-id");
  const jwksCall = fetchImpl.calls.find((call) =>
    call.url.startsWith("https://www.googleapis.com/oauth2/v3/certs"),
  );
  assert.ok(jwksCall, "the ID token must be verified against Google's JWKS");
});

test("exchangeGoogleCalendarCode rejects a response without an ID token", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://oauth2.googleapis.com/token",
      status: 200,
      body: {
        access_token: "at-1",
        refresh_token: "rt-1",
        expires_in: 3600,
        scope: GRANTED_SCOPE,
      },
    },
  ]);
  await assert.rejects(
    exchangeGoogleCalendarCode(
      { code: "abc", transaction: transaction() },
      { fetchImpl },
    ),
    /account/,
  );
});

test("exchangeGoogleCalendarCode rejects a token signed by another key", async () => {
  const idToken = await signIdToken(
    idTokenClaims({ nonce: "n-1" }),
    otherPrivateKey,
  );
  const fetchImpl = fakeFetch(TOKEN_ROUTES(idToken));
  await assert.rejects(
    exchangeGoogleCalendarCode(
      { code: "abc", transaction: transaction() },
      { fetchImpl },
    ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes("SENTINEL"));
      assert.ok(!error.message.includes("signature"));
      return true;
    },
  );
});

test("exchangeGoogleCalendarCode rejects a wrong nonce", async () => {
  const idToken = await signIdToken(idTokenClaims({ nonce: "other-nonce" }));
  const fetchImpl = fakeFetch(TOKEN_ROUTES(idToken));
  await assert.rejects(
    exchangeGoogleCalendarCode(
      { code: "abc", transaction: transaction() },
      { fetchImpl },
    ),
    /account/,
  );
});

test("exchangeGoogleCalendarCode rejects a wrong audience", async () => {
  const idToken = await signIdToken(
    idTokenClaims({ nonce: "n-1", aud: "another-client" }),
  );
  const fetchImpl = fakeFetch(TOKEN_ROUTES(idToken));
  await assert.rejects(
    exchangeGoogleCalendarCode(
      { code: "abc", transaction: transaction() },
      { fetchImpl },
    ),
    /account/,
  );
});

test("exchangeGoogleCalendarCode rejects an expired ID token", async () => {
  const now = Math.floor(Date.now() / 1000);
  const idToken = await signIdToken(
    idTokenClaims({ nonce: "n-1", exp: now - 120, iat: now - 4000 }),
  );
  const fetchImpl = fakeFetch(TOKEN_ROUTES(idToken));
  await assert.rejects(
    exchangeGoogleCalendarCode(
      { code: "abc", transaction: transaction() },
      { fetchImpl },
    ),
    /account/,
  );
});

test("exchangeGoogleCalendarCode rejects a missing required scope", async () => {
  const idToken = await signIdToken(idTokenClaims({ nonce: "n-1" }));
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://oauth2.googleapis.com/token",
      status: 200,
      body: {
        access_token: "at-1",
        refresh_token: "rt-1",
        expires_in: 3600,
        scope: CALENDAR_SCOPES[1]!,
        id_token: idToken,
      },
    },
    {
      urlPrefix: "https://www.googleapis.com/oauth2/v3/certs",
      status: 200,
      body: JWKS,
    },
  ]);
  await assert.rejects(
    exchangeGoogleCalendarCode(
      { code: "abc", transaction: transaction() },
      { fetchImpl },
    ),
    /scope/,
  );
});

test("exchangeGoogleCalendarCode surfaces only the allowlisted token error code", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://oauth2.googleapis.com/token",
      status: 400,
      body: {
        error: "invalid_grant",
        error_description: "Token has been expired or revoked.",
      },
    },
  ]);
  await assert.rejects(
    exchangeGoogleCalendarCode(
      { code: "abc", transaction: transaction() },
      { fetchImpl },
    ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /invalid_grant/);
      assert.ok(!error.message.includes("Token has been expired"));
      return true;
    },
  );
});

test("unlisted token error codes never enter the thrown message", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://oauth2.googleapis.com/token",
      status: 400,
      body: {
        error: "SENSITIVE-provider-error-code",
        error_description: "SENSITIVE-provider-description",
      },
    },
  ]);
  await assert.rejects(
    exchangeGoogleCalendarCode(
      { code: "abc", transaction: transaction() },
      { fetchImpl },
    ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes("SENSITIVE"));
      assert.ok(error.message.includes("Google"));
      return true;
    },
  );
});

test("overlong token error strings are dropped", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://oauth2.googleapis.com/token",
      status: 400,
      body: { error: "x".repeat(200) },
    },
  ]);
  await assert.rejects(
    exchangeGoogleCalendarCode(
      { code: "abc", transaction: transaction() },
      { fetchImpl },
    ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes("xxxxxxxxxx"));
      assert.ok(error.message.includes("Google"));
      return true;
    },
  );
});

test("exchangeGoogleCalendarCode sanitizes network failures", async () => {
  const fetchImpl = rejectingFetch(new Error("SENSITIVE-network-secret"));
  await assert.rejects(
    exchangeGoogleCalendarCode(
      { code: "abc", transaction: transaction() },
      { fetchImpl },
    ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes("SENSITIVE"));
      assert.ok(error.message.includes("Google"));
      return true;
    },
  );
});

// ---------------------------------------------------------------------------
// Refresh token retention

test("mergeFreshTokens takes a fresh refresh token even for another account", () => {
  const merged = mergeFreshTokens(STORED_TOKENS, {
    accessToken: "new-access",
    refreshToken: "new-refresh",
    scopes: STORED_TOKENS.scopes,
    subject: "google-sub-2",
    expiresAt: Date.now() + 3600_000,
  });
  assert.ok(merged);
  assert.equal(merged.refreshToken, "new-refresh");
  assert.equal(merged.subject, "google-sub-2");
});

test("mergeFreshTokens keeps the previous refresh token for the same account", () => {
  const merged = mergeFreshTokens(STORED_TOKENS, {
    accessToken: "new-access",
    refreshToken: null,
    scopes: STORED_TOKENS.scopes,
    subject: "google-sub-1",
    expiresAt: Date.now() + 3600_000,
  });
  assert.ok(merged);
  assert.equal(merged.refreshToken, "old-refresh");
  assert.equal(merged.subject, "google-sub-1");
});

test("mergeFreshTokens never reuses a refresh token for another account", () => {
  const merged = mergeFreshTokens(STORED_TOKENS, {
    accessToken: "new-access",
    refreshToken: null,
    scopes: STORED_TOKENS.scopes,
    subject: "google-sub-2",
    expiresAt: Date.now() + 3600_000,
  });
  assert.equal(merged, null);
});

test("mergeFreshTokens fails when there is no refresh token to keep", () => {
  const merged = mergeFreshTokens(null, {
    accessToken: "new-access",
    refreshToken: null,
    scopes: STORED_TOKENS.scopes,
    subject: "google-sub-1",
    expiresAt: Date.now() + 3600_000,
  });
  assert.equal(merged, null);
});

// ---------------------------------------------------------------------------
// Refreshing access tokens

test("refreshGoogleCalendarTokens posts the stored refresh token and keeps it when omitted", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://oauth2.googleapis.com/token",
      status: 200,
      body: {
        access_token: "rotated-access",
        expires_in: 3600,
        scope: GRANTED_SCOPE,
      },
    },
  ]);

  const refreshed = await refreshGoogleCalendarTokens(STORED_TOKENS, fetchImpl);

  assert.equal(refreshed.refreshToken, "old-refresh");
  assert.equal(refreshed.accessToken, "rotated-access");
  assert.equal(refreshed.scopes.length, 3);
  assert.equal(refreshed.subject, "google-sub-1");

  const call = fetchImpl.calls[0]!;
  assert.equal(call.url, "https://oauth2.googleapis.com/token");
  assert.equal(call.method, "POST");
  const body = new URLSearchParams(call.body);
  assert.equal(body.get("grant_type"), "refresh_token");
  assert.equal(body.get("refresh_token"), "old-refresh");
  assert.equal(body.get("client_id"), "test-client-id");
});

test("refreshGoogleCalendarTokens adopts a rotated refresh token", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://oauth2.googleapis.com/token",
      status: 200,
      body: {
        access_token: "rotated-access",
        refresh_token: "rotated-refresh",
        expires_in: 3600,
        scope: GRANTED_SCOPE,
      },
    },
  ]);
  const refreshed = await refreshGoogleCalendarTokens(STORED_TOKENS, fetchImpl);
  assert.equal(refreshed.refreshToken, "rotated-refresh");
});

test("refreshGoogleCalendarTokens reports failures without leaking the token", async () => {
  const fetchImpl = fakeFetch([
    {
      urlPrefix: "https://oauth2.googleapis.com/token",
      status: 400,
      body: {
        error: "invalid_grant",
        error_description: "Token has been expired or revoked.",
      },
    },
  ]);
  await assert.rejects(
    refreshGoogleCalendarTokens(STORED_TOKENS, fetchImpl),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /invalid_grant/);
      assert.ok(!error.message.includes("old-refresh"));
      return true;
    },
  );
});

test("refreshGoogleCalendarTokens sanitizes network failures", async () => {
  const fetchImpl = rejectingFetch(new Error("SENSITIVE-network-secret"));
  await assert.rejects(
    refreshGoogleCalendarTokens(STORED_TOKENS, fetchImpl),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes("SENSITIVE"));
      assert.ok(error.message.includes("Google"));
      return true;
    },
  );
});

// ---------------------------------------------------------------------------
// Revocation

test("revokeGoogleCalendarToken posts the refresh token and reports the outcome", async () => {
  const ok = fakeFetch([
    {
      urlPrefix: "https://oauth2.googleapis.com/revoke",
      status: 200,
      body: {},
    },
  ]);
  assert.equal(await revokeGoogleCalendarToken("old-refresh", ok), true);
  assert.equal(ok.calls[0]!.url, "https://oauth2.googleapis.com/revoke");
  const body = new URLSearchParams(ok.calls[0]!.body);
  assert.equal(body.get("token"), "old-refresh");

  const rejected = fakeFetch([
    {
      urlPrefix: "https://oauth2.googleapis.com/revoke",
      status: 400,
      body: { error: "invalid_token" },
    },
  ]);
  assert.equal(await revokeGoogleCalendarToken("old-refresh", rejected), false);

  const broken = rejectingFetch(new Error("network down"));
  assert.equal(await revokeGoogleCalendarToken("old-refresh", broken), false);
});
