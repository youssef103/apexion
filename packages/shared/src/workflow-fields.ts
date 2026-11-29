import * as z from "zod";
import {
  fieldSpecsForKind,
  type WorkflowFieldSpec,
} from "./workflow-fields.generated.ts";
import { CUSTOM_CODE_MAX_SOURCE } from "./custom-code.ts";

export type { WorkflowFieldSpec } from "./workflow-fields.generated.ts";
export {
  WORKFLOW_CONFIG_FIELDS,
  fieldSpecsForKind,
} from "./workflow-fields.generated.ts";

/** Builds a Zod field schema from a declarative field descriptor. */
function fieldSchema(spec: WorkflowFieldSpec): z.ZodTypeAny {
  switch (spec.kind) {
    case "number":
      return z.coerce
        .number()
        .finite()
        .min(spec.min ?? 0)
        .max(spec.max ?? 1_000_000)
        .optional();
    case "toggle":
      return z.boolean().optional();
    case "multiselect":
      return z.array(z.string().max(200)).max(200).optional();
    case "keyvalue":
      return z
        .array(
          z.object({ key: z.string().max(80), value: z.string().max(500) }),
        )
        .optional();
    case "notice":
      return z.unknown().optional();
    case "select":
      return z.string().max(200).optional();
    case "textarea":
    case "richtext":
      return z.string().max(20_000).optional();
    case "time":
    case "date":
      return z.string().max(40).optional();
    default:
      return z.string().max(2_000).optional();
  }
}

type ConfigShape = Record<string, z.ZodTypeAny>;
const schemaCache = new Map<string, z.ZodObject<ConfigShape>>();

/**
 * The per-kind config schema. Every field is optional so configs saved before
 * a type was expanded still validate (backward compatibility).
 */
export function configSchemaForKind(kind: string): z.ZodObject<ConfigShape> {
  const cached = schemaCache.get(kind);
  if (cached) return cached;
  const shape: ConfigShape = {};
  for (const spec of fieldSpecsForKind(kind)) {
    shape[spec.key] = fieldSchema(spec);
  }
  // The custom code evaluator's source limit applies in the editor too.
  if (kind === "customCode") {
    shape["code"] = z.string().max(CUSTOM_CODE_MAX_SOURCE).optional();
  }
  const schema = z.object(shape).passthrough();
  schemaCache.set(kind, schema);
  return schema;
}

/** Sensible starting values for a newly added node of this type. */
export function defaultConfigForKind(kind: string): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  for (const spec of fieldSpecsForKind(kind)) {
    if (spec.kind === "toggle") config[spec.key] = false;
    else if (spec.kind === "multiselect" || spec.kind === "keyvalue")
      config[spec.key] = [];
    else if (spec.kind === "number") config[spec.key] = spec.min ?? 1;
    else if (spec.kind === "select" && spec.options?.length)
      config[spec.key] = spec.options[0];
    else config[spec.key] = "";
  }
  return config;
}
