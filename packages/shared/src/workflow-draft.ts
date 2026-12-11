import {
  configSchemaForKind,
  workflowFieldSpecsForKind,
} from "./workflow-fields.ts";
import {
  conditionConfigSchema,
  fieldByValue,
  operatorsForFieldKind,
} from "./workflow-conditions.ts";
import {
  emptyWorkflowDocument,
  WORKFLOW_ACTIONS_CATALOG,
  WORKFLOW_TRIGGERS,
  WORKFLOW_UNAVAILABLE_TRIGGER_KINDS,
  workflowPreflightIssues,
  type WorkflowDocument,
  type WorkflowEdge,
  type WorkflowNode,
} from "./schemas/workflows.ts";

/**
 * Pieces of the AI draft that need no model: which steps it may use, how a
 * step's loose settings become a valid config, and how steps become a graph.
 * Kept here so they can be tested without calling the gateway.
 */

/** Kinds a draft cannot fill in: the router needs named branches. */
const DRAFT_EXCLUDED_KINDS: readonly string[] = ["router"];

const DRAFT_FIELD_KINDS = new Set([
  "text",
  "textarea",
  "richtext",
  "number",
  "select",
  "toggle",
  "time",
  "date",
]);

export type WorkflowDraftField = {
  key: string;
  label: string;
  kind: string;
  options?: string[];
};

export type WorkflowDraftCatalogItem = {
  kind: string;
  type: "trigger" | "action";
  label: string;
  description: string;
  fields: WorkflowDraftField[];
};

/** Steps a draft may use: ones that run today, with the fields it may fill. */
export function workflowDraftCatalog(): WorkflowDraftCatalogItem[] {
  const unavailable = new Set<string>(WORKFLOW_UNAVAILABLE_TRIGGER_KINDS);
  const items: WorkflowDraftCatalogItem[] = [];
  const add = (
    source: readonly (typeof WORKFLOW_TRIGGERS)[number][],
    type: "trigger" | "action",
  ) => {
    for (const item of source) {
      if (!item.functional) continue;
      if (
        unavailable.has(item.kind) ||
        DRAFT_EXCLUDED_KINDS.includes(item.kind)
      )
        continue;
      items.push({
        kind: item.kind,
        type,
        label: item.label,
        description: item.description ?? "",
        fields: workflowFieldSpecsForKind(item.kind)
          .filter((spec) => DRAFT_FIELD_KINDS.has(spec.kind))
          .map((spec) => ({
            key: spec.key,
            label: spec.label,
            kind: spec.kind,
            ...(spec.options ? { options: spec.options } : {}),
          })),
      });
    }
  };
  add(WORKFLOW_TRIGGERS, "trigger");
  add(WORKFLOW_ACTIONS_CATALOG, "action");
  return items;
}

/** One line per step for the model; short, so the prompt stays cheap. */
export function workflowDraftPrompt(
  catalog: readonly WorkflowDraftCatalogItem[],
): string {
  const line = (item: WorkflowDraftCatalogItem) => {
    const fields = item.fields
      .map((field) =>
        field.options?.length
          ? `${field.key} (one of: ${field.options.join(" | ")})`
          : `${field.key} (${field.kind})`,
      )
      .join(", ");
    return `- ${item.kind}: ${item.label}${item.description ? `. ${item.description}` : ""}${fields ? ` Fields: ${fields}.` : ""}`;
  };
  return [
    "Triggers:",
    ...catalog.filter((item) => item.type === "trigger").map(line),
    "Actions:",
    ...catalog.filter((item) => item.type === "action").map(line),
  ].join("\n");
}

/**
 * Turns the model's loose settings into a config that passes the kind's own
 * schema. Unknown keys, wrong option values and unparseable numbers are
 * dropped, so a bad guess leaves the field empty for the person to fill in.
 */
export function sanitizeDraftConfig(
  kind: string,
  settings: readonly { key: string; value: string }[] | undefined,
): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  const specs = new Map(
    workflowFieldSpecsForKind(kind).map((spec) => [spec.key, spec] as const),
  );
  const shape = configSchemaForKind(kind).shape;
  for (const { key, value } of settings ?? []) {
    const spec = specs.get(key);
    if (!spec || !DRAFT_FIELD_KINDS.has(spec.kind)) continue;
    let parsed: unknown = value;
    if (spec.kind === "number") {
      const number = Number(value);
      if (value.trim() === "" || !Number.isFinite(number)) continue;
      parsed = number;
    } else if (spec.kind === "toggle") {
      if (!/^(true|false)$/i.test(value.trim())) continue;
      parsed = value.trim().toLowerCase() === "true";
    } else if (spec.kind === "select") {
      if (spec.options && !spec.options.includes(value)) continue;
    } else if (value.trim() === "") {
      continue;
    }
    const field = shape[key];
    const result = field?.safeParse(parsed);
    if (result?.success) config[key] = result.data;
  }
  return config;
}

