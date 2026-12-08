import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calendarEmbedSnippet,
  calendarInlineEmbedSnippet,
  calendarSiteEmbedSnippet,
} from "./embed-snippet.ts";

const URL_ = "https://app.example.com/calendar-embed.js";
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

test("the floating snippet is one async script tag with the widget id", () => {
  const snippet = calendarEmbedSnippet(URL_, ID);
  assert.match(snippet, /^<script\n/);
  assert.match(snippet, new RegExp(`src="${URL_}"`));
  assert.match(snippet, new RegExp(`data-calendar-widget="${ID}"`));
  assert.match(snippet, /\n  async\n><\/script>$/);
  assert.doesNotMatch(snippet, /data-widget=/);
});

test("the inline snippet is a placeholder plus a script without an id", () => {
  const snippet = calendarInlineEmbedSnippet(URL_, ID);
  const [div, script] = snippet.split("\n");
  assert.equal(div, `<div data-systemcraft-calendar-inline="${ID}"></div>`);
  assert.equal(script, `<script src="${URL_}" async></script>`);
});

test("attribute values are escaped", () => {
  const snippet = calendarEmbedSnippet('https://x.test/"><img>', '"&<>');
  assert.match(snippet, /src="https:\/\/x\.test\/&quot;&gt;&lt;img&gt;"/);
  assert.match(snippet, /data-calendar-widget="&quot;&amp;&lt;&gt;"/);
});

test("the Sites snippet carries the snapshot nonce placeholder", () => {
  const floating = calendarSiteEmbedSnippet(URL_, ID, "floating");
  assert.equal(
    floating,
    `<script nonce="__SC_NONCE__" src="${URL_}" data-calendar-widget="${ID}" async></script>`,
  );
  const inline = calendarSiteEmbedSnippet(URL_, ID, "inline");
  assert.match(
    inline,
    new RegExp(
      `^<div data-systemcraft-calendar-inline="${ID}"></div><script nonce="__SC_NONCE__"`,
    ),
  );
  assert.doesNotMatch(inline, /data-calendar-widget/);
});
