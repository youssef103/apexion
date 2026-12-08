import assert from "node:assert/strict";
import { test } from "node:test";
import type { CalendarLayoutMessage } from "./embed-protocol.ts";
import {
  CALENDAR_INLINE_MAX_HEIGHT,
  CALENDAR_INLINE_MIN_HEIGHT,
  CALENDAR_LAUNCHER_MAX_WIDTH,
  CALENDAR_LAUNCHER_MIN,
  calendarFrameUrl,
  clampInlineHeight,
  acceptFrameMessage,
  clampLauncherSize,
  floatingFrameStyles,
  floatingLocksScroll,
  inlineFrameStyles,
  isMobileWidth,
  resolveFrameKind,
  scriptMountPlan,
} from "./layout.ts";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const OTHER_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

function layout(
  state: CalendarLayoutMessage["state"],
  position: CalendarLayoutMessage["position"] = "bottom-right",
): CalendarLayoutMessage {
  return {
    type: "systemcraft-calendar:layout",
    state,
    position,
    launcher: { width: 190.4, height: 80 },
  };
}

test("the frame URL encodes the id, display and host", () => {
  const url = new URL(
    calendarFrameUrl({
      appOrigin: "https://app.example.com",
      widgetId: "a/b",
      display: "inline",
      host: "shop.example",
    }),
  );
  assert.equal(url.origin, "https://app.example.com");
  assert.equal(url.pathname, "/calendar-widget/a%2Fb");
  assert.equal(url.searchParams.get("display"), "inline");
  assert.equal(url.searchParams.get("host"), "shop.example");
});

test("phones are 640px wide or narrower", () => {
  assert.equal(isMobileWidth(640), true);
  assert.equal(isMobileWidth(641), false);
});

test("a collapsed frame takes the launcher's size on the saved side", () => {
  const right = floatingFrameStyles(layout("collapsed"), false);
  assert.equal(right.width, "191px");
  assert.equal(right.height, "80px");
  assert.equal(right.right, "0");
  assert.equal(right.left, "auto");
  assert.equal(right.visibility, "visible");
  const left = floatingFrameStyles(layout("collapsed", "bottom-left"), false);
  assert.equal(left.left, "0");
  assert.equal(left.right, "auto");
});

test("an open frame is a corner panel on desktop and full screen on phones", () => {
  const desktop = floatingFrameStyles(layout("open"), false);
  assert.equal(desktop.width, "min(420px, 100vw)");
  assert.equal(desktop.height, "min(680px, 100dvh)");
  assert.equal(desktop.top, "auto");
  const phone = floatingFrameStyles(layout("open"), true);
  assert.equal(phone.width, "100vw");
  assert.equal(phone.height, "100dvh");
  assert.equal(phone.top, "0");
  assert.equal(phone.left, "0");
});

test("a hidden frame takes no space and stays invisible", () => {
  const hidden = floatingFrameStyles(layout("hidden"), true);
  assert.equal(hidden.visibility, "hidden");
  assert.equal(hidden.width, "0");
  assert.equal(hidden.height, "0");
});

test("only a full-screen panel locks the page's scroll", () => {
  assert.equal(floatingLocksScroll(layout("open"), true), true);
  assert.equal(floatingLocksScroll(layout("open"), false), false);
  assert.equal(floatingLocksScroll(layout("collapsed"), true), false);
  assert.equal(floatingLocksScroll(layout("hidden"), true), false);
});

