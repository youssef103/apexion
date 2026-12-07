import assert from "node:assert/strict";
import test from "node:test";

test("only member-created workflows need review; only owner/admin can approve", async () => {
  const policy = await import("./review-policy.ts").catch(() => null);
  assert.ok(policy, "workflow review policy is implemented");

  assert.deepEqual(policy.workflowReviewPolicy("member"), {
    needsReview: true,
    canApprove: false,
  });
  assert.deepEqual(policy.workflowReviewPolicy("owner"), {
    needsReview: false,
    canApprove: true,
  });
  assert.deepEqual(policy.workflowReviewPolicy("admin"), {
    needsReview: false,
    canApprove: true,
  });
  const canPublishWorkflow = Reflect.get(policy, "canPublishWorkflow");
  assert.equal(typeof canPublishWorkflow, "function");
  assert.equal(canPublishWorkflow(true), false);
  assert.equal(canPublishWorkflow(false), true);
  const canManageWorkflow = Reflect.get(policy, "canManageWorkflow");
  assert.equal(typeof canManageWorkflow, "function");
  assert.equal(
    canManageWorkflow("member", "member-user-7", {
      needsReview: true,
      createdByUserId: "member-user-7",
    }),
    true,
  );
  assert.equal(
    canManageWorkflow("member", "other-user", {
      needsReview: true,
      createdByUserId: "member-user-7",
    }),
    false,
  );
  assert.equal(
    canManageWorkflow("member", "member-user-7", {
      needsReview: false,
      createdByUserId: "member-user-7",
    }),
    false,
  );
  assert.equal(
    canManageWorkflow("admin", "other-user", {
      needsReview: true,
      createdByUserId: "member-user-7",
    }),
    true,
  );
  assert.equal(
    canManageWorkflow("owner", "other-user", {
      needsReview: false,
      createdByUserId: null,
    }),
    true,
  );
});
