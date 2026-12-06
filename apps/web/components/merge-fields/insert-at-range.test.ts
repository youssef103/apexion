import assert from "node:assert/strict";
import test from "node:test";
import { insertAtRange } from "./insert-at-range.ts";

test("inserts at the caret and returns the caret after the text", () => {
  assert.deepEqual(
    insertAtRange("Hello !", { start: 6, end: 6 }, "{{contact.first_name}}"),
    { value: "Hello {{contact.first_name}}!", caret: 28 },
  );
});

test("replaces a selection and appends without one", () => {
  assert.deepEqual(insertAtRange("Hi NAME", { start: 3, end: 7 }, "{{a.b}}"), {
    value: "Hi {{a.b}}",
    caret: 10,
  });
  assert.equal(
    insertAtRange("abc", { start: null, end: null }, "{{a.b}}")?.value,
    "abc{{a.b}}",
  );
});

test("respects the length limit instead of cutting a token", () => {
  assert.equal(insertAtRange("abcd", { start: 4, end: 4 }, "{{a.b}}", 8), null);
  assert.equal(
    insertAtRange("abcd", { start: 4, end: 4 }, "{{a.b}}", 11)?.value,
    "abcd{{a.b}}",
  );
});

test("clamps out-of-range selections", () => {
  assert.equal(insertAtRange("ab", { start: 99, end: 120 }, "X")?.value, "abX");
  assert.equal(insertAtRange("ab", { start: -5, end: 1 }, "X")?.value, "Xb");
});