test("launcher and inline sizes are clamped", () => {
  assert.deepEqual(clampLauncherSize(null), {
    width: CALENDAR_LAUNCHER_MIN,
    height: CALENDAR_LAUNCHER_MIN,
  });
  assert.equal(
    clampLauncherSize({ width: 9000, height: 10 }).width,
    CALENDAR_LAUNCHER_MAX_WIDTH,
  );
  assert.equal(
    clampLauncherSize({ width: 9000, height: 10 }).height,
    CALENDAR_LAUNCHER_MIN,
  );
  assert.equal(clampInlineHeight(0), CALENDAR_INLINE_MIN_HEIGHT);
  assert.equal(clampInlineHeight(9999), CALENDAR_INLINE_MAX_HEIGHT);
  assert.equal(clampInlineHeight(512.2), 513);
  const inline = inlineFrameStyles(600);
  assert.equal(inline.height, "600px");
  assert.equal(inline.width, "100%");
  assert.equal(inline.position, "static");
});

test("an inline frame never goes floating", () => {
  const size = { type: "systemcraft-calendar:size", height: 400 } as const;
  assert.equal(resolveFrameKind("inline", "inline", layout("open")), null);
  assert.equal(resolveFrameKind("inline", "inline", size), "inline");
});

test("an auto frame commits to the first kind it hears and ignores the other", () => {
  const size = { type: "systemcraft-calendar:size", height: 400 } as const;
  assert.equal(resolveFrameKind("auto", null, layout("collapsed")), "floating");
  assert.equal(resolveFrameKind("auto", null, size), "inline");
  assert.equal(resolveFrameKind("auto", "floating", size), null);
  assert.equal(resolveFrameKind("auto", "inline", layout("open")), null);
  assert.equal(
    resolveFrameKind("auto", "floating", layout("open")),
    "floating",
  );
});

test("a script tag mounts its widget once, inline when asked", () => {
  assert.deepEqual(
    scriptMountPlan({ widgetId: ID, inline: false, inlineIdsOnPage: [] }),
    { widgetId: ID, display: "auto" },
  );
  assert.deepEqual(
    scriptMountPlan({
      widgetId: ` ${ID} `,
      inline: true,
      inlineIdsOnPage: [ID],
    }),
    { widgetId: ID, display: "inline" },
  );
  assert.deepEqual(
    scriptMountPlan({
      widgetId: ID,
      inline: false,
      inlineIdsOnPage: [OTHER_ID],
    }),
    { widgetId: ID, display: "auto" },
  );
});

test("a script tag skips a widget that already has an inline placeholder", () => {
  assert.equal(
    scriptMountPlan({
      widgetId: ID,
      inline: false,
      inlineIdsOnPage: [ID.toUpperCase()],
    }),
    null,
  );
});

test("a script tag with a missing or malformed id mounts nothing", () => {
  assert.equal(
    scriptMountPlan({
      widgetId: undefined,
      inline: false,
      inlineIdsOnPage: [],
    }),
    null,
  );
  assert.equal(
    scriptMountPlan({ widgetId: "", inline: false, inlineIdsOnPage: [] }),
    null,
  );
  assert.equal(
    scriptMountPlan({ widgetId: "abc", inline: true, inlineIdsOnPage: [] }),
    null,
  );
});

test("the loader accepts only messages from the app's own frame", () => {
  const APP = "https://app.example.com";
  const base = {
    origin: APP,
    appOrigin: APP,
    fromFrame: true,
    data: layout("open"),
    display: "auto" as const,
    kind: null,
  };
  assert.equal(acceptFrameMessage(base)?.kind, "floating");
  assert.equal(
    acceptFrameMessage({ ...base, origin: "https://evil.example" }),
    null,
  );
  assert.equal(acceptFrameMessage({ ...base, fromFrame: false }), null);
  assert.equal(acceptFrameMessage({ ...base, data: { type: "nope" } }), null);
  assert.equal(acceptFrameMessage({ ...base, data: "systemcraft" }), null);
  assert.equal(acceptFrameMessage({ ...base, display: "inline" }), null);
  assert.equal(acceptFrameMessage({ ...base, kind: "inline" }), null);
  const size = { type: "systemcraft-calendar:size", height: 400 } as const;
  assert.equal(
    acceptFrameMessage({ ...base, data: size, display: "inline" })?.kind,
    "inline",
  );
});
