import assert from "node:assert/strict";
import { register } from "node:module";
import test, { mock } from "node:test";

// `next/server` has no extension-less ESM resolution under plain Node.
register(
  "data:text/javascript," +
    encodeURIComponent(
      'export async function resolve(s, c, n) { return n(s === "next/server" ? "next/server.js" : s, c); }',
    ),
);

const state = { reachedDb: false };
const noop = () => undefined;
const stubs = (names: string[]) => Object.fromEntries(names.map((name) => [name, noop]));

mock.module("@systemcraft/db", {
  namedExports: {
    ...stubs([
      "addVisitorMessage", "createVisitor", "findLatestConversation", "getConversation", "getPublicWidget",
      "getSuggestedQuestionsForBases", "getWidgetSettings", "getWorkspaceFeatures", "hasKnowledge",
      "hasVisitorAttachment", "hasVisitorConversation", "listSourcesForBases", "listVisitorMessages",
      "markSnippetInstalled", "recordVisit", "saveVisitorContactDetails",
    ]),
    requestHumanForVisitor: async () => {
      state.reachedDb = true;
      throw new Error("stop after gate");
    },
  },
});
mock.module("next/server.js", { namedExports: { after: noop } });
mock.module("@/lib/agent/activation", { namedExports: stubs(["agentTakesOver"]) });
mock.module("@/lib/agent/run-turn", { namedExports: stubs(["runAgentTurn"]) });
mock.module("@/lib/realtime/publish", { namedExports: stubs(["publishConversationEvent"]) });
mock.module("@/features/workflows/dispatch", { namedExports: stubs(["dispatchWorkflowTriggers"]) });
mock.module("@/lib/widget/booking-intent", { namedExports: stubs(["looksLikeBookingRequest"]) });
mock.module("@/lib/realtime/token", { namedExports: stubs(["signRealtimeToken"]) });
mock.module("@/platform/storage/public-url", { namedExports: stubs(["profileImageUrl"]) });
mock.module("@/platform/storage/attachments", {
  namedExports: stubs([
    "isAttachmentKey", "isVisitorAttachmentKey", "presignAttachmentDownload", "presignAttachmentUpload", "visitorAttachmentKey",
  ]),
});
mock.module("@/lib/visitor/details", { namedExports: stubs(["captureVisitorDetails", "webUrlOrNull"]) });
mock.module("@/lib/visitor/session", {
  namedExports: stubs(["isHostAllowed", "isStoredDomain", "resolveVisitorToken"]),
});
mock.module("@/lib/visitor/token", {
  namedExports: stubs(["createVisitorSecret", "hashVisitorSecret", "shouldRefreshVisitorToken", "signVisitorToken"]),
});
// Any `visitorProcedure.a.b.handler(fn)` chain resolves to `fn` itself.
const chain: object = new Proxy({}, { get: (_t, key) => (key === "handler" ? (fn: unknown) => fn : chain) });
mock.module("../procedures", { namedExports: { base: chain, visitorProcedure: chain } });
mock.module("./conversation-mappers", { namedExports: stubs(["toConversation", "toMessages"]) });
mock.module("./notifications", { namedExports: stubs(["notifyWorkspace"]) });
mock.module("./realtime", { namedExports: stubs(["publishSavedChange"]) });

const handlers = await import("./widget.ts");
const { FeatureDisabledError, featureFlagSchema } = await import("@systemcraft/shared");

const allOn = {
  ...Object.fromEntries(featureFlagSchema.options.map((flag) => [flag, true])),
  disabledSocialPlatforms: [],
  disabledLocationFeatures: [],
};

const call = async (features: object) =>
  (handlers.requestHuman as unknown as (args: { context: object }) => Promise<unknown>)({
    context: { workspaceId: "w", widgetId: "x", visitor: { id: "v" }, workspaceFeatures: features },
  });

test("requestHuman rejects with FeatureDisabledError when the chat widget is off", async () => {
  state.reachedDb = false;
  await assert.rejects(
    call({ ...allOn, chatWidget: false }),
    (error: unknown) =>
      error instanceof FeatureDisabledError && (error as { data: { flag: string } }).data.flag === "chatWidget",
  );
  assert.equal(state.reachedDb, false);
});

test("requestHuman passes the chat widget gate when it is on", async () => {
  state.reachedDb = false;
  // Past the gate the stubbed settings lookup ends the call; any other
  // rejection than FeatureDisabledError proves the gate let it through.
  await assert.rejects(call(allOn), (error: unknown) => !(error instanceof FeatureDisabledError));

});
