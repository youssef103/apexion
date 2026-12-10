import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { featureFlagSchema } from "@systemcraft/shared";

const ALL_ON = {
  ...Object.fromEntries(featureFlagSchema.options.map((flag) => [flag, true])),
  disabledSocialPlatforms: [],
  disabledLocationFeatures: [],
};

const state: {
  timer: Record<string, unknown> | null;
  brandColors: { name: string; hex: string }[] | null;
  brandCalls: (string | null)[];
} = { timer: null, brandColors: null, brandCalls: [] };

mock.module("@systemcraft/db", {
  namedExports: {
    findCountdownTimerForImage: async () => state.timer,
    getWorkspaceFeaturesIfExists: async () => ALL_ON,
    findCountdownBrandColors: async (_ws: string, boardId: string | null) => {
      state.brandCalls.push(boardId);
      return state.brandColors;
    },
  },
});
mock.module("@/platform/security/shared-rate-limit", {
  namedExports: { checkSharedLimit: async () => ({ allowed: true }) },
});

const { GET } = await import("@/app/api/marketing/countdown/[id]/gif/route");

const ID = "0f0e0d0c-0b0a-4908-8706-050403020100";
let version = 0;

function timer(endsAt: string, settings: Record<string, unknown>) {
  // A fresh updatedAt per case keeps the route's per-second cache out of the way.
  version += 1;
  return {
    id: ID,
    workspaceId: "11111111-1111-4111-8111-111111111111",
    name: "Sale",
    template: "simple",
    endsAt,
    settings,
    createdAt: "2020-01-01T00:00:00Z",
    updatedAt: `2026-01-01T00:00:${String(version).padStart(2, "0")}Z`,
  };
}

async function get(query = "") {
  return GET(new Request(`https://app.example.com/api/marketing/countdown/${ID}/gif${query}`), {
    params: Promise.resolve({ id: ID }),
  });
}

function paletteOf(gif: Uint8Array): number[][] {
  const size = 2 << (gif[10]! & 7);
  return Array.from({ length: size }, (_, i) => [...gif.subarray(13 + i * 3, 16 + i * 3)]);
}

const FUTURE = new Date(Date.now() + 3 * 86_400_000).toISOString();
const PAST = "2021-01-01T00:00:00Z";

test("no explicit colours: the linked board, else the default board, colours the GIF", async () => {
  state.brandCalls = [];
  state.brandColors = [{ name: "Primary", hex: "#C2410C" }];
  state.timer = timer(FUTURE, {});
  const res = await get();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/gif");
  assert.deepEqual(paletteOf(new Uint8Array(await res.arrayBuffer()))[2], [0xc2, 0x41, 0x0c]);
  assert.deepEqual(state.brandCalls, [null]);

  state.timer = timer(FUTURE, { brandBoardId: "22222222-2222-4222-8222-222222222222" });
  await get();
  assert.deepEqual(state.brandCalls, [null, "22222222-2222-4222-8222-222222222222"]);
});

test("explicit colours skip the brand board", async () => {
  state.brandCalls = [];
  state.timer = timer(FUTURE, { colors: { background: "#000000", text: "#FFFFFF", accent: "#00FF00" } });
  const palette = paletteOf(new Uint8Array(await (await get()).arrayBuffer()));
  assert.deepEqual(palette.slice(0, 3), [[0, 0, 0], [255, 255, 255], [0, 255, 0]]);
  assert.deepEqual(state.brandCalls, []);
});

test("?lang=ar and ?digits=arabic change the image; unknown values are ignored", async () => {
  state.brandColors = null;
  state.timer = timer(FUTURE, {});
  const en = new Uint8Array(await (await get()).arrayBuffer());
  const ar = new Uint8Array(await (await get("?lang=ar")).arrayBuffer());
  const arDigits = new Uint8Array(await (await get("?lang=ar&digits=arabic")).arrayBuffer());
  const height = (gif: Uint8Array) => gif[8]! | (gif[9]! << 8);
  assert.ok(height(ar) > height(en), "Arabic labels are taller");
  assert.notDeepEqual(ar, arDigits);
  const fr = new Uint8Array(await (await get("?lang=fr")).arrayBuffer());
  assert.equal(height(fr), height(en));
  // The stored language is the default when no override is given.
  state.timer = timer(FUTURE, { language: "ar" });
  assert.equal(height(new Uint8Array(await (await get()).arrayBuffer())), height(ar));
});

test("expired image action redirects to the image, or draws the final frame", async () => {
  state.timer = timer(PAST, { expiredAction: "image", expiredImageUrl: "https://cdn.example.com/over.gif" });
  const redirected = await get();
  assert.equal(redirected.status, 302);
  assert.equal(redirected.headers.get("location"), "https://cdn.example.com/over.gif");

  state.timer = timer(PAST, { expiredAction: "image", expiredImageUrl: "/media/over.png" });
  assert.equal((await get()).headers.get("location"), "https://app.example.com/media/over.png");

  state.timer = timer(PAST, { expiredAction: "image" });
  const frame = await get();
  assert.equal(frame.status, 200);
  const bytes = new Uint8Array(await frame.arrayBuffer());
  assert.ok((bytes[6]! | (bytes[7]! << 8)) > 1, "a real frame, not the hidden pixel");

  state.timer = timer(PAST, { expiredAction: "hide" });
  const hidden = new Uint8Array(await (await get()).arrayBuffer());
  assert.deepEqual([hidden[6], hidden[8]], [1, 1]);
});
