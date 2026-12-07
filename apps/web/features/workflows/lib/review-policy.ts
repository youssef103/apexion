export function workflowReviewPolicy(role: "owner" | "admin" | "member") {
  return {
    needsReview: role === "member",
    canApprove: role === "owner" || role === "admin",
  };
}

export function canPublishWorkflow(needsReview: boolean): boolean {
  return !needsReview;
}

export function canManageWorkflow(
  role: "owner" | "admin" | "member",
  userId: string,
  workflow: { needsReview: boolean; createdByUserId: string | null },
): boolean {
  return (
    role !== "member" ||
    (workflow.needsReview && workflow.createdByUserId === userId)
  );
}
