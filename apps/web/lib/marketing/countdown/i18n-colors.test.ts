import assert from "node:assert/strict";
import test from "node:test";
import { hasArabic, shapeArabic, visualOrder } from "./arabic.ts";
import { ARABIC_GLYPH_DATA } from "./arabic-glyphs.ts";
import { expiredImageRedirect, expiredImageTarget } from "./expired-image.ts";
import { layoutText, localizeDigits } from "./font.ts";
import { COUNTDOWN_LABELS } from "./labels.ts";
import {
  brandBoardCountdownColors,
  contrastRatio,
  countdownGifPalette,
  DEFAULT_COUNTDOWN_COLORS,
  parseHex,
  resolveCountdownColors,
} from "./palette.ts";
import { renderCountdownGif } from "./render.ts";
import {
  countdownDigitsParam,
  countdownLanguageParam,
  countdownSettingsProblem,
  readCountdownSettings,
} from "./settings.ts";

const hex = (text: string) => [...text].map((ch) => ch.codePointAt(0)!.toString(16)).join(" ");

test("Arabic letters take their joined forms", () => {
  // ساعات: seen initial, alef final, ain initial, alef final, teh isolated.
  assert.equal(hex(shapeArabic("ساعات")), "feb3 fe8e fecb fe8e fe95");
  // دقائق: dal isolated, qaf initial, alef final, yeh-hamza initial, qaf final.
  assert.equal(hex(shapeArabic("دقائق")), "fea9 fed7 fe8e fe8b fed6");
  // Lam + alef is the mandatory ligature, isolated or final.
  assert.equal(hex(shapeArabic("لا سلام")), "fefb 20 feb3 fefc fee1");
  // Combining marks are skipped for joining and dropped.
  assert.equal(shapeArabic("بِب"), shapeArabic("بب"));
  // Non-Arabic text passes through.
  assert.equal(shapeArabic("SALE 10%"), "SALE 10%");
});

test("every shaped form the labels need has a glyph", () => {
  for (const language of ["en", "ar"] as const) {
    const all = [...COUNTDOWN_LABELS[language].units, COUNTDOWN_LABELS[language].ended].join("");
    for (const ch of shapeArabic(all)) {
      const code = ch.codePointAt(0)!;
      if (hasArabic(ch) && code !== 0x20) assert.ok(ARABIC_GLYPH_DATA[code], `glyph ${code.toString(16)}`);
    }
  }
});

test("bidi: RTL paragraphs reverse words but keep numbers left-to-right", () => {
  assert.equal(visualOrder("خصم 50% الآن", true), "نآلا 50% مصخ");
  assert.equal(visualOrder("AB جد هو 12", false), "AB 12 وه دج");
  assert.equal(visualOrder("SALE 10:30"), "SALE 10:30");
  // Auto direction: the first strong character decides.
  assert.equal(visualOrder("جد AB"), "AB دج");
  // Brackets mirror inside right-to-left runs.
  assert.equal(visualOrder("(جد)", true), "(دج)");
});

test("layoutText keeps Latin metrics and grows for Arabic", () => {
  const latin = layoutText("HOURS", 2);
  assert.deepEqual([latin.width, latin.height, latin.baseline], [58, 14, 14]);
  const arabic = layoutText("ساعات", 2, true);
  assert.ok(arabic.height > 14 && arabic.baseline >= 14);
  assert.ok(arabic.width > 20 && arabic.rects.length > 50);
  // Joined letters touch: in a word of dual-joining letters every column
  // between the first and last pixel is inked.
  const joined = layoutText("منتهي", 2, true);
  const columns = new Set(joined.rects.map(([x]) => x));
  const min = Math.min(...columns);
  const max = Math.max(...columns);
  let gaps = 0;
  for (let x = min; x <= max; x++) if (!columns.has(x)) gaps++;
  assert.equal(gaps, 0, "منتهي is drawn as one connected word");
});

test("Arabic-Indic digits are an option", () => {
  assert.equal(localizeDigits("09:41", "arabic"), "٠٩:٤١");
  assert.equal(localizeDigits("09:41", "latin"), "09:41");
  assert.ok(layoutText("٠٩", 5).rects.length > 0);
});

test("brand board colours map onto the countdown by name, then by tone", () => {
  assert.deepEqual(
    brandBoardCountdownColors([
      { name: "Background", hex: "#FAF7F2" },
      { name: "Primary", hex: "#c2410c" },
      { name: "Text", hex: "#1c1917" },
    ]),
    { background: "#FAF7F2", accent: "#C2410C", text: "#1C1917" },
  );
  // Unnamed (preset) colours: first saturated one is the accent, darkest readable one the text.
  assert.deepEqual(
    brandBoardCountdownColors([
      { name: "Color 1", hex: "#F5F5F4" },
      { name: "Color 2", hex: "#0E7490" },
      { name: "Color 3", hex: "#292524" },
    ]),
    { accent: "#0E7490", text: "#292524" },
  );
  assert.deepEqual(brandBoardCountdownColors([{ name: "bad", hex: "red" }]), {});
});

