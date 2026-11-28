import assert from "node:assert/strict";
import test from "node:test";
import {
  findConflictingFaqs,
  findConflictingGapSources,
} from "./knowledge-conflicts.ts";

test("a single FAQ is never a conflict", () => {
  const result = findConflictingFaqs([
    { id: "a", question: "Refund window?", answer: "30 days" },
  ]);
  assert.equal(result.size, 0);
});

test("two FAQs with the same question and different answers conflict — both are flagged", () => {
  const result = findConflictingFaqs([
    { id: "a", question: "Refund window?", answer: "30 days" },
    { id: "b", question: "  REFUND WINDOW?  ", answer: "7 days" },
  ]);
  assert.deepEqual([...result].sort(), [
    ["a", 1],
    ["b", 1],
  ]);
});

test("same question and same answer is not a conflict", () => {
  const result = findConflictingFaqs([
    { id: "a", question: "Refund window?", answer: "30 days" },
    { id: "b", question: "Refund window?", answer: "30 days" },
  ]);
  assert.equal(result.size, 0);
});

test("different questions are not a conflict even with different answers", () => {
  const result = findConflictingFaqs([
    { id: "a", question: "Refund window?", answer: "30 days" },
    { id: "b", question: "Shipping cost?", answer: "Free" },
  ]);
  assert.equal(result.size, 0);
});

test("all three members of a three-way contradiction are flagged with 2", () => {
  const result = findConflictingFaqs([
    { id: "a", question: "Q?", answer: "one" },
    { id: "b", question: "Q?", answer: "two" },
    { id: "c", question: "Q?", answer: "three" },
  ]);
  assert.deepEqual([...result].sort(), [
    ["a", 2],
    ["b", 2],
    ["c", 2],
  ]);
});

test("a gap consulted one source is not a conflict; 2+ sources flag all", () => {
  assert.equal(findConflictingGapSources([{ sourceIds: ["a"] }]).size, 0);
  const result = findConflictingGapSources([{ sourceIds: ["a", "b", "c"] }]);
  assert.deepEqual([...result].sort(), [
    ["a", 2],
    ["b", 2],
    ["c", 2],
  ]);
});
