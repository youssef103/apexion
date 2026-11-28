import {
  nextNodeId,
  type WorkflowDocument,
  type WorkflowEdgeHandle,
  type WorkflowNode,
  type WorkflowNodeKind,
} from "./schemas/workflows.ts";

// ---------------------------------------------------------------------------
// Execution context. Values are untrusted data: never interpreted as code.

export type WorkflowContact = {
  email?: string;
  firstName?: string;
  lastName?: string;
  tags?: string[];
  [key: string]: unknown;
};

/** Safety bound for a backward jump visiting the same node in one run. */
export const WORKFLOW_MAX_LOOP_VISITS = 50;

export type WorkflowExecutionContext = {
  contact: WorkflowContact;
  trigger: { kind: string; data: Record<string, unknown> };
  values: Record<string, unknown>;
  /** How many times each node has been entered in this run. */
  visits: Record<string, number>;
};

export function initialContext(
  triggerKind: string,
  contact: WorkflowContact,
  data: Record<string, unknown> = {},
): WorkflowExecutionContext {
  return {
    contact,
    trigger: { kind: triggerKind, data },
    values: {},
    visits: {},
  };
}

/** How many times a node has been entered in this run (zero for a first visit). */
export function visitCount(
  context: WorkflowExecutionContext,
  nodeId: string,
): number {
  const value = context.visits?.[nodeId];
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

// ---------------------------------------------------------------------------
// Branch evaluation for If/else. A branch is a list of segments, each with
// { field, operator, value }; segments combine with AND/OR.

import {
  fieldByValue,
  type ConditionFieldKind,
} from "./workflow-conditions.ts";

export type WorkflowSegment = {
  field?: string;
  operator?: string;
  value?: string | string[];
  join?: "AND" | "OR";
};

export type WorkflowBranch = { segments?: WorkflowSegment[] };

export type ConditionEvaluation = {
  matched: boolean;
  /** Fields we cannot resolve from real data; the caller logs these. */
  unresolved: string[];
};

const FIELD_ALIASES: Record<string, keyof WorkflowContact> = {
  fullName: "fullName",
  firstName: "firstName",
  lastName: "lastName",
  email: "email",
  phone: "phone",
  address1: "address1",
  city: "city",
  state: "state",
  postalCode: "postalCode",
  country: "country",
  fullAddress: "fullAddress",
  companyName: "companyName",
  contactType: "contactType",
  dateOfBirth: "dateOfBirth",
  timeZone: "timeZone",
  assignedUser: "assignedUser",
  source: "source",
  tags: "tags",
  dndChannels: "dndChannels",
  website: "website",
  validEmail: "validEmail",
  validWhatsapp: "validWhatsapp",
  lastAppointmentAt: "lastAppointmentAt",
};

/** Resolves one GHL condition field from the enrollment context. */
function resolveField(
  context: WorkflowExecutionContext,
  field: string,
): { value: unknown; resolved: boolean; kind: ConditionFieldKind } {
  const spec = fieldByValue(field);
  const kind = spec?.kind ?? "text";
  const alias = FIELD_ALIASES[field];
  const contact = context.contact;
  let value: unknown = undefined;
  if (alias === "fullName" && !("fullName" in contact)) {
    value = [contact.firstName, contact.lastName].filter(Boolean).join(" ");
  } else if (alias && alias in contact) {
    value = contact[alias];
  } else if (field in context.values) {
    value = context.values[field];
  } else if (alias) {
    value = undefined;
  }
  return { value, resolved: value !== undefined && value !== null, kind };
}

function normalizeOperator(operator: string): string {
  const map: Record<string, string> = {
    includes: "Includes",
    not_includes: "Does not include",
    "does not include": "Does not include",
    equals: "Is",
    is: "Is",
    not_equals: "Is not",
    "is not": "Is not",
    contains: "Contains",
    "does not contain": "Does not contain",
    not_contains: "Does not contain",
    "is empty": "Is empty",
    "is not empty": "Is not empty",
    exists: "Is not empty",
    not_exists: "Is empty",
    "is before": "Is before",
    "is after": "Is after",
    "greater than": "Greater than",
    "less than": "Less than",
    "not equals": "Not equals",
  };
  return map[operator.toLowerCase()] ?? operator;
}

/** Checks one segment. Unresolvable fields evaluate false; never guessed. */
export function matchesSegment(
  context: WorkflowExecutionContext,
  segment: WorkflowSegment,
  diagnostics?: string[],
): boolean {
  const resolved = resolveField(context, segment.field ?? "");
  const operator = normalizeOperator(segment.operator ?? "Is");
  const expectedList = Array.isArray(segment.value)
    ? segment.value
    : String(segment.value ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
  const expected = expectedList[0] ?? "";

  if (operator === "Is empty") {
    if (!resolved.resolved)
      diagnostics?.push(`Unresolved field ${segment.field}`);
    return resolved.resolved && String(resolved.value ?? "").length === 0;
  }
  if (operator === "Is not empty") {
    if (!resolved.resolved)
      diagnostics?.push(`Unresolved field ${segment.field}`);
    return resolved.resolved && String(resolved.value ?? "").length > 0;
  }
  if (!resolved.resolved) {
    diagnostics?.push(
      `Unresolved field ${segment.field} — condition evaluated false`,
    );
    return false;
  }

  const raw = resolved.value;
  const actualList = Array.isArray(raw) ? raw.map(String) : [String(raw)];
  const actual = actualList[0] ?? "";
  switch (operator) {
    case "Includes":
      return (
        expectedList.length > 0 &&
        expectedList.every((value) => actualList.includes(value))
      );
    case "Does not include":
      return expectedList.every((value) => !actualList.includes(value));
    case "Is":
    case "Equals":
      return actual === expected;
    case "Is not":
    case "Not equals":
      return actual !== expected;
    case "Contains":
      return actual.toLowerCase().includes(expected.toLowerCase());
    case "Does not contain":
      return !actual.toLowerCase().includes(expected.toLowerCase());
    case "Is before":
      return Boolean(expected) && actual < expected;
    case "Is after":
      return Boolean(expected) && actual > expected;
    case "Greater than":
      return Number(actual) > Number(expected);
    case "Less than":
      return Number(actual) < Number(expected);
    default:
      diagnostics?.push(`Unknown operator ${segment.operator}`);
      return false;
  }
}

/** AND within a branch by default; a segment's `join: "OR"` switches the fold. */
export function matchesBranch(
  context: WorkflowExecutionContext,
  branch: WorkflowBranch,
  diagnostics?: string[],
): boolean {
  const segments = branch.segments ?? [];
  if (segments.length === 0) return false;
  let result = matchesSegment(context, segments[0]!, diagnostics);
  for (const segment of segments.slice(1)) {
    const matched = matchesSegment(context, segment, diagnostics);
    result = segment.join === "OR" ? result || matched : result && matched;
  }
  return result;
}

/** Evaluates all branches, returning the first match (or the None branch). */
export function evaluateBranches(
  context: WorkflowExecutionContext,
  branches: WorkflowBranch[],
): ConditionEvaluation {
  const unresolved: string[] = [];
  return {
    matched: branches.some((branch) =>
      matchesBranch(context, branch, unresolved),
    ),
    unresolved,
  };
}

// ---------------------------------------------------------------------------
// Step advancement. Deterministic and side-effect free.

export type Advancement = {
  node: WorkflowNode | null;
  handle: WorkflowEdgeHandle;
  /** The context to persist for the next step, including any loop visit. */
  context: WorkflowExecutionContext;
  /** Set when a backward jump would exceed the loop safety bound. */
  error?: string;
};

/**
 * Chooses the next node. `ifElse` emits a Branch or None edge based on the
 * configured branches; everything else follows the default `out` edge. Every
 * entry to a node counts as a new visit, so a backward `goTo` re-executes all
 * nodes in the cycle with fresh idempotency keys, bounded by the loop cap.
 */
export function advance(
  document: WorkflowDocument,
  current: WorkflowNode,
  context: WorkflowExecutionContext,
): Advancement {
  let node: WorkflowNode | null = null;
  let handle: WorkflowEdgeHandle = "out";

  if (current.kind === "ifElse") {
    const branches =
      (current.config["branches"] as WorkflowBranch[] | undefined) ?? [];
    const matched = branches.some((branch) => matchesBranch(context, branch));
    handle = matched ? "branch" : "none";
    node = findNode(document, nextNodeId(document, current.id, handle));
  } else if (current.kind === "router") {
    const choice = String(
      current.config["branch"] ?? "out",
    ) as WorkflowEdgeHandle;
    handle = choice === "branch" || choice === "none" ? choice : "out";
    node = findNode(document, nextNodeId(document, current.id, handle));
  } else if (current.kind === "goTo") {
    const target = String(current.config["target"] ?? "")
      .trim()
      .toLowerCase();
    node =
      document.nodes.find(
        (candidate) => candidate.id.toLowerCase() === target,
      ) ??
      document.nodes.find(
        (candidate) => candidate.name.toLowerCase() === target,
      ) ??
      findNode(document, nextNodeId(document, current.id, "out"));
  } else {
    node = findNode(document, nextNodeId(document, current.id, "out"));
  }

  if (!node) return { node: null, handle, context };
  const visit = visitCount(context, node.id) + 1;
  if (visit > WORKFLOW_MAX_LOOP_VISITS) {
    return {
      node: null,
      handle,
      context,
      error: `Loop limit reached: ${node.name} would be entered for the ${visit}th time (maximum ${WORKFLOW_MAX_LOOP_VISITS}).`,
    };
  }
  return {
    node,
    handle,
    context: {
      ...context,
      visits: { ...context.visits, [node.id]: visit },
    },
  };
}

export function findNode(
  document: WorkflowDocument,
  id: string | null,
): WorkflowNode | null {
  if (!id) return null;
  return document.nodes.find((node) => node.id === id) ?? null;
}

export function triggerNodeFor(
  document: WorkflowDocument,
  kind: string,
): WorkflowNode | null {
  return (
    document.nodes.find(
      (node) => node.type === "trigger" && node.kind === kind,
    ) ?? null
  );
}

/** Wait duration in milliseconds from a node's config; defaults to zero. */
export function waitDurationMs(config: Record<string, unknown>): number {
  const amount = Number(config["timePeriod"] ?? config["amount"] ?? 0);
  const unit = String(config["unit"] ?? "days");
  const factors: Record<string, number> = {
    seconds: 1_000,
    minutes: 60_000,
    hours: 3_600_000,
    days: 86_400_000,
  };
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
  return safeAmount * (factors[unit] ?? 0);
}

// ---------------------------------------------------------------------------
// Simulation used by Test workflow. It never writes to the database.

export type SimulationStep = {
  nodeId: string;
  kind: WorkflowNodeKind;
  name: string;
  status: "ran" | "skipped" | "failed";
  detail: string;
};

/** Walks up to 100 steps, applying branch decisions on the fake contact. */
export function simulate(
  document: WorkflowDocument,
  triggerKind: string,
  contact: WorkflowContact,
  now = new Date(),
): SimulationStep[] {
  const steps: SimulationStep[] = [];
  let context = initialContext(triggerKind, contact);
  const start =
    triggerNodeFor(document, triggerKind) ??
    document.nodes.find((n) => n.type === "trigger");
  if (!start) return steps;
  let current: WorkflowNode | null = start;
  // Enough room for the loop bound plus the goTo steps between visits.
  const guard = WORKFLOW_MAX_LOOP_VISITS * 2 + 10;
  while (current && steps.length < guard) {
    const wait = waitDurationMs(current.config);
    const detail =
      current.kind === "ifElse"
        ? "Condition evaluated"
        : wait > 0
          ? `Wait ${current.config["timePeriod"]} ${current.config["unit"]} (simulated instantly)`
          : "Step applied to the test contact";
    steps.push({
      nodeId: current.id,
      kind: current.kind,
      name: current.name,
      status: "ran",
      detail,
    });
    const next = advance(document, current, context);
    context = next.context;
    if (next.error) {
      steps.push({
        nodeId: current.id,
        kind: current.kind,
        name: current.name,
        status: "failed",
        detail: next.error,
      });
      break;
    }
    current = next.node;
  }
  void now;
  return steps;
}
