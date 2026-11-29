import assert from "node:assert/strict";
import test from "node:test";
import {
  CUSTOM_CODE_MAX_SOURCE,
  CustomCodeError,
  evaluateCustomCode,
} from "./custom-code.ts";

const scope = {
  values: { score: 7, tier: "gold" },
  contact: { email: "Ada@Example.com", tags: ["vip", "beta"] },
  data: {},
};

test("evaluates arithmetic, comparison and boolean logic over the scope", () => {
  assert.equal(evaluateCustomCode("values.score * 2 + 1", scope), 15);
  assert.equal(
    evaluateCustomCode("values.score >= 5 && values.tier == 'gold'", scope),
    true,
  );
  assert.equal(evaluateCustomCode("!(values.score < 3) || false", scope), true);
});

test("string helpers and concatenation", () => {
  assert.equal(
    evaluateCustomCode("lower(contact.email)", scope),
    "ada@example.com",
  );
  assert.equal(
    evaluateCustomCode("'Hi ' + upper(values.tier)", scope),
    "Hi GOLD",
  );
  assert.equal(
    evaluateCustomCode("includes(contact.tags, 'vip')", scope),
    true,
  );
  assert.equal(evaluateCustomCode("length(contact.tags)", scope), 2);
});

test("missing paths resolve to undefined instead of reaching the prototype", () => {
  assert.equal(evaluateCustomCode("values.missing", scope), undefined);
  assert.equal(evaluateCustomCode("values.toString", scope), undefined);
  assert.equal(evaluateCustomCode("nothere.deep.path", scope), undefined);
});

test("forbidden keys and unknown functions are rejected", () => {
  assert.throws(
    () => evaluateCustomCode("values.constructor", scope),
    CustomCodeError,
  );
  assert.throws(
    () => evaluateCustomCode("values.__proto__", scope),
    CustomCodeError,
  );
  assert.throws(
    () => evaluateCustomCode("fetch('https://x')", scope),
    CustomCodeError,
  );
  assert.equal(evaluateCustomCode("process.env", scope), undefined);
});

test("syntax errors and oversized input fail with CustomCodeError", () => {
  assert.throws(
    () => evaluateCustomCode("values.score +", scope),
    CustomCodeError,
  );
  assert.throws(() => evaluateCustomCode("(1 + 2", scope), CustomCodeError);
  assert.throws(() => evaluateCustomCode("1; 2", scope), CustomCodeError);
  assert.throws(
    () => evaluateCustomCode("1+".repeat(CUSTOM_CODE_MAX_SOURCE), scope),
    CustomCodeError,
  );
});

test("nesting and length limits stop oversized expressions", () => {
  const deep = `${"(".repeat(40)}1${")".repeat(40)}`;
  assert.equal(evaluateCustomCode(deep, scope), 1);
  const tooDeep = `${"(".repeat(200)}1${")".repeat(200)}`;
  assert.throws(() => evaluateCustomCode(tooDeep, scope), CustomCodeError);
  const heavy = Array.from({ length: 120 }, () => "1").join("+");
  assert.equal(evaluateCustomCode(heavy, scope), 120);
});

test("the custom code editor enforces the same source limit as the evaluator", async () => {
  const { configSchemaForKind } = await import("./workflow-fields.ts");
  const schema = configSchemaForKind("customCode");
  assert.equal(
    schema.safeParse({ code: "a".repeat(CUSTOM_CODE_MAX_SOURCE) }).success,
    true,
  );
  assert.equal(
    schema.safeParse({ code: "a".repeat(CUSTOM_CODE_MAX_SOURCE + 1) }).success,
    false,
  );
});
