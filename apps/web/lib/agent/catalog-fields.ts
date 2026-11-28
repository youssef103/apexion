import "server-only";

/**
 * Shared field parsers for raw model-catalog entries from OpenAI-compatible
 * endpoints and OpenRouter.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function costString(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value);
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? text : null;
}

export function catalogReasoningEfforts(
  value: Record<string, unknown>,
): string[] {
  const reasoning = isRecord(value.reasoning) ? value.reasoning : null;
  const reasoningOptions = Array.isArray(value.reasoning_options)
    ? value.reasoning_options.filter(isRecord)
    : [];
  return [
    ...stringArray(reasoning?.supported_efforts),
    ...reasoningOptions
      .filter((option) => option.type === "effort")
      .flatMap((option) => stringArray(option.values)),
  ].filter((effort, index, all) => all.indexOf(effort) === index);
}
