import assert from "node:assert/strict";
import test, { mock } from "node:test";

process.env["AGENT_CONFIG_SECRET"] = Buffer.alloc(32, 7).toString("base64");
process.env["NEXT_PUBLIC_APP_URL"] = "https://app.example.com";
process.env["META_APP_ID"] = "meta-id";
process.env["META_APP_SECRET"] = "meta-secret";
process.env["THREADS_APP_ID"] = "th-id";
process.env["THREADS_APP_SECRET"] = "th-secret";

const here = (path: string) => new URL(path, import.meta.url).href;
const noop = async () => null;
const log: string[] = [];
const behaviour = {
  consumed: null as null | Record<string, unknown>,
  inviteClaimed: true,
  accounts: [] as Record<string, unknown>[],
};
mock.module("@systemcraft/db", {
  namedExports: {
    consumeSocialOAuthState: async () => {
      log.push("consume");
      return behaviour.consumed;
    },
    createSocialOAuthState: noop,
    getWorkspaceFeatures: noop,
    markSocialInviteUsed: async () => {
      log.push("claimInvite");
      return behaviour.inviteClaimed;
    },
    releaseSocialInvite: async () => {
      log.push("releaseInvite");
      return true;
    },
    upsertSocialAccountWithTokens: async (_ws: string, input: Record<string, unknown>) => {
      log.push("saveTokens");
      saved.push(input);
    },
  },
});
const saved: Record<string, unknown>[] = [];
mock.module(here("../../../orpc/feature-guard.ts"), {
  namedExports: { assertSocialIntegration: () => undefined, socialIntegrationEnabled: () => true },
});
mock.module(here("./registry.ts"), {
  namedExports: {
    getSocialConnectorForAuth: () => ({
      listAccounts: async () => {
        log.push("listAccounts");
        return behaviour.accounts;
      },
    }),
  },
});
mock.module(here("../../../../platform/security/shared-rate-limit.ts"), {
  namedExports: { checkSharedLimit: async () => ({ allowed: true, remaining: 1, retryAfterMs: 0 }) },
});

const oauth = await import("./oauth.ts");

function fetchReturning(body: unknown, seen: URL[] = []): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    seen.push(new URL(String(input)));
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
}

test("callback binding cookie only validates for the state it was issued for", () => {
  const state = oauth.generateOAuthState();
  const cookie = oauth.oauthBindingValue(state);
  assert.equal(oauth.verifyOAuthBinding(state, cookie), true);
  assert.equal(oauth.verifyOAuthBinding(oauth.generateOAuthState(), cookie), false); // attacker's state
  assert.equal(oauth.verifyOAuthBinding(state, null), false); // victim browser without the cookie
  assert.equal(oauth.verifyOAuthBinding(state, "x"), false);
  const header = oauth.oauthBindingSetCookie("facebook", state);
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Lax/);
  assert.match(header, /Path=\/auth\/social/);
});

test("Meta short-lived tokens are exchanged with fb_exchange_token", async () => {
  const seen: URL[] = [];
  const tokens = await oauth.exchangeLongLivedToken(
    "facebook",
    "short",
    fetchReturning({ access_token: "long", expires_in: 5184000 }, seen),
  );
  assert.deepEqual(tokens, { accessToken: "long", expiresIn: 5184000 });
  assert.equal(seen[0]!.searchParams.get("grant_type"), "fb_exchange_token");
  assert.equal(seen[0]!.searchParams.get("fb_exchange_token"), "short");
  assert.equal(seen[0]!.searchParams.get("client_id"), "meta-id");
});

test("Threads uses th_exchange_token then th_refresh_token", async () => {
  const seen: URL[] = [];
  const f = fetchReturning({ access_token: "th-long", expires_in: 5184000 }, seen);
  await oauth.exchangeLongLivedToken("threads", "short", f);
  assert.equal(seen[0]!.origin, "https://graph.threads.net");
  assert.equal(seen[0]!.pathname, "/access_token");
  assert.equal(seen[0]!.searchParams.get("grant_type"), "th_exchange_token");
  await oauth.renewSocialAuth("threads", { accessToken: "th-long" }, f);
  assert.equal(seen[1]!.pathname, "/refresh_access_token");
  assert.equal(seen[1]!.searchParams.get("grant_type"), "th_refresh_token");
  assert.equal(seen[1]!.searchParams.get("access_token"), "th-long");
});

