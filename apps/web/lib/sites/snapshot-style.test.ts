import assert from "node:assert/strict";
import test from "node:test";
import { publicSiteCss } from "./snapshot-style";

test("published previews use the app surface tokens and responsive shell", () => {
  const css = publicSiteCss();
  assert.match(css, /--app-background:#f7f7f5/);
  assert.match(css, /\.site-content\{/);
  assert.match(css, /@media \(max-width:640px\)/);
});

test("shell CSS styles the new blocks and no longer depends on inline style attributes", () => {
  const css = publicSiteCss();
  assert.match(css, /\.site-content \.testimonial\b/);
  assert.match(css, /\.site-content \.faq summary:focus-visible/);
  assert.match(css, /\.site-content \.logos img/);
  assert.match(css, /\.site-content \.site-section\.is-styled\{padding-inline:/);
  assert.doesNotMatch(css, /\[style\*=/);
});

test("the stylesheet sets what the app reset would otherwise supply, so canvas and page agree", () => {
  const css = publicSiteCss();
  assert.match(css, /\.site-shell \*,\.site-shell \*::before,\.site-shell \*::after\{box-sizing:border-box\}/);
  assert.match(css, /\.site-content img,\.site-content video\{display:inline-block;[^}]*max-width:100%;height:auto\}/);
  assert.match(css, /\.site-content button,[^{]*\{font:inherit/);
  assert.match(css, /\.site-content \.button\{[^}]*border:0/);
  assert.match(css, /\.site-content a\{[^}]*text-decoration:underline/);
});

test("section and block text color reaches paragraphs and nested text", () => {
  const css = publicSiteCss();
  assert.match(css, /\.site-content p\{[^}]*color:color-mix\(in srgb,currentColor 80%,transparent\)/);
  assert.match(css, /\.site-content \.testimonial blockquote p\{[^}]*color:inherit\}/);
  assert.doesNotMatch(css, /\.site-content \.faq summary\{[^}]*color:/);
  assert.match(css, /\.site-content \.logos-caption\{[^}]*color-mix/);
});

test("the last-column-child margin reset is a default that block rules outrank", () => {
  const css = publicSiteCss();
  // Same specificity as a block rule (`.site-content .sc-b-x`) but earlier in the
  // cascade than the page's block rules, and no `.site-content` prefix to outrank them.
  assert.match(css, /\n\.site-column>:last-child\{margin-bottom:0\}\n/);
  assert.doesNotMatch(css, /\.site-content \.site-column>:last-child/);
});

test("shell CSS carries every countdown template so canvas and publisher match", () => {
  const css = publicSiteCss();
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
  ]) {
    assert.match(css, new RegExp(`\\.site-content \\.countdown-${template}[ {]`), template);
  }
  // Colours come from the timer, else the brand board's CSS variables.
  assert.match(css, /--cd-a:var\(--cd-accent,var\(--brand-color-1,/);
  // The expired state and the hide action rely on [hidden] winning over display rules.
  assert.match(css, /\.site-content \.countdown\[hidden\]/);
});
