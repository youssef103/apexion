import assert from "node:assert/strict";
import test, { beforeEach, afterEach } from "node:test";
import {
  acquireGoogleCalendarAccessToken,
  GoogleCalendarConnectionChangedError,
  GoogleCalendarConnectionInvalidError,
  readStoredTokenSet,
  sealTokenBundle,
  type ConnectionTokenStore,
  type StoredConnectionRecord,
} from "./tokens.ts";
import type { GoogleCalendarTokenSet } from "./oauth.ts";

// ---------------------------------------------------------------------------
// Test environment

const TEST_AGENT_CONFIG_SECRET = "KXvB5cVtLp3wO8fQ0sY1nU2hJ7dR4gE6mZiC9aTbXc0=";

let savedSecret: string | undefined;

beforeEach(() => {
  savedSecret = process.env["AGENT_CONFIG_SECRET"];
  process.env["AGENT_CONFIG_SECRET"] ??= TEST_AGENT_CONFIG_SECRET;
});

afterEach(() => {
  if (savedSecret === undefined) delete process.env["AGENT_CONFIG_SECRET"];
  else process.env["AGENT_CONFIG_SECRET"] = savedSecret;
});

// ---------------------------------------------------------------------------
// Fixtures

function storedTokens(
  overrides: Partial<GoogleCalendarTokenSet> = {},
): GoogleCalendarTokenSet {
  return {
    accessToken: "current-access",
    refreshToken: "current-refresh",
    scopes: [
      "https://www.googleapis.com/auth/calendar.events.owned",
      "https://www.googleapis.com/auth/calendar.events.freebusy",
      "openid",
    ],
    subject: "google-sub-1",
    expiresAt: Date.now() + 60 * 60 * 1000,
    ...overrides,
  };
}

function storedRecord(tokens: GoogleCalendarTokenSet): StoredConnectionRecord {
  const sealed = sealTokenBundle(tokens);
  return {
    encryptedTokens: sealed.encryptedTokens,
    tokenIv: sealed.tokenIv,
    tokenTag: sealed.tokenTag,
  };
}

const FRESH_TOKENS = storedTokens({ accessToken: "refreshed-access" });

/** Store fake recording every operation; `rows` emulates the DB table. */
function fakeStore(rows: StoredConnectionRecord[]): ConnectionTokenStore {
  return {
    load: async () => rows.at(-1) ?? null,
    replaceIfCurrent: async (expectedEncryptedTokens, bundle) => {
      const current = rows.at(-1);
      if (!current || current.encryptedTokens !== expectedEncryptedTokens) {
        return false;
      }
      rows.push({ ...current, ...bundle });
      return true;
    },
    refreshTokens: async () => FRESH_TOKENS,
  } satisfies ConnectionTokenStore;
}

// ---------------------------------------------------------------------------
// Stored bundle roundtrip

test("sealed token bundles survive a roundtrip including the subject", () => {
  const tokens = storedTokens();
  const record = storedRecord(tokens);
  assert.deepEqual(readStoredTokenSet(record), tokens);
});

test("tampered or corrupt bundles read as invalid", () => {
  const good = storedRecord(storedTokens());
  assert.throws(
    () => readStoredTokenSet({ ...good, tokenTag: "AAAA" }),
    GoogleCalendarConnectionInvalidError,
  );
  assert.throws(
    () =>
      readStoredTokenSet({
        encryptedTokens: "garbage",
        tokenIv: "AAAA",
        tokenTag: "AAAA",
      }),
    GoogleCalendarConnectionInvalidError,
  );
});

// ---------------------------------------------------------------------------
// Access-token acquisition orchestration

test("a current access token is returned without any remote call", async () => {
  let refreshed = false;
  const store = fakeStore([storedRecord(storedTokens())]);
  const wrapped = {
    ...store,
    refreshTokens: async () => {
      refreshed = true;
      return FRESH_TOKENS;
    },
  };
  assert.equal(
    await acquireGoogleCalendarAccessToken("ws", wrapped),
    "current-access",
  );
  assert.equal(refreshed, false);
});

test("a near-expiry token is refreshed and persisted over the exact stored bundle", async () => {
  const original = storedRecord(
    storedTokens({
      accessToken: "stale-access",
      expiresAt: Date.now() + 10_000,
    }),
  );
  const rows: StoredConnectionRecord[] = [{ ...original }];
  let replaceArgs: string | null = null;
  const store = fakeStore(rows);
  const wrapped: ConnectionTokenStore = {
    ...store,
    replaceIfCurrent: async (expectedEncryptedTokens, bundle) => {
      replaceArgs = expectedEncryptedTokens;
      return store.replaceIfCurrent(expectedEncryptedTokens, bundle);
    },
  };

  assert.equal(
    await acquireGoogleCalendarAccessToken("ws", wrapped),
    "refreshed-access",
  );
  assert.equal(replaceArgs, original.encryptedTokens);
  const persisted = readStoredTokenSet(rows.at(-1)!);
  assert.equal(persisted.accessToken, "refreshed-access");
});

