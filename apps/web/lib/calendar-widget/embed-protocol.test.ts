import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isCalendarEmbedDisplay,
  isCalendarFrameMessage,
  isCalendarLayoutMessage,
  isCalendarSizeMessage,
  isCalendarViewportMessage,
  isCalendarWidgetId,
} from "./embed-protocol.ts";

const layout = {
  type: "systemcraft-calendar:layout",
  state: "collapsed",
  position: "bottom-right",
  launcher: { width: 180, height: 80 },
};

test("a well-formed layout message passes", () => {
  assert.equal(isCalendarLayoutMessage(layout), true);
  assert.equal(isCalendarLayoutMessage({ ...layout, launcher: null }), true);
  assert.equal(isCalendarFrameMessage(layout), true);
});

test("layout messages with unknown states, positions or sizes are rejected", () => {
  assert.equal(
    isCalendarLayoutMessage({ ...layout, state: "maximized" }),
    false,
  );
  assert.equal(
    isCalendarLayoutMessage({ ...layout, position: "top-left" }),
    false,
  );
  assert.equal(
    isCalendarLayoutMessage({ ...layout, launcher: undefined }),
    false,
  );
  assert.equal(
    isCalendarLayoutMessage({ ...layout, launcher: { width: -1, height: 10 } }),
    false,
  );
  assert.equal(
    isCalendarLayoutMessage({
      ...layout,
      launcher: { width: 10, height: Number.NaN },
    }),
    false,
  );
  assert.equal(
    isCalendarLayoutMessage({
      ...layout,
      launcher: { width: 10, height: 1e9 },
    }),
    false,
  );
});

test("the chat widget's messages are not calendar messages", () => {
  const chat = {
    type: "systemcraft:layout",
    state: "open",
    position: "bottom-right",
  };
  assert.equal(isCalendarFrameMessage(chat), false);
  assert.equal(
    isCalendarViewportMessage({ type: "systemcraft:viewport", mobile: true }),
    false,
  );
});

test("size messages need a finite, bounded height", () => {
  assert.equal(
    isCalendarSizeMessage({ type: "systemcraft-calendar:size", height: 512 }),
    true,
  );
  assert.equal(
    isCalendarSizeMessage({ type: "systemcraft-calendar:size", height: "512" }),
    false,
  );
  assert.equal(
    isCalendarSizeMessage({
      type: "systemcraft-calendar:size",
      height: Number.POSITIVE_INFINITY,
    }),
    false,
  );
  assert.equal(
    isCalendarSizeMessage({
      type: "systemcraft-calendar:size",
      height: 20_000,
    }),
    false,
  );
  assert.equal(isCalendarSizeMessage(null), false);
  assert.equal(isCalendarSizeMessage("systemcraft-calendar:size"), false);
});

test("viewport messages carry a boolean", () => {
  assert.equal(
    isCalendarViewportMessage({
      type: "systemcraft-calendar:viewport",
      mobile: false,
    }),
    true,
  );
  assert.equal(
    isCalendarViewportMessage({
      type: "systemcraft-calendar:viewport",
      mobile: "yes",
    }),
    false,
  );
});

test("display and widget id guards", () => {
  assert.equal(isCalendarEmbedDisplay("inline"), true);
  assert.equal(isCalendarEmbedDisplay("auto"), true);
  assert.equal(isCalendarEmbedDisplay("floating"), false);
  assert.equal(
    isCalendarWidgetId("0f8fad5b-d9cb-469f-a165-70867728950e"),
    true,
  );
  assert.equal(
    isCalendarWidgetId("0F8FAD5B-D9CB-469F-A165-70867728950E"),
    true,
  );
  assert.equal(isCalendarWidgetId("not-a-widget"), false);
  assert.equal(
    isCalendarWidgetId('0f8fad5b-d9cb-469f-a165-70867728950e"><script>'),
    false,
  );
  assert.equal(isCalendarWidgetId(undefined), false);
});
