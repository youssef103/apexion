/** Stable bounded idempotency key over a workflow event's data. */
function stableKey(value: Record<string, unknown>): string {
  return Object.keys(value)
    .sort()
    .map((key) => `${key}=${String(value[key]).slice(0, 80)}`)
    .join("&")
    .slice(0, 200);
}

export function workflowTriggerIdempotencyKey(input: {
  workflowId: string;
  triggerKind: string;
  contactKey: string;
  data: Record<string, unknown>;
}): string {
  const objectId =
    typeof input.data.objectId === "string" ? `${input.data.objectId}:` : "";
  return `${input.workflowId}:${input.triggerKind}:${input.contactKey}:${objectId}${stableKey(input.data)}`;
}