test("a CAS loss to disconnect never recreates the connection", async () => {
  const original = storedRecord(
    storedTokens({ expiresAt: Date.now() + 10_000 }),
  );
  const rows: StoredConnectionRecord[] = [{ ...original }];
  const store = fakeStore(rows);
  let loads = 0;
  const wrapped: ConnectionTokenStore = {
    load: async () => {
      loads += 1;
      // Simulate the disconnect winning between CAS and the re-read.
      return loads === 1 ? rows.at(-1)! : null;
    },
    replaceIfCurrent: async (expected, bundle) => {
      // The disconnect removed the row: the CAS cannot match, and the
      // orchestration must not create anything.
      rows.length = 0;
      return store.replaceIfCurrent(expected, bundle);
    },
    refreshTokens: store.refreshTokens,
  };

  await assert.rejects(
    acquireGoogleCalendarAccessToken("ws", wrapped),
    GoogleCalendarConnectionInvalidError,
  );
  assert.equal(loads, 2);
  assert.equal(rows.length, 0);
});

test("a CAS loss to reconnect adopts the reconnected bundle", async () => {
  const original = storedRecord(
    storedTokens({ expiresAt: Date.now() + 10_000 }),
  );
  const rows: StoredConnectionRecord[] = [{ ...original }];
  const store = fakeStore(rows);
  let refreshes = 0;
  const wrapped: ConnectionTokenStore = {
    load: store.load,
    replaceIfCurrent: async (expected, bundle) => {
      // A reconnect replaced the row between read and CAS.
      rows.length = 0;
      rows.push(
        storedRecord(storedTokens({ accessToken: "reconnected-access" })),
      );
      return store.replaceIfCurrent(expected, bundle);
    },
    refreshTokens: async (stored) => {
      refreshes += 1;
      return store.refreshTokens(stored);
    },
  };

  assert.equal(
    await acquireGoogleCalendarAccessToken("ws", wrapped),
    "reconnected-access",
  );
  assert.equal(refreshes, 1);
});

test("repeated CAS losses surface a retryable connection-changed error", async () => {
  const rows: StoredConnectionRecord[] = [
    storedRecord(storedTokens({ expiresAt: Date.now() + 10_000 })),
  ];
  const store = fakeStore(rows);
  const wrapped: ConnectionTokenStore = {
    load: store.load,
    replaceIfCurrent: async (expectedEncryptedTokens, bundle) => {
      // The row keeps changing underneath us.
      rows.push(storedRecord(storedTokens({ expiresAt: Date.now() + 10_000 })));
      return store.replaceIfCurrent(expectedEncryptedTokens, {
        ...bundle,
        encryptedTokens: expectedEncryptedTokens,
      });
    },
    refreshTokens: store.refreshTokens,
  };

  await assert.rejects(
    acquireGoogleCalendarAccessToken("ws", wrapped),
    GoogleCalendarConnectionChangedError,
  );
});

test("a revoked refresh token (invalid_grant) requires a reconnect", async () => {
  const store = fakeStore([
    storedRecord(storedTokens({ expiresAt: Date.now() + 10_000 })),
  ]);
  const wrapped: ConnectionTokenStore = {
    load: store.load,
    replaceIfCurrent: store.replaceIfCurrent,
    refreshTokens: async () => {
      throw new Error("Google rejected the token request (invalid_grant).");
    },
  };
  await assert.rejects(
    acquireGoogleCalendarAccessToken("ws", wrapped),
    GoogleCalendarConnectionInvalidError,
  );
});

test("a corrupt stored bundle requires a reconnect", async () => {
  const store = fakeStore([
    {
      encryptedTokens: "garbage",
      tokenIv: "AAAA",
      tokenTag: "AAAA",
    },
  ]);
  await assert.rejects(
    acquireGoogleCalendarAccessToken("ws", store),
    GoogleCalendarConnectionInvalidError,
  );
});

test("a missing connection requires a reconnect", async () => {
  const store = fakeStore([]);
  await assert.rejects(
    acquireGoogleCalendarAccessToken("ws", store),
    GoogleCalendarConnectionInvalidError,
  );
});