export type WorkflowDraftCondition = {
  field: string;
  operator: string;
  value: string;
};

export type WorkflowDraftStep = {
  kind: string;
  name: string;
  /** Loose settings from the model; values arrive as strings. */
  settings?: { key: string; value: string }[];
  /** A label other steps can point to with `after`. */
  ref?: string;
  /**
   * The ref (or existing id) of the step this one follows. Empty means the
   * step listed just before it, so a plain chain needs no refs at all.
   */
  after?: string;
  /** For a step after an If/else: `branch` (condition met) or `none`. */
  path?: string;
  /** For an If/else: the one condition its branch tests. */
  condition?: WorkflowDraftCondition | null;
};

export type WorkflowEditStep = WorkflowDraftStep & {
  /** The id of an existing step this entry keeps; absent for a new step. */
  existingId?: string | null;
};

type EdgeHandle = WorkflowEdge["sourceHandle"];

/** Keeps a condition only when its field and operator exist in the catalog. */
function sanitizeCondition(
  condition: WorkflowDraftCondition | null | undefined,
): WorkflowDraftCondition | null {
  if (!condition || !condition.field.trim()) return null;
  const field = fieldByValue(condition.field.trim());
  if (!field) return null;
  const operator = operatorsForFieldKind(field.kind).find(
    (candidate) =>
      candidate.toLowerCase() === condition.operator.trim().toLowerCase(),
  );
  if (!operator) return null;
  return { field: field.value, operator, value: condition.value };
}

/** An If/else config with the draft's condition on its one branch. */
function conditionConfigFor(
  name: string,
  condition: WorkflowDraftCondition | null,
  newId: () => string,
): Record<string, unknown> {
  const field = condition ? fieldByValue(condition.field) : undefined;
  const value =
    field?.kind === "tags"
      ? condition!.value
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
      : (condition?.value ?? "");
  return conditionConfigSchema.parse({
    actionName: name,
    recipe: "Build your own",
    branches: [
      {
        id: newId(),
        name: "Branch",
        segments: condition
          ? [
              {
                field: condition.field,
                operator: condition.operator,
                value,
                join: "AND",
              },
            ]
          : [],
      },
    ],
  });
}

type Assembled = {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  kept: Set<string>;
};

/**
 * Builds the graph for a list of steps, each following the step before it
 * unless `after` says otherwise. A step after an If/else takes its `branch`
 * or `none` path. A step keeps an existing node's configuration, color and
 * position style when it names one; positions are laid out as a tree.
 */
function assemble(
  steps: readonly WorkflowEditStep[],
  existing: ReadonlyMap<string, WorkflowNode>,
  oldEdges: readonly WorkflowEdge[],
  baseY: number,
  newId: () => string,
): Assembled {
  const kept = new Set<string>();
  const nodes: WorkflowNode[] = steps.map((step, index) => {
    const type = index === 0 ? ("trigger" as const) : ("action" as const);
    const old =
      step.existingId && !kept.has(step.existingId)
        ? existing.get(step.existingId)
        : undefined;
    const condition = sanitizeCondition(step.condition);
    if (old) {
      kept.add(old.id);
      let config: Record<string, unknown> = {
        ...old.config,
        ...sanitizeDraftConfig(old.kind, step.settings),
      };
      if (old.kind === "ifElse" && condition) {
        const next = conditionConfigFor(step.name, condition, newId);
        const prior = conditionConfigSchema.safeParse(old.config);
        const branch = prior.success ? prior.data.branches[0] : undefined;
        const merged = next["branches"] as { id: string }[];
        if (branch && merged[0]) merged[0].id = branch.id;
        config = { ...old.config, branches: next["branches"] };
      }
      return { ...old, name: step.name, type, config };
    }
    const kind = step.kind as WorkflowNode["kind"];
    const config =
      step.kind === "ifElse"
        ? conditionConfigFor(step.name, condition, newId)
        : sanitizeDraftConfig(step.kind, step.settings);
    if (step.kind === "wait" && Object.keys(config).length === 0) {
      config["timePeriod"] = 1;
      config["unit"] = "days";
    }
    return {
      id: newId(),
      type,
      kind,
      name: step.name,
      position: { x: 0, y: 0 },
      config,
    };
  });

  const byRef = new Map<string, number>();
  steps.forEach((step, index) => {
    if (step.ref) byRef.set(step.ref, index);
    if (step.existingId) byRef.set(step.existingId, index);
  });
  const edgeKey = (source: string, target: string, handle: EdgeHandle) =>
    `${source}>${target}:${handle}`;
  const previous = new Map(
    oldEdges.map((edge) => [
      edgeKey(edge.source, edge.target, edge.sourceHandle),
      edge,
    ]),
  );
  const used = new Set<string>();
  const children = new Map<number, number[]>();
  const edges: WorkflowEdge[] = [];
  for (let index = 1; index < nodes.length; index += 1) {
    const named = steps[index]!.after
      ? byRef.get(steps[index]!.after!)
      : undefined;
    const parent = named !== undefined && named < index ? named : index - 1;
    const source = nodes[parent]!;
    let handle: EdgeHandle = "out";
    if (source.kind === "ifElse") {
      const wanted = steps[index]!.path === "none" ? "none" : "branch";
      const other = wanted === "branch" ? "none" : "branch";
      handle = !used.has(`${source.id}:${wanted}`)
        ? wanted
        : !steps[index]!.path && !used.has(`${source.id}:${other}`)
          ? other
          : "out";
      if (handle === "out") continue;
    } else if (used.has(`${source.id}:out`)) {
      continue;
    }
    used.add(`${source.id}:${handle}`);
    const target = nodes[index]!;
    edges.push(
      previous.get(edgeKey(source.id, target.id, handle)) ?? {
        id: newId(),
        source: source.id,
        target: target.id,
        sourceHandle: handle,
        label: "",
      },
    );
    children.set(parent, [...(children.get(parent) ?? []), index]);
  }

  // Tree layout: depth across, one row per leaf, parents beside their first child.
  const placed = new Set<number>();
  let row = 0;
  const place = (index: number, depth: number): number => {
    placed.add(index);
    const kids = children.get(index) ?? [];
    let firstRow: number | null = null;
    for (const kid of kids) {
      const kidRow = place(kid, depth + 1);
      firstRow ??= kidRow;
    }
    const ownRow = firstRow ?? row++;
    nodes[index]!.position = { x: 120 + depth * 240, y: baseY + ownRow * 140 };
    return ownRow;
  };
  if (nodes.length > 0) place(0, 0);
  for (let index = 1; index < nodes.length; index += 1) {
    if (!placed.has(index)) place(index, 0);
  }
  return { nodes, edges, kept };
}

