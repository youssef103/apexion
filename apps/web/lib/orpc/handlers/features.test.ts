import assert from "node:assert/strict";
import test, { mock } from "node:test";

const state: {
  missingSocial: string[];
  configured: Record<string, boolean>;
  calendarGoogle: boolean;
  calendarMicrosoft: boolean;
  writes: string[];
} = {
  missingSocial: ["facebook"],
  configured: { outlook: false, google: true, yahoo: true },
  calendarGoogle: false,
  calendarMicrosoft: true,
  writes: [],
};

mock.module("@systemcraft/db", {
  namedExports: {
    getWorkspace: async () => ({ name: "w" }),
    getWorkspaceFeaturePolicy: async () => ({ revision: "1", features: {} }),
    getWorkspaceFeatures: async () => ({}),
    replaceWorkspaceFeaturePolicy: async () => {
      state.writes.push("policy");
      return true;
    },
    setWorkspaceSocialIntegration: async (_w: string, platform: string, enabled: boolean) => {
      state.writes.push(`social:${platform}:${enabled}`);
      return {};
    },
    updateWorkspaceFeatures: async () => {
      state.writes.push("update");
      return {};
    },
  },
});
mock.module("@/features/mailboxes/server", {
  namedExports: { mailboxOAuthConfigured: (provider: string) => state.configured[provider] },
});
mock.module("@/lib/google-calendar/oauth", {
  namedExports: { googleCalendarOAuthConfigured: () => state.calendarGoogle },
});
mock.module("@/lib/microsoft-calendar/oauth", {
  namedExports: { microsoftCalendarOAuthConfigured: () => state.calendarMicrosoft },
});
mock.module("@/lib/marketing/connectors/social/providers", {
  namedExports: {
    socialProviderStatuses: () => [
      ...state.missingSocial.map((platform) => ({ platform, configured: false })),
      { platform: "linkedin", configured: true },
    ],
  },
});
// Any `ownerProcedure.a.b.handler(fn)` chain resolves to `fn` itself.
const chain: object = new Proxy({}, { get: (_t, key) => (key === "handler" ? (fn: unknown) => fn : chain) });
mock.module("../procedures", { namedExports: { ownerProcedure: chain } });

const handlers = await import("./features.ts");
const { LocationFeatureNotConfiguredError } = await import("@systemcraft/shared");

const workspaceId = "00000000-0000-4000-8000-000000000001";
const call = async (fn: unknown, input: unknown) =>
  (fn as (args: { context: object; input: unknown }) => Promise<unknown>)({
    context: { workspaceId, workspaceFeatures: {} },
    input,
  });
const notConfigured = (features: string[]) => (error: unknown) =>
  error instanceof LocationFeatureNotConfiguredError &&
  JSON.stringify((error as { data: { features: string[] } }).data.features) === JSON.stringify(features);

test.beforeEach(() => {
  state.writes = [];
});

test("updateSocialIntegration refuses to enable a platform without keys", async () => {
  await assert.rejects(call(handlers.updateSocialIntegration, { platform: "facebook", enabled: true }), notConfigured(["social:facebook"]));
  assert.deepEqual(state.writes, []);
});

test("updateSocialIntegration still disables an unconfigured platform and enables a configured one", async () => {
  await call(handlers.updateSocialIntegration, { platform: "facebook", enabled: false });
  await call(handlers.updateSocialIntegration, { platform: "linkedin", enabled: true });
  assert.deepEqual(state.writes, ["social:facebook:false", "social:linkedin:true"]);
});

test("update saves flags and never blocks turning flags off", async () => {
  await call(handlers.update, { inbox: false, socialPlanner: true });
  assert.deepEqual(state.writes, ["update"]);
});

test("changePolicy refuses enabling unconfigured mailbox and calendar features", async () => {
  await assert.rejects(
    call(handlers.changePolicy, {
      revision: "1",
      changes: [
        { feature: "mailboxOutlook", enabled: true },
        { feature: "calendarGoogle", enabled: true },
        { feature: "mailboxGoogle", enabled: true },
      ],
    }),
    notConfigured(["mailboxOutlook", "calendarGoogle"]),
  );
  assert.deepEqual(state.writes, []);
});

test("updatePolicy and updatePolicyBatch refuse unconfigured, allow disabling and configured", async () => {
  await assert.rejects(
    call(handlers.updatePolicy, { revision: "1", workspaceId, feature: "social:facebook", enabled: true }),
    notConfigured(["social:facebook"]),
  );
  await assert.rejects(
    call(handlers.updatePolicyBatch, { revision: "1", workspaceId, changes: [{ feature: "calendarGoogle", enabled: true }] }),
    notConfigured(["calendarGoogle"]),
  );
  assert.deepEqual(state.writes, []);
  await call(handlers.updatePolicy, { revision: "1", workspaceId, feature: "mailboxOutlook", enabled: false });
  await call(handlers.updatePolicyBatch, {
    revision: "1",
    workspaceId,
    changes: [{ feature: "mailboxGoogle", enabled: true }, { feature: "calendarMicrosoft", enabled: true }],
  });
  assert.deepEqual(state.writes, ["policy", "policy"]);
});
