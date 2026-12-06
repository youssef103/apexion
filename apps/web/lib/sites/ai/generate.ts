import "server-only";
import { AGENT_MODELS } from "@systemcraft/shared";
import { generateText, Output } from "ai";
import { languageModel, reasoningOptions } from "@/lib/agent/models";
import type { SiteAiGenerate } from "./run";

/** The production model call. Kept apart so the rest stays unit-testable. */
export const generateWithProvider: SiteAiGenerate = async (spec) => {
  const model = AGENT_MODELS.answer;
  const result = await generateText({
    model: languageModel(model),
    system: spec.system,
    prompt: spec.prompt,
    output: Output.object({ schema: spec.schema }),
    providerOptions: reasoningOptions(model),
    maxOutputTokens: spec.maxOutputTokens,
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(spec.timeoutMs),
  });
  return {
    output: result.output,
    usage: {
      inputTokens: result.usage?.inputTokens ?? 0,
      outputTokens: result.usage?.outputTokens ?? 0,
    },
  };
};
