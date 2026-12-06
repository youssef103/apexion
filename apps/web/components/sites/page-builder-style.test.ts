import assert from "node:assert/strict";
import test from "node:test";
import {
  applyVisibility,
  deviceBreakpoint,
  formatSides,
  isHiddenAt,
  numberToStoredValue,
  overrideCount,
  parseSides,
  resetBreakpointStyles,
  resetStyleValue,
  setSide,
  setStyleValue,
  setVisibleAt,
  styleState,
  visibilityMap,
  withGlobalValue,
  resetGlobalSettings,
} from "./page-builder-style";
import { sanitizeGlobalStyleValue } from "@systemcraft/shared";

test("devices map to breakpoints", () => {
  assert.equal(deviceBreakpoint("desktop"), "base");
  assert.equal(deviceBreakpoint("tablet"), "tablet");
  assert.equal(deviceBreakpoint("phone"), "phone");
});

test("setting a value writes the responsive key and validates it", () => {
  const base = setStyleValue({}, "base", "color", "#112233");
  assert.deepEqual(base, { settings: { color: "#112233" }, valid: true });
  const tablet = setStyleValue(base.settings, "tablet", "fontSize", "20px");
  assert.equal(tablet.settings["tablet.fontSize"], "20px");
  const phone = setStyleValue(tablet.settings, "phone", "padding", "8px 16px");
  assert.equal(phone.settings["phone.padding"], "8px 16px");
  const bad = setStyleValue(phone.settings, "phone", "color", "javascript:alert(1)");
  assert.equal(bad.valid, false);
  assert.equal(bad.settings, phone.settings);
  assert.equal(setStyleValue({}, "base", "padding", "9999px").valid, false);
});

test("an empty value removes the key, and base hidden 0 is not stored", () => {
  const set = setStyleValue({ color: "#111111", "phone.color": "#222222" }, "phone", "color", "");
  assert.deepEqual(set.settings, { color: "#111111" });
  assert.deepEqual(setStyleValue({ hidden: "1" }, "base", "hidden", "0").settings, {});
  assert.equal(setStyleValue({}, "tablet", "hidden", "0").settings["tablet.hidden"], "0");
});

test("reset removes only that breakpoint's property and leaves other settings", () => {
  const settings = { color: "#111111", "tablet.color": "#222222", url: "/x" };
  assert.deepEqual(resetStyleValue(settings, "tablet", "color"), { color: "#111111", url: "/x" });
  assert.equal(resetStyleValue(settings, "phone", "color"), settings);
});

test("effective value cascades desktop to tablet to phone and reports the source", () => {
  const settings = { fontSize: "24px", "tablet.fontSize": "20px" };
  const phone = styleState(settings, "phone", "fontSize", "block");
  assert.equal(phone.effective, "20px");
  assert.equal(phone.source, "tablet");
  assert.equal(phone.overridden, false);
  assert.equal(phone.own, undefined);
  const tablet = styleState(settings, "tablet", "fontSize", "block");
  assert.equal(tablet.overridden, true);
  assert.equal(tablet.own, "20px");
  const base = styleState(settings, "base", "fontSize", "block");
  assert.equal(base.effective, "24px");
  assert.equal(base.source, "base");
  const none = styleState({}, "phone", "color", "block");
  assert.deepEqual(none, { own: undefined, effective: undefined, source: null, overridden: false });
});

test("invalid stored values are ignored by the state", () => {
  assert.equal(styleState({ color: "red" }, "base", "color", "block").effective, undefined);
});

test("override count and reset-all per breakpoint", () => {
  const settings = {
    color: "#111111",
    "tablet.color": "#222222",
    "tablet.padding": "8px",
    "phone.fontSize": "14px",
    author: "Ann",
  };
  assert.equal(overrideCount(settings, "tablet", "block"), 2);
  assert.deepEqual(resetBreakpointStyles(settings, "tablet"), {
    color: "#111111",
    "phone.fontSize": "14px",
    author: "Ann",
  });
  const reset = resetBreakpointStyles(settings, "base");
  assert.equal("color" in reset, false);
  assert.equal(reset.author, "Ann");
  assert.equal(reset["tablet.color"], "#222222");
});

