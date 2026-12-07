import type { Capability } from "@systemcraft/shared";
import { requireCapability } from "./procedures";
import { isMutatingProcedure } from "@/platform/mcp/write-classifier";

export { isMutatingProcedure } from "@/platform/mcp/write-classifier";

type ProcedureLike = Parameters<typeof requireCapability>[0];

/**
 * Gates every mutating procedure in a domain with one capability. Reads stay
 * as they are. Applied at router registration so handlers keep one source of
 * truth for authorization and MCP tools inherit exactly the same gate.
 */
export function gateWrites<T extends Record<string, ProcedureLike>>(
  domain: T,
  capability: Capability,
  exempt: readonly string[] = [],
): T {
  return Object.fromEntries(
    Object.entries(domain).map(([name, procedure]) => [
      name,
      isMutatingProcedure(name) && !exempt.includes(name)
        ? requireCapability(procedure, capability)
        : procedure,
    ]),
  ) as T;
}

/** Nested domains (marketing tabs, for example) need the same gate at every leaf. */
export function gateWritesDeep<T extends Record<string, unknown>>(
  domain: T,
  capability: Capability,
  exempt: readonly string[] = [],
): T {
  return Object.fromEntries(
    Object.entries(domain).map(([name, value]) => {
      if (value && typeof value === "object" && "use" in value) {
        return [
          name,
          isMutatingProcedure(name) && !exempt.includes(name)
            ? requireCapability(value as ProcedureLike, capability)
            : value,
        ];
      }
      if (value && typeof value === "object") {
        return [
          name,
          gateWritesDeep(value as Record<string, unknown>, capability, exempt),
        ];
      }
      return [name, value];
    }),
  ) as T;
}
