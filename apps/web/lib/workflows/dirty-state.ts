import {
  defaultConfigForKind,
  WORKFLOW_STEP_TIMEOUT,
  type WorkflowDocument,
  type WorkflowEdge,
  type WorkflowNode,
} from "@systemcraft/shared";

/**
 * A saved-workflow baseline: the document exactly as the server returned it,
 * plus its canonical form so the comparison is computed once per save.
 */
export type WorkflowBaseline = {
  document: WorkflowDocument;
  name: string;
  canonical: string;
};

export function createWorkflowBaseline(
  document: WorkflowDocument,
  name: string,
): WorkflowBaseline {
  return { document, name, canonical: canonicalWorkflowDocument(document) };
}

/**
 * True when the builder document or name differs from the saved baseline.
 * Defaults, optional fields and collection order are ignored, so a hydrated
 * workflow is clean until the user actually changes something.
 */
export function isWorkflowDirty(
  baseline: WorkflowBaseline,
  document: WorkflowDocument,
  name: string,
): boolean {
  return (
    name !== baseline.name ||
    canonicalWorkflowDocument(document) !== baseline.canonical
  );
}

/** Deterministic JSON for a document: sorted keys, order-free collections. */
export function canonicalWorkflowDocument(document: WorkflowDocument): string {
  return JSON.stringify(
    canonical({
      kind: document.kind,
      version: document.version,
      settings: document.settings,
      notes: document.notes,
      arrowStyle: document.arrowStyle,
      nodes: [...document.nodes].sort(byId).map(canonicalNode),
      edges: [...document.edges].sort(byId).map(canonicalEdge),
      stickyNotes: [...(document.stickyNotes ?? [])].sort(byId).map(canonical),
      groups: [...(document.groups ?? [])].sort(byId).map(canonical),
    }),
  );
}

function canonicalNode(node: WorkflowNode): unknown {
  const shape = node.shape && node.shape !== "rounded" ? node.shape : undefined;
  const timeoutMs =
    node.timeoutMs !== undefined &&
    node.timeoutMs !== WORKFLOW_STEP_TIMEOUT.defaultMs
      ? node.timeoutMs
      : undefined;
  return canonical({
    id: node.id,
    type: node.type,
    kind: node.kind,
    name: node.name,
    position:
      (node.position?.x ?? 0) !== 0 || (node.position?.y ?? 0) !== 0
        ? node.position
        : undefined,
    config: { ...defaultConfigForKind(node.kind), ...node.config },
    shape,
    timeoutMs,
    color: node.color || undefined,
  });
}

function canonicalEdge(edge: WorkflowEdge): unknown {
  return canonical({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle === "out" ? undefined : edge.sourceHandle,
    label: edge.label || undefined,
  });
}

function byId(a: { id: string }, b: { id: string }): number {
  return a.id.localeCompare(b.id);
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const next = record[key];
      if (next === undefined) continue;
      result[key] = canonical(next);
    }
    return result;
  }
  return value;
}
