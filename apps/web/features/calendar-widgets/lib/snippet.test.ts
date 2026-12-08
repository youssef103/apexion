import assert from "node:assert/strict";
import test from "node:test";
import {
  calendarWidgetPreviewUrl,
  calendarWidgetSnippet,
  normalizeOrigin,
} from "./snippet.ts";

const ID = "3f1c2a9e-8b7d-4c6e-9f00-1a2b3c4d5e6f";

test("builds the floating snippet as one script tag", () => {
  assert.equal(
    calendarWidgetSnippet({
      origin: "https://app.example.com",
      widgetId: ID,
      mode: "floating",
    }),
    [
      "<script",
      '  src="https://app.example.com/calendar-embed.js"',
      `  data-calendar-widget="${ID}"`,
      "  async",
      "></script>",
    ].join("\n"),
  );
});

test("builds the inline snippet as a placeholder followed by the same script", () => {
  const snippet = calendarWidgetSnippet({
    origin: "https://app.example.com/",
    widgetId: ID,
    mode: "inline",
  });
  const [placeholder, ...script] = snippet.split("\n");
  assert.equal(
    placeholder,
    `<div data-systemcraft-calendar-inline="${ID}"></div>`,
  );
  assert.equal(
    script.join("\n"),
    calendarWidgetSnippet({
      origin: "https://app.example.com",
      widgetId: ID,
      mode: "floating",
    }),
  );
});

test("collapses to the expected single-line shape", () => {
  const oneLine = calendarWidgetSnippet({
    origin: "https://app.example.com",
    widgetId: ID,
    mode: "floating",
  })
    .replace(/\n\s*/g, " ")
    .replace(" >", ">");
  assert.equal(
    oneLine,
    `<script src="https://app.example.com/calendar-embed.js" data-calendar-widget="${ID}" async></script>`,
  );
});

test("escapes attribute values", () => {
  const snippet = calendarWidgetSnippet({
    origin: "https://app.example.com",
    widgetId: '"><script>',
    mode: "inline",
  });
  assert.ok(!snippet.includes('"><script>'));
  assert.ok(snippet.includes("&quot;&gt;&lt;script&gt;"));
});

test("normalizes the origin", () => {
  assert.equal(
    normalizeOrigin(" https://app.example.com// "),
    "https://app.example.com",
  );
});

test("builds the preview URL of the embed page", () => {
  assert.equal(
    calendarWidgetPreviewUrl("https://app.example.com/", ID),
    `https://app.example.com/calendar-widget/${ID}?preview=1`,
  );
});