const countErrors = (document: WorkflowDocument) =>
  workflowPreflightIssues(document).filter(
    (issue) => issue.severity === "error",
  ).length;

export type WorkflowDraftResult = {
  document: WorkflowDocument;
  /** Publish-blocking problems left in the draft, for the note. */
  errorCount: number;
};

/** A graph from the draft steps, first step a trigger, with optional branches. */
export function buildDraftDocument(
  steps: readonly WorkflowDraftStep[],
  newId: () => string,
): WorkflowDraftResult {
  const document = emptyWorkflowDocument();
  const { nodes, edges } = assemble(steps, new Map(), [], 220, newId);
  document.nodes = nodes;
  document.edges = edges;
  return { document, errorCount: countErrors(document) };
}

/**
 * True when every step has one parent at most and only plain, branch and none
 * paths are used: the shapes an AI edit can rebuild without losing anything.
 */
export function isTreeWorkflowDocument(document: WorkflowDocument): boolean {
  const incoming = new Map<string, number>();
  for (const edge of document.edges) {
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  }
  if ([...incoming.values()].some((count) => count > 1)) return false;
  const roots = document.nodes.filter((node) => !incoming.has(node.id));
  return roots.length === 1 && roots[0]!.type === "trigger"
    ? !document.nodes.some((node) => node.kind === "router")
    : false;
}

/** True when the steps form one chain. */
export function isLinearWorkflowDocument(document: WorkflowDocument): boolean {
  const outgoing = new Map<string, number>();
  const incoming = new Map<string, number>();
  for (const edge of document.edges) {
    if ((edge.sourceHandle ?? "out") !== "out") return false;
    outgoing.set(edge.source, (outgoing.get(edge.source) ?? 0) + 1);
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  }
  return (
    [...outgoing.values()].every((count) => count === 1) &&
    [...incoming.values()].every((count) => count === 1)
  );
}

export type WorkflowEditResult = {
  document: WorkflowDocument;
  added: string[];
  removed: string[];
  errorCount: number;
};

/**
 * Rebuilds a workflow tree from an edited list of steps. A step that names an
 * existing id keeps that step's configuration and color (new settings are
 * merged on top); anything else is new. Steps left out are removed.
 * Everything else in the document (groups, notes, settings) stays.
 */
export function applyDraftEdit(
  document: WorkflowDocument,
  steps: readonly WorkflowEditStep[],
  newId: () => string,
): WorkflowEditResult {
  const existing = new Map(document.nodes.map((node) => [node.id, node]));
  const baseY = document.nodes[0]?.position.y ?? 220;
  const { nodes, edges, kept } = assemble(
    steps,
    existing,
    document.edges,
    baseY,
    newId,
  );
  const next: WorkflowDocument = { ...document, nodes, edges };
  return {
    document: next,
    added: nodes.filter((node) => !existing.has(node.id)).map((n) => n.name),
    removed: document.nodes
      .filter((node) => !kept.has(node.id))
      .map((n) => n.name),
    errorCount: countErrors(next),
  };
}