test("visibility is derived from the cascade and stored as the fewest keys", () => {
  assert.deepEqual(visibilityMap({}), { desktop: true, tablet: true, phone: true });
  // Hiding tablet alone keeps phone visible, so phone needs an explicit show.
  assert.deepEqual(setVisibleAt({}, "tablet", false), { "tablet.hidden": "1", "phone.hidden": "0" });
  const hideTablet = { "tablet.hidden": "1" };
  // Raw cascade: phone inherits the tablet hiding.
  assert.deepEqual(visibilityMap(hideTablet), { desktop: true, tablet: false, phone: false });
  const showPhone = setVisibleAt(hideTablet, "phone", true);
  assert.deepEqual(showPhone, { "tablet.hidden": "1", "phone.hidden": "0" });
  assert.deepEqual(visibilityMap(showPhone), { desktop: true, tablet: false, phone: true });
  const desktopOnly = applyVisibility({}, { desktop: true, tablet: false, phone: false });
  assert.deepEqual(desktopOnly, { "tablet.hidden": "1" });
  const mobileOnly = applyVisibility({ color: "#111111" }, { desktop: false, tablet: true, phone: true });
  assert.deepEqual(mobileOnly, { color: "#111111", hidden: "1", "tablet.hidden": "0" });
  assert.equal(isHiddenAt(mobileOnly, "base"), true);
  assert.equal(isHiddenAt(mobileOnly, "phone"), false);
  assert.deepEqual(applyVisibility(mobileOnly, { desktop: true, tablet: true, phone: true }), {
    color: "#111111",
  });
});

test("changing one device's visibility leaves the others as they were", () => {
  const hiddenEverywhere = { hidden: "1" };
  const showPhone = setVisibleAt(hiddenEverywhere, "phone", true);
  assert.deepEqual(visibilityMap(showPhone), { desktop: false, tablet: false, phone: true });
});

test("padding sides parse CSS shorthand and format the shortest form", () => {
  assert.deepEqual(parseSides("8px"), [8, 8, 8, 8]);
  assert.deepEqual(parseSides("8px 16px"), [8, 16, 8, 16]);
  assert.deepEqual(parseSides("1px 2px 3px"), [1, 2, 3, 2]);
  assert.deepEqual(parseSides("1px 2px 3px 4px"), [1, 2, 3, 4]);
  assert.deepEqual(parseSides("0 12px"), [0, 12, 0, 12]);
  assert.equal(parseSides("bad"), null);
  assert.equal(parseSides(undefined), null);
  assert.equal(formatSides([8, 8, 8, 8]), "8px");
  assert.equal(formatSides([0, 0, 0, 0]), "0");
  assert.equal(formatSides([8, 16, 8, 16]), "8px 16px");
  assert.equal(formatSides([1, 2, 3, 2]), "1px 2px 3px");
  assert.equal(formatSides([1, 2, 3, 4]), "1px 2px 3px 4px");
});

test("setting one side keeps the others and always yields a valid padding", () => {
  assert.equal(setSide(undefined, 0, 12), "12px 0 0");
  assert.equal(setSide("8px", 1, 20), "8px 20px 8px 8px");
  assert.equal(setSide("8px 16px", 3, 0), "8px 16px 8px 0");
  assert.equal(setSide("8px", 2, -5), "8px 8px 0");
  assert.equal(setSide("8px", 0, 99999), "600px 8px 8px");
  const settings = setStyleValue({}, "base", "padding", setSide("8px", 1, 20));
  assert.equal(settings.valid, true);
});

test("numeric controls store the shared validators' canonical form", () => {
  assert.equal(numberToStoredValue("fontSize", 18), "18px");
  assert.equal(numberToStoredValue("fontSize", 2), null);
  assert.equal(numberToStoredValue("width", 50), "50");
  assert.equal(numberToStoredValue("width", 5), null);
  assert.equal(numberToStoredValue("radius", 0), "0px");
  assert.equal(numberToStoredValue("paddingY", 48), "48");
  assert.equal(numberToStoredValue("height", 32.4), "32");
  assert.equal(numberToStoredValue("height", Number.NaN), null);
});

test("global values validate through the shared sanitizer", () => {
  const set = withGlobalValue({}, "global.accent", "#ff0000", sanitizeGlobalStyleValue);
  assert.deepEqual(set, { settings: { "global.accent": "#ff0000" }, valid: true });
  assert.equal(withGlobalValue({}, "global.accent", "red", sanitizeGlobalStyleValue).valid, false);
  assert.deepEqual(
    withGlobalValue({ "global.font": "serif", other: "x" }, "global.font", "", sanitizeGlobalStyleValue).settings,
    { other: "x" },
  );
  assert.equal(withGlobalValue({}, "global.contentWidth", "5000", sanitizeGlobalStyleValue).valid, false);
});

test("resetting global styles clears the page language but preserves unrelated settings", () => {
  assert.deepEqual(
    resetGlobalSettings({ "global.font": "serif", "global.lang": "ar", brandBoardId: "board-id" }),
    { brandBoardId: "board-id" },
  );
});
