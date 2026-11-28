import assert from "node:assert/strict";
import test from "node:test";
import {
  CONDITION_FIELDS,
  conditionConfigSchema,
  defaultConditionConfig,
  fieldByValue,
  operatorsForFieldKind,
} from "./workflow-conditions.ts";
import {
  evaluateBranches,
  initialContext,
  matchesBranch,
  matchesSegment,
} from "./workflow-executor.ts";

const ctx = (contact: Record<string, unknown>) =>
  initialContext("contactTag", contact);

test("condition catalog exposes every observed GHL field grouped", () => {
  assert.equal(
    CONDITION_FIELDS.length >= 26,
    true,
    `field count ${CONDITION_FIELDS.length}`,
  );
  for (const label of [
    "All fields",
    "Standard fields",
    "Contact details",
    "Full name",
    "First name",
    "Last name",
    "Email",
    "Phone",
    "Address 1",
    "City",
    "State",
    "Postal code",
    "Country",
    "Full address",
    "Company name",
    "Contact type",
    "Date of birth",
    "Time zone",
    "Assigned user",
    "Source",
    "Tags",
    "DND enabled channels",
    "Website",
    "Valid email",
    "Valid WhatsApp",
    "Last appointment at",
  ]) {
    assert.ok(
      CONDITION_FIELDS.some((f) => f.label === label),
      label,
    );
  }
});

test("operators follow the field kind", () => {
  assert.deepEqual(operatorsForFieldKind("tags"), [
    "Includes",
    "Does not include",
    "Is empty",
    "Is not empty",
  ]);
  assert.ok(operatorsForFieldKind("email").includes("Is empty"));
  assert.ok(operatorsForFieldKind("date").includes("Is before"));
  assert.ok(operatorsForFieldKind("number").includes("Greater than"));
  assert.deepEqual(operatorsForFieldKind("boolean"), ["Is", "Is not"]);
  assert.equal(fieldByValue("tags")?.kind, "tags");
});

test("every field × operator evaluates without throwing", () => {
  const context = ctx({
    email: "a@example.com",
    tags: ["vip"],
    validEmail: true,
  });
  for (const field of CONDITION_FIELDS) {
    for (const operator of operatorsForFieldKind(field.kind)) {
      const result = matchesSegment(context, {
        field: field.value,
        operator,
        value: field.kind === "tags" ? ["vip"] : "a@example.com",
        join: "AND",
      });
      assert.equal(typeof result, "boolean", `${field.label} / ${operator}`);
    }
  }
  assert.equal(
    matchesSegment(ctx({ tags: ["vip", "lead"] }), {
      field: "tags",
      operator: "Includes",
      value: ["vip", "lead"],
    }),
    true,
  );
  assert.equal(
    matchesSegment(ctx({ tags: ["vip"] }), {
      field: "tags",
      operator: "Includes",
      value: ["vip", "lead"],
    }),
    false,
  );
  assert.equal(
    matchesSegment(ctx({ validEmail: true }), {
      field: "validEmail",
      operator: "Is",
      value: "true",
    }),
    true,
  );
  assert.equal(
    matchesSegment(ctx({ email: "a@example.com" }), {
      field: "email",
      operator: "Contains",
      value: "example",
    }),
    true,
  );
});

test("unresolved fields evaluate false and report diagnostics", () => {
  const diagnostics: string[] = [];
  assert.equal(
    matchesSegment(
      ctx({}),
      { field: "companyName", operator: "Is", value: "Acme" },
      diagnostics,
    ),
    false,
  );
  assert.ok(diagnostics.some((item) => item.includes("Unresolved field")));
});

test("AND/OR segments and multiple branches with None fallback", () => {
  const branches = [
    {
      name: "Branch",
      segments: [
        {
          field: "firstName",
          operator: "Is",
          value: "Jane",
          join: "AND" as const,
        },
        {
          field: "email",
          operator: "Contains",
          value: "example",
          join: "OR" as const,
        },
      ],
    },
  ];
  assert.equal(
    matchesBranch(
      ctx({ firstName: "Jane", email: "other@test.com" }),
      branches[0]!,
    ),
    true,
  );
  assert.equal(
    matchesBranch(
      ctx({ firstName: "John", email: "a@example.com" }),
      branches[0]!,
    ),
    true,
  );
  assert.equal(
    matchesBranch(
      ctx({ firstName: "John", email: "other@test.com" }),
      branches[0]!,
    ),
    false,
  );

  const evaluated = evaluateBranches(
    ctx({ firstName: "Other", email: "x@test.com" }),
    branches,
  );
  assert.equal(evaluated.matched, false, "None branch taken");
});

test("saved condition config validates and round-trips", () => {
  const config = defaultConditionConfig();
  assert.equal(conditionConfigSchema.safeParse(config).success, true);
  const parsed = conditionConfigSchema.safeParse(config);
  if (parsed.success) {
    assert.equal(parsed.data.branches[0]?.segments[0]?.field, "tags");
    assert.equal(parsed.data.noneBranch.condition, "When no condition is met");
  }
});
