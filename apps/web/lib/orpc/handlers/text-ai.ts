import "server-only";
import { ORPCError } from "@orpc/server";
import {
  AGENT_MODELS,
  TEXT_AI_FEATURE,
  TEXT_AI_RATE_LIMIT,
  cleanModelText,
  isLocationFeatureEnabled,
  missingMergeTokens,
  textAiSystemPrompt,
} from "@systemcraft/shared";
import { generateText } from "ai";
import { languageModel, reasoningOptions } from "@/lib/agent/models";
import { sanitizeRichHtml } from "@/lib/rich-text/rich-text";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";
import { ownerProcedure } from "../procedures";

export const improve = ownerProcedure.textAi.improve.handler(
  async ({ context, input }) => {
    if (
      !isLocationFeatureEnabled(
        context.workspaceFeatures,
        TEXT_AI_FEATURE[input.purpose],
      )
    ) {
      throw new ORPCError("FORBIDDEN", {
        message: "AI writing help is turned off for this part of your workspace.",
      });
    }
    const limit = await checkSharedLimit({
      key: `text-ai:${context.workspaceId}:${context.user.id}`,
      ...TEXT_AI_RATE_LIMIT,
    });
    if (!limit.allowed) {
      throw new ORPCError("TOO_MANY_REQUESTS", {
        message: `You've used a lot of AI help. Try again in ${Math.max(1, Math.ceil(limit.retryAfterMs / 60_000))} minutes.`,
      });
    }
    const spec = AGENT_MODELS.answer;
    let raw: string;
    try {
      const result = await generateText({
        model: languageModel(spec),
        system: textAiSystemPrompt(input),
        prompt: JSON.stringify({ text: input.text }),
        providerOptions: reasoningOptions(spec),
        maxOutputTokens: 2400,
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(25_000),
      });
      raw = result.text;
    } catch {
      throw new ORPCError("SERVICE_UNAVAILABLE", {
        message: "AI help isn't available right now. Try again in a moment.",
      });
    }
    let text = cleanModelText(raw);
    if (input.format === "html") text = sanitizeRichHtml(text);
    if (!text) {
      throw new ORPCError("UNPROCESSABLE_CONTENT", {
        message: "The AI didn't return any text. Try again.",
      });
    }
    // A merge field the model dropped or reworded would break the message.
    if (missingMergeTokens(input.text, text).length > 0) {
      throw new ORPCError("UNPROCESSABLE_CONTENT", {
        message:
          "The AI changed a merge field, so the result was discarded. Try again.",
      });
    }
    return { text };
  },
);