test("explicit colours win, then the brand board, then defaults; unreadable text is fixed", () => {
  const brand = { accent: "#0E7490", text: "#292524" };
  assert.deepEqual(resolveCountdownColors({ explicit: {}, brand }), {
    background: "#FFFFFF",
    text: "#292524",
    accent: "#0E7490",
    source: "brand",
  });
  assert.deepEqual(resolveCountdownColors({ explicit: { accent: "#ff0000" }, brand }), {
    background: "#FFFFFF",
    text: "#292524",
    accent: "#FF0000",
    source: "timer",
  });
  assert.equal(resolveCountdownColors({}).source, "default");
  const dark = resolveCountdownColors({ explicit: { background: "#000000", text: "#111111" } });
  assert.equal(dark.text, "#FFFFFF");
  assert.ok(contrastRatio(parseHex(dark.text)!, parseHex(dark.background)!) >= 4.5);
});

test("the GIF palette carries the resolved colours", () => {
  const palette = countdownGifPalette({ background: "#000000", text: "#FFFFFF", accent: "#C2410C" });
  assert.equal(palette.length, 8);
  assert.deepEqual(palette[0], [0, 0, 0]);
  assert.deepEqual(palette[1], [255, 255, 255]);
  assert.deepEqual(palette[2], [0xc2, 0x41, 0x0c]);
  assert.deepEqual(countdownGifPalette(DEFAULT_COUNTDOWN_COLORS)[2], [79, 70, 229]);
});

function paletteOf(gif: Uint8Array): number[][] {
  const size = 2 << (gif[10]! & 7);
  return Array.from({ length: size }, (_, i) => [...gif.subarray(13 + i * 3, 16 + i * 3)]);
}

test("rendered GIFs use the given colours and language", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const common = { template: "square_box" as const, startMs: now - 86_400_000, endMs: now + 86_400_000, now, frames: 2, expiredAction: "hide" as const, expiredText: "" };
  const en = renderCountdownGif({ ...common, colors: { background: "#FFFFFF", text: "#111111", accent: "#C2410C" } });
  assert.deepEqual(paletteOf(en.bytes)[2], [0xc2, 0x41, 0x0c]);
  const ar = renderCountdownGif({ ...common, language: "ar", digits: "arabic" });
  assert.equal(ar.frames, 2);
  // Arabic labels are taller than the 14px Latin ones.
  assert.ok(ar.height > en.height);
  assert.notDeepEqual(ar.bytes, renderCountdownGif({ ...common, language: "ar" }).bytes);
});

test("image expired action: zeroed final frame with the caption", () => {
  const now = 1_000_000_000_000;
  const plain = renderCountdownGif({ template: "ring", startMs: now - 5000, endMs: now - 1, now, expiredAction: "image", expiredText: "", language: "ar" });
  assert.deepEqual([plain.frames, plain.expired], [1, true]);
  const captioned = renderCountdownGif({ template: "ring", startMs: now - 5000, endMs: now - 1, now, expiredAction: "image", expiredText: "انتهى الوقت", language: "ar" });
  assert.equal(captioned.width, plain.width);
  assert.ok(captioned.height > plain.height);
});

test("expired image URLs: https or same-origin paths only, redirected not fetched", () => {
  const origin = "https://app.example.com";
  assert.equal(expiredImageTarget("https://cdn.example.com/a.png", origin), "https://cdn.example.com/a.png");
  assert.equal(expiredImageTarget("/media/a.png", origin), "https://app.example.com/media/a.png");
  assert.equal(expiredImageTarget("/media/a.png", "http://localhost:3000"), "http://localhost:3000/media/a.png");
  for (const bad of ["", "http://cdn.example.com/a.png", "//evil.example/a.png", "javascript:alert(1)", "/\\evil", "data:image/png;base64,AA"]) {
    assert.equal(expiredImageTarget(bad, origin), null, bad);
  }
  assert.equal(expiredImageTarget("/media/a.png", null), null);
  assert.equal(expiredImageTarget("https://cdn.example.com/a.png", null), "https://cdn.example.com/a.png");
  const response = expiredImageRedirect("https://cdn.example.com/a.png", origin)!;
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://cdn.example.com/a.png");
  assert.equal(expiredImageRedirect("", origin), null);
});

test("settings read leniently and validate strictly", () => {
  const read = readCountdownSettings({ expiredAction: "image", colors: { accent: "nope" }, language: "ar", digits: "arabic" });
  assert.equal(read.expiredAction, "image");
  assert.equal(read.language, "ar");
  assert.equal(read.digits, "arabic");
  assert.deepEqual(read.colors, {});
  assert.equal(read.brandBoardId, null);
  assert.equal(readCountdownSettings(null).expiredAction, "hide");
  assert.equal(countdownSettingsProblem({ expiredImageUrl: "http://x.test/a.png" }), "Use an https:// image URL for the expired image.");
  assert.equal(countdownSettingsProblem({ colors: { text: "red" } }), "Timer colours must be #RRGGBB values.");
  assert.equal(countdownSettingsProblem({ brandBoardId: "x" }), "Choose an existing brand board.");
  assert.equal(countdownSettingsProblem({ expiredAction: "image", expiredImageUrl: "https://cdn.example.com/a.gif", colors: { accent: "#123456" } }), null);
  assert.equal(countdownLanguageParam("AR-eg"), "ar");
  assert.equal(countdownLanguageParam("fr"), null);
  assert.equal(countdownDigitsParam("arabic"), "arabic");
  assert.equal(countdownDigitsParam("roman"), null);
});
