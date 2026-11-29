/**
 * Versioned prompts for workflow AI steps. Bump `version` whenever the wording
 * or the expected output changes, so a run's log shows which prompt produced
 * its result. Model output only ever lands in the run's values; branching is
 * done by deterministic steps (if/else, router) that read those values.
 */
export const AI_PROMPTS = {
  "intent.classify": {
    version: 1,
    system: (intents: readonly string[]): string =>
      intents.length > 0
        ? `Classify the message into one of: ${intents.join(", ")}. Use "other" if none fit.`
        : "Classify the message into a short intent label.",
  },
  translate: {
    version: 1,
    system: "Translate faithfully; return only the translation.",
  },
  "extract.fields": {
    version: 1,
    system:
      "Extract the requested fields. Use an empty string when a field is absent.",
  },
} as const;

export type AiPromptId = keyof typeof AI_PROMPTS;

export function promptRef(id: AiPromptId): string {
  return `${id}@v${AI_PROMPTS[id].version}`;
}
