import assert from "node:assert/strict";
import test from "node:test";
import { isMutatingProcedure } from "./write-classifier.ts";

test("verbs beginning with a read prefix still require write authorization", () => {
  assert.equal(isMutatingProcedure("mergeContacts"), true);
  assert.equal(isMutatingProcedure("cancelAppointment"), true);
});

test("read queries and explicit write exceptions retain their classifications", () => {
  for (const name of ["me", "canPublish", "getAppointment", "listContacts"]) {
    assert.equal(isMutatingProcedure(name), false, name);
  }
  for (const name of [
    "getManageLink",
    "getLink",
    "listModels",
    "presence",
    "testStep",
    "aiDraft",
  ]) {
    assert.equal(isMutatingProcedure(name), true, name);
  }
});
