import assert from "node:assert/strict";
import test from "node:test";
import { buildMergeCatalog } from "@systemcraft/shared";
import { filterMergeSuggestions, findMergeTrigger } from "./merge-trigger.ts";

test("opens after {{ and follows the text typed", () => {
  assert.deepEqual(findMergeTrigger("Hi {{", 5), {
    start: 3,
    end: 5,
    query: "",
  });
  assert.deepEqual(findMergeTrigger("Hi {{fir", 8), {
    start: 3,
    end: 8,
    query: "fir",
  });
});

test("a closed token, a line break or a fallback ends the suggestion", () => {
  assert.equal(findMergeTrigger("Hi {{contact.email}} there", 26), null);
  assert.equal(findMergeTrigger("{{a\nb", 5), null);
  assert.equal(findMergeTrigger("{{contact.first_name | the", 26), null);
  assert.equal(findMergeTrigger("plain text", 10), null);
});

test("a }} right after the caret is replaced with the token", () => {
  assert.deepEqual(findMergeTrigger("a {{fi}} b", 6), {
    start: 2,
    end: 8,
    query: "fi",
  });
});

test("filters by label, token and sample, every word must match", () => {
  const groups = buildMergeCatalog({
    customFields: [{ id: "f1", slug: "loyalty-tier", name: "Loyalty tier" }],
  });
  const labelOf = (item: { label: string }) => item.label;
  const ids = (query: string) =>
    filterMergeSuggestions(groups, query, labelOf).map((s) => s.item.id);
  assert.ok(ids("").length > 5);
  assert.deepEqual(ids("first"), ["contact.first_name"]);
  assert.deepEqual(ids("contact.last"), ["contact.last_name"]);
  assert.deepEqual(ids("loyalty tier"), ["custom_fields.loyalty-tier"]);
  assert.deepEqual(ids("zzz"), []);
});
