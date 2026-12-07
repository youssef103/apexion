import assert from "node:assert/strict";
import test from "node:test";
import { selectMergeSampleContacts } from "./merge-sample-logic";

test("disabled contact access hides cached real samples", () => {
  const cached = [{ id: "contact-1", name: "Sam", emails: [{ value: "sam@example.com" }] }];
  assert.deepEqual(selectMergeSampleContacts(cached, false), []);
  assert.equal(selectMergeSampleContacts(cached, true)[0]?.label, "Sam");
});