test("renewal capability: Meta and Threads renew the access token, others need a refresh token", () => {
  assert.equal(oauth.canRefreshSocialAuth("threads", { accessToken: "a" }), true);
  assert.equal(oauth.canRefreshSocialAuth("facebook", { accessToken: "a" }), true);
  assert.equal(oauth.canRefreshSocialAuth("youtube", { accessToken: "a" }), false);
  assert.equal(oauth.canRefreshSocialAuth("youtube", { accessToken: "a", refreshToken: "r" }), true);
  assert.equal(oauth.needsLongLivedExchange("pinterest"), false);
});

test("token failures expose only the status, never the provider body", async () => {
  const leaky: typeof fetch = async () => new Response("client_secret=meta-secret", { status: 400 });
  await assert.rejects(oauth.exchangeLongLivedToken("facebook", "s", leaky), (e: Error) => {
    assert.equal(e.message, "Token request failed (400).");
    return true;
  });
});

const account = {
  externalId: "page1",
  name: "Page",
  capabilities: { supportsSchedule: true, supportsMedia: true, supportsInsights: true },
  raw: { access_token: "page-token" },
};
const tokenFetch: typeof fetch = async () =>
  new Response(JSON.stringify({ access_token: "tok", expires_in: 5000 }), { status: 200 });

test("completeSocialOAuth rejects a callback without the starting browser's cookie, before touching state", async () => {
  log.length = 0;
  const state = oauth.generateOAuthState();
  const result = await oauth.completeSocialOAuth("facebook", state, "code", { fetch: tokenFetch, binding: null });
  assert.deepEqual(result, { ok: false, reason: "state" });
  assert.deepEqual(log, []);
});

test("invite is claimed atomically BEFORE any token is saved; a lost claim saves nothing", async () => {
  const state = oauth.generateOAuthState();
  const binding = oauth.oauthBindingValue(state);
  behaviour.consumed = { workspaceId: "w1", platform: "facebook", inviteId: "inv1", verifier: null };
  behaviour.accounts = [account];

  log.length = 0;
  saved.length = 0;
  behaviour.inviteClaimed = false;
  let fetched = 0;
  const counting: typeof fetch = async (...args) => {
    fetched++;
    return tokenFetch(...args);
  };
  const lost = await oauth.completeSocialOAuth("facebook", state, "code", { fetch: counting, binding });
  assert.equal(lost.ok, false);
  assert.deepEqual(log, ["consume", "claimInvite"]);
  assert.equal(saved.length, 0);
  assert.equal(fetched, 0, "no provider call after a lost claim");

  log.length = 0;
  behaviour.inviteClaimed = true;
  behaviour.consumed = { workspaceId: "w1", platform: "facebook", inviteId: "inv1", verifier: null };
  const won = await oauth.completeSocialOAuth("facebook", state, "code", { fetch: tokenFetch, binding });
  assert.equal(won.ok, true);
  assert.ok(log.indexOf("claimInvite") < log.indexOf("saveTokens"), log.join(","));
  assert.equal(log.filter((entry) => entry === "claimInvite").length, 1);
  // Page tokens never expire, so no expiry is stored for them.
  assert.equal((saved[0]!["tokens"] as Record<string, unknown>)["tokenExpiresAt"], null);
});

test("a failed token exchange hands the claimed invite back for a retry", async () => {
  const state = oauth.generateOAuthState();
  const binding = oauth.oauthBindingValue(state);
  behaviour.consumed = { workspaceId: "w1", platform: "facebook", inviteId: "inv1", verifier: null };
  behaviour.inviteClaimed = true;
  log.length = 0;
  saved.length = 0;
  const failing: typeof fetch = async () => new Response("{}", { status: 400 });
  const result = await oauth.completeSocialOAuth("facebook", state, "code", { fetch: failing, binding });
  assert.equal(result.ok, false);
  assert.deepEqual(log, ["consume", "claimInvite", "releaseInvite"]);
  assert.equal(saved.length, 0);
});
