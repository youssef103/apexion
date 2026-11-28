import "server-only";

import { generateText } from "ai";
import { enqueueWorkflowJob, getPublishedWorkflow } from "@systemcraft/db";
import type { VoiceAiConfig } from "@systemcraft/shared";
import { languageModel } from "@/lib/agent/models";

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Generates the post-call summary and translation using the same gateway as
 * the agent. A failure never fails the call that produced the transcript.
 */
export async function buildPostCallFields({
  config,
  transcript,
  previousTranslated,
}: {
  config: VoiceAiConfig;
  transcript: readonly string[];
  previousTranslated: readonly string[];
}): Promise<{ summary?: string; translatedTranscript?: string[] }> {
  const reporting = record(config.reporting);
  if (!reporting["enabled"] || transcript.length === 0) return {};

  const model = languageModel({ id: "gpt-5-4-nano", reasoningEffort: "none" });
  const result: { summary?: string; translatedTranscript?: string[] } = {};
  try {
    const summary = await generateText({
      model,
      system:
        "Summarize this phone call in two short sentences. Use only the transcript. Do not invent facts.",
      prompt: transcript.join("\n"),
      maxOutputTokens: 120,
      maxRetries: 1,
    });
    if (summary.text.trim()) result.summary = summary.text.trim();
  } catch {
    // Reporting is best-effort and never fails a call.
  }

  const target = text(reporting["target"]);
  const primary = config.languages[0] ?? "English";
  if (target && target !== primary) {
    try {
      const translated = await generateText({
        model,
        system: `Translate these call lines into ${target}. Keep each line separate and preserve meaning exactly.`,
        prompt: transcript.slice(-2).join("\n"),
        maxOutputTokens: 300,
        maxRetries: 1,
      });
      if (translated.text.trim()) {
        result.translatedTranscript = [
          ...previousTranslated,
          translated.text.trim(),
        ];
      }
    } catch {
      // Translation is best-effort.
    }
  }
  return result;
}

/** Enqueues the owner-selected published workflow once per completed call. */
export async function dispatchPostCallWorkflow({
  workspaceId,
  config,
  callId,
  summary,
}: {
  workspaceId: string;
  config: VoiceAiConfig;
  callId: string;
  summary?: string;
}): Promise<void> {
  const postCall = record(config.postCall);
  const workflowId = text(postCall["workflowId"]);
  if (!workflowId) return;
  const published = await getPublishedWorkflow(workspaceId, workflowId);
  if (!published) return;
  await enqueueWorkflowJob({
    workspaceId,
    workflowId,
    enrollmentId: null,
    runId: null,
    kind: "enroll",
    payload: {
      workflowId,
      publishedVersion: published.publishedVersion,
      triggerKind: "voiceCallEnded",
      contactKey: callId,
      contact: {},
      data: { callId, summary: summary ?? "" },
    },
    idempotencyKey: `${workflowId}:voiceCallEnded:${callId}`,
  });
}
