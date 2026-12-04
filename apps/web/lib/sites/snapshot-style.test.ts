import assert from "node:assert/strict";
import test from "node:test";
import { publicSiteCss } from "./snapshot-style";

test("published previews use the app surface tokens and responsive shell", () => {
  const css = publicSiteCss();
  assert.match(css, /--app-background:#f7f7f5/);
  assert.match(css, /\.site-content\{/);
  assert.match(css, /@media \(max-width:640px\)/);
});
