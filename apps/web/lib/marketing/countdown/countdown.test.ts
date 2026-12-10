import assert from "node:assert/strict";
import test from "node:test";
import { TtlLruCache } from "./cache.ts";
import { drawableText } from "./font.ts";
import {
  changedRegion,
  encodeGif,
  lzwDecode,
  lzwEncode,
  transparentPixelGif,
} from "./gif-encoder.ts";
import {
  COUNTDOWN_MAX_BYTES,
  countdownParts,
  EVERGREEN_MAX_AGE_MS,
  renderCountdownGif,
  resolveCountdownWindow,
} from "./render.ts";

function ascii(bytes: Uint8Array, from: number, to: number) {
  return String.fromCharCode(...bytes.subarray(from, to));
}

test("LZW round-trips, including past the 4096-code table reset", () => {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 8;
  for (const length of [0, 1, 2, 300, 20_000]) {
    const input = Uint8Array.from({ length }, random);
    const encoded = lzwEncode(input, 3);
    assert.deepEqual(lzwDecode(encoded, 3, length), input, `length ${length}`);
  }
  const flat = new Uint8Array(50_000).fill(2);
  assert.deepEqual(lzwDecode(lzwEncode(flat, 2), 2, flat.length), flat);
});

test("GIF has a valid header, logical screen and trailer", () => {
  const gif = encodeGif({
    width: 3,
    height: 2,
    palette: [
      [0, 0, 0],
      [255, 255, 255],
      [255, 0, 0],
    ],
    frames: [{ pixels: Uint8Array.from([0, 1, 2, 2, 1, 0]), delayCs: 100 }],
  });
  assert.equal(ascii(gif, 0, 6), "GIF89a");
  assert.equal(gif[6], 3);
  assert.equal(gif[8], 2);
  assert.equal(gif[10]! & 0x80, 0x80); // global colour table
  assert.equal(gif.at(-1), 0x3b);
  assert.throws(() =>
    encodeGif({ width: 2, height: 2, palette: [[0, 0, 0]], frames: [{ pixels: new Uint8Array(3), delayCs: 0 }] }),
  );
  assert.equal(ascii(transparentPixelGif(), 0, 6), "GIF89a");
});

test("changedRegion finds the smallest differing rectangle", () => {
  const a = new Uint8Array(20);
  const b = a.slice();
  assert.equal(changedRegion(a, b, 5, 4), null);
  b[1 * 5 + 2] = 1;
  b[2 * 5 + 3] = 2;
  const region = changedRegion(a, b, 5, 4);
  assert.deepEqual(region?.rect, { x: 2, y: 1, width: 2, height: 2 });
  assert.deepEqual([...(region?.pixels ?? [])], [1, 0, 0, 2]);
});

test("countdown parts", () => {
  assert.deepEqual(countdownParts(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000 + 999), {
    days: 2,
    hours: 3,
    minutes: 4,
    seconds: 5,
  });
  assert.deepEqual(countdownParts(-5), { days: 0, hours: 0, minutes: 0, seconds: 0 });
});

test("evergreen windows start at the recipient's start, bounded", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const base = { endsAt: "2027-01-01T00:00:00Z", createdAt: "2026-12-01T00:00:00Z", evergreenHours: 24, now };
  const fixed = resolveCountdownWindow({ ...base, mode: "fixed", evergreenStart: null });
  assert.equal(fixed.endMs, Date.parse(base.endsAt));
  assert.equal(fixed.startMs, Date.parse(base.createdAt));
  const start = now / 1000 - 3600;
  const evergreen = resolveCountdownWindow({ ...base, mode: "evergreen", evergreenStart: start });
  assert.equal(evergreen.endMs, now - 3_600_000 + 24 * 3_600_000);
  // Future or too-old starts fall back to now.
  for (const bad of [now / 1000 + 3600, (now - EVERGREEN_MAX_AGE_MS) / 1000 - 1, null]) {
    const window = resolveCountdownWindow({ ...base, mode: "evergreen", evergreenStart: bad });
    assert.equal(window.startMs, now);
  }
});

test("renders 60 one-second frames within the size budget for every template", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  for (const template of [
    "minimalist",
    "simple",
    "progress",
    "ring",
    "wheel",
    "deadline_dial",
    "round_grid",
    "array_view",
    "square_box",
  ] as const) {
    const out = renderCountdownGif({
      template,
      startMs: now - 86_400_000,
      endMs: now + 3 * 86_400_000,
      now,
      expiredAction: "hide",
      expiredText: "",
    });
    assert.equal(out.frames, 60, template);
    assert.equal(out.expired, false);
    assert.ok(out.bytes.length < COUNTDOWN_MAX_BYTES, template);
    assert.equal(ascii(out.bytes, 0, 6), "GIF89a");
  }
});

test("near the end only the remaining seconds are rendered; expired honours the action", () => {
  const now = 1_000_000_000_000;
  const near = renderCountdownGif({ template: "simple", startMs: now - 1000, endMs: now + 5000, now, expiredAction: "hide", expiredText: "" });
  assert.equal(near.frames, 6);
  const hidden = renderCountdownGif({ template: "simple", startMs: now - 1000, endMs: now - 1, now, expiredAction: "hide", expiredText: "" });
  assert.deepEqual([hidden.width, hidden.height, hidden.expired], [1, 1, true]);
  const text = renderCountdownGif({ template: "simple", startMs: now - 1000, endMs: now, now, expiredAction: "text", expiredText: "Sale over!" });
  assert.equal(text.expired, true);
  assert.ok(text.width > 1);
  // Arabic expiry text is shaped and drawn, not dropped.
  const arabic = renderCountdownGif({ template: "simple", startMs: now - 1000, endMs: now, now, expiredAction: "text", expiredText: "انتهى" });
  assert.equal(arabic.frames, 1);
  assert.ok(arabic.width > 40);
  // Text the fonts cannot draw falls back to a zeroed countdown frame.
  const emoji = renderCountdownGif({ template: "simple", startMs: now - 1000, endMs: now, now, expiredAction: "text", expiredText: "🎉🎉" });
  assert.equal(emoji.frames, 1);
  assert.ok(emoji.width > 100);
});

test("font keeps only drawable characters", () => {
  assert.equal(drawableText("Sale — ends soon!"), "SALE ENDS SOON!");
  assert.equal(drawableText("انتهى"), "انتهى");
  // Harakat are dropped; letters stay in logical order.
  assert.equal(drawableText("ثَوَانٍ"), "ثوان");
  assert.equal(drawableText("🎉"), "");
});

test("TTL LRU cache expires and evicts", () => {
  const cache = new TtlLruCache<string>({ maxEntries: 2, maxSize: 10, ttlMs: 100 });
  cache.set("a", "A", 4, 0);
  cache.set("b", "B", 4, 0);
  assert.equal(cache.get("a", 50), "A"); // a is now most recent
  cache.set("c", "C", 4, 50); // evicts b
  assert.equal(cache.get("b", 50), undefined);
  assert.equal(cache.get("a", 200), undefined); // expired
  cache.set("big", "X", 11, 0); // larger than the cache: ignored
  assert.equal(cache.get("big", 0), undefined);
});
