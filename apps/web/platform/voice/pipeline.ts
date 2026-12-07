import "server-only";

import { listSourceIdsForBase } from "@systemcraft/db";
import { generateText, tool } from "ai";
import { z } from "zod";
import { CANNOT_ANSWER_DESCRIPTION } from "@/lib/agent/prompts";
import { classifyMessage } from "@/lib/agent/classify";
import {
  languageModel,
  reasoningOptions,
  resolveAnswerSpec,
} from "@/lib/agent/models";
import {
  answerPrompt,
  answerSystem,
  shortReplyPrompt,
  smallTalkSystem,
} from "@/lib/agent/prompts";
import { retrieveKnowledge } from "@/lib/agent/retrieve";
import type { VoiceAiConfig } from "@systemcraft/shared";

export type VoiceTurnResult = {
  text: string;
  outcome: "answered" | "small_talk" | "declined" | "handoff";
};

function handoffText(language: string): string {
  return language.toLowerCase().startsWith("es")
    ? "No encuentro esa respuesta en la base de conocimientos. Voy a pedir a una persona que le ayude."
    : "I couldn't find that answer in the knowledge base. I'm bringing in a person to help.";
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Owner-authored settings that shape the agent's behavior in a call. */
function behaviorSystem(config: VoiceAiConfig): string {
  const advanced = asRecord(config.advanced);
  const lines: string[] = [];
  if (config.timezone) {
    lines.push(`The workspace timezone is ${config.timezone}.`);
  }
  const speed = advanced["responseSpeed"];
  if (typeof speed === "number") {
    if (speed < 0.4) lines.push("Reply very concisely and stop quickly.");
    else if (speed > 0.7) lines.push("Give a slightly fuller answer.");
  }
  if (advanced["backchanneling"] === true) {
    lines.push(
      "Use brief affirmations like 'yeah' or 'uh-huh' while listening.",
    );
  }
  if (advanced["silentOnHold"] === true) {
    lines.push(
      "If the caller says they are on hold, stay silent until they continue.",
    );
  }
  const prompts = advanced["systemPrompts"];
  if (Array.isArray(prompts)) {
    for (const prompt of prompts) {
      const body = asRecord(prompt)["body"];
      if (typeof body === "string" && body.trim()) lines.push(body.trim());
    }
  }
  const actions = asRecord(config.actions)["items"];
  if (Array.isArray(actions)) {
    const available = actions
      .map((action) => asRecord(action))
      .filter((action) => action["enabled"] === true)
      .map(
        (action) =>
          `${String(action["name"] ?? "")} (${String(action["trigger"] ?? "")})`,
      )
      .filter((label) => label.trim() !== "()");
    if (available.length > 0) {
      lines.push(
        `Actions you may run when a caller matches the trigger: ${available.join(", ")}.`,
      );
    }
  }
  return lines.join("\n");
}

function declineText(language: string): string {
  return language.toLowerCase().startsWith("es")
    ? "Estoy aquí para ayudar con preguntas sobre el negocio. ¿En qué puedo ayudarle?"
    : "I'm here to help with questions about the business. What can I help you with?";
}

/**
 * A voice turn uses the same discipline as chat: classify first, retrieve from
 * the workspace knowledge base, and hand off instead of guessing. Audio is
 * converted to text by a speech adapter before this runs and back to audio
 * afterwards.
 */
export async function runVoiceTurn({
  workspaceId,
  config,
  text,
  previousQuestion = null,
}: {
  workspaceId: string;
  config: VoiceAiConfig;
  text: string;
  previousQuestion?: string | null;
}): Promise<VoiceTurnResult> {
  const language = config.languages[0] ?? "English";
  const classification = await classifyMessage([], text);
  const persona = {
    agentName: config.agentName,
    workspaceName: config.agentName,
  };
  const behavior = behaviorSystem(config);
  const advanced = asRecord(config.advanced);
  const temperature = advanced["temperature"];

  if (classification.label === "human_request") {
    return { text: handoffText(language), outcome: "handoff" };
  }

  if (classification.label === "off_topic") {
    // A fixed refusal: off-topic text never reaches a model in a voice call.
    return { text: declineText(language), outcome: "declined" };
  }

  if (classification.label === "small_talk") {
    const result = await generateText({
      model: languageModel({ id: "gpt-5-4-nano", reasoningEffort: "none" }),
      system: `${smallTalkSystem(persona)}\n${behavior}`,
      prompt: shortReplyPrompt([], text),
      maxOutputTokens: 120,
      maxRetries: 1,
    });
    return {
      text: result.text.trim() || declineText(language),
      outcome: "small_talk",
    };
  }

  const sourceIds = config.knowledgeBaseId
    ? await listSourceIdsForBase(workspaceId, config.knowledgeBaseId)
    : [];
  // An explicitly selected but empty knowledge base must never fall back to
  // every source in the workspace: that would leak other bases to callers.
  if (config.knowledgeBaseId && sourceIds.length === 0) {
    return { text: handoffText(language), outcome: "handoff" };
  }
  const retrieval = await retrieveKnowledge(
    workspaceId,
    text,
    previousQuestion,
    sourceIds,
  );
  if (retrieval.relevant.length === 0) {
    return { text: handoffText(language), outcome: "handoff" };
  }

  const baseSpec = await resolveAnswerSpec(workspaceId);
  const selectedId = config.model.trim();
  const spec =
    selectedId &&
    /^(gpt|claude|gemini)-/.test(selectedId) &&
    !/live|realtime/.test(selectedId)
      ? { ...baseSpec, id: selectedId }
      : baseSpec;

  try {
    const result = await generateText({
      model: languageModel(spec),
      system: `${answerSystem(persona)}\n${behavior}`,
      prompt: answerPrompt([], retrieval.relevant, text),
      ...(typeof temperature === "number" && Number.isFinite(temperature)
        ? { temperature }
        : {}),
      tools: {
        cannot_answer: tool({
          description: CANNOT_ANSWER_DESCRIPTION,
          inputSchema: z.object({ reason: z.string() }),
        }),
      },
      providerOptions: reasoningOptions(spec),
      maxOutputTokens: 500,
      maxRetries: 1,
    });
    if (result.toolCalls.some((call) => call.toolName === "cannot_answer")) {
      return { text: handoffText(language), outcome: "handoff" };
    }
    const reply = result.text.trim();
    if (!reply) return { text: handoffText(language), outcome: "handoff" };
    return { text: reply, outcome: "answered" };
  } catch {
    return { text: handoffText(language), outcome: "handoff" };
  }
}
