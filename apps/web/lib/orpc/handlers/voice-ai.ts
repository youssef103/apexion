import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ORPCError } from "@orpc/server";
import {
  buyLocalNumber,
  placeOutboundCall,
} from "@/platform/voice/twilio-adapter";
import { Temporal } from "temporal-polyfill";
import type { WorkspaceFeaturesRecord } from "@systemcraft/db";
import { voiceProviderFeatures } from "@systemcraft/shared";
import {
  getAgentConfig,
  getVoiceAiConfig,
  getVoiceCall,
  getVoicePhoneNumberByNumber,
  hasKnowledge,
  listVoiceCalls,
  listVoicePhoneNumbers,
  saveVoiceCall,
  saveVoicePhoneNumber,
  completeVoiceCall,
  deleteVoicePhoneNumberClaim,
  settleVoicePhoneNumber,
  upsertVoiceAiConfig,
  type VoiceAiConfigRecord,
  type VoiceCallRecord,
  type VoicePhoneNumberRecord,
} from "@systemcraft/db";
import {
  LANGUAGES,
  VOICES,
  VOICE_MODELS,
  CHAT_MODELS,
  SOLO_LANGUAGES,
} from "@/platform/voice/catalog";
import {
  speechAdapterFor,
  transcriptionAdapterFor,
  VoiceProviderUnavailableError,
} from "@/platform/voice/adapters";
import { runVoiceTurn } from "@/platform/voice/pipeline";
import {
  buildPostCallFields,
  dispatchPostCallWorkflow,
} from "@/platform/voice/post-call";
import { decryptSecret } from "@/lib/crypto/secrets";
import { assertFeature, assertLocationFeature } from "../feature-guard";
import { ownerProcedure } from "../procedures";
import { env } from "@/platform/config/env";

function unconfigured(
  detail: string,
): ORPCError<"PRECONDITION_FAILED", undefined> {
  return new ORPCError<"PRECONDITION_FAILED", undefined>(
    "PRECONDITION_FAILED",
    {
      message: detail,
    },
  );
}

function requireConfig(context: {
  workspaceId: string;
  workspaceFeatures: WorkspaceFeaturesRecord;
}): void {
  assertFeature(context.workspaceFeatures, "agent");
  assertLocationFeature(context.workspaceFeatures, "voiceAi");
}

/** Refuses a voice provider that is switched off in Features. */
function assertVoiceProvider(
  features: WorkspaceFeaturesRecord,
  provider: string,
): void {
  if (provider === "elevenlabs" || provider === "chatterbox") {
    assertLocationFeature(features, voiceProviderFeatures[provider]);
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function assertAudioProvider(creds: { provider?: string }): void {
  if (creds.provider === "gemini") {
    throw unconfigured(
      "The Gemini text endpoint doesn't provide speech in this build. Use an OpenAI-compatible speech endpoint instead.",
    );
  }
}

/** AI Gateway answers audio calls with a billing error on creditless accounts. */
function voiceFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (/credit card|credits|billing|payment method/i.test(message)) {
    return "Speech is off for this AI Gateway account: add a payment method in Vercel to turn on audio, then start the call again.";
  }
  return "The voice provider couldn't complete this turn. Check the speech settings and try again.";
}

type ConfigInput = Parameters<typeof upsertVoiceAiConfig>[1];
function asJson(value: Record<string, unknown>): ConfigInput["actions"] {
  return value as unknown as ConfigInput["actions"];
}

async function credentials(workspaceId: string): Promise<{
  apiKey?: string;
  baseUrl?: string;
  provider?: string;
}> {
  const config = await getAgentConfig(workspaceId);
  if (!config?.encryptedApiKey || !config.keyIv || !config.keyTag) {
    return { provider: config?.provider };
  }
  try {
    return {
      apiKey: decryptSecret(
        config.encryptedApiKey,
        config.keyIv,
        config.keyTag,
      ),
      baseUrl: config.baseUrl ?? undefined,
      provider: config.provider,
    };
  } catch {
    return { provider: config.provider };
  }
}

function toCall(call: VoiceCallRecord) {
  return {
    ...call,
    conversationId: call.conversationId ?? null,
    direction: call.direction as "inbound" | "outbound",
    mode: call.mode as "web" | "phone",
    status: call.status as "ringing" | "active" | "completed" | "failed",
  };
}

function toPhoneNumber(number: VoicePhoneNumberRecord) {
  return {
    ...number,
    provider: "twilio" as const,
    createdAt: number.createdAt.toString(),
  };
}

async function toConfig(
  record: VoiceAiConfigRecord | null,
  workspaceId: string,
) {
  const creds = await credentials(workspaceId);
  const config = record;
  const base = {
    agentName: config?.agentName ?? "AI Agent",
    voiceProvider: (config?.voiceProvider ?? "elevenlabs") as
      "existing" | "elevenlabs" | "chatterbox",
    voiceId: config?.voiceId ?? "jessica",
    voiceModel: config?.voiceModel ?? "auto",
    model: config?.model ?? "gpt-5-1",
    languages: config?.languages ?? ["English"],
    timezone: config?.timezone ?? "UTC",
    prompt: config?.prompt ?? "",
    welcomeMessage: config?.welcomeMessage ?? "",
    whoSpeaksFirst: (config?.whoSpeaksFirst ?? "ai") as "ai" | "caller",
    pauseBeforeSpeakingSeconds: config?.pauseBeforeSpeakingSeconds ?? 0,
    knowledgeBaseId: config?.knowledgeBaseId ?? null,
    actions: asRecord(config?.actions),
    postCall: asRecord(config?.postCall),
    reporting: asRecord(config?.reporting),
    outbound: asRecord(config?.outbound),
    advanced: asRecord(config?.advanced),
    createdAt: config?.createdAt ?? new Date().toISOString(),
    updatedAt: config?.updatedAt ?? new Date().toISOString(),
    hasCredentials: {
      elevenLabs: Boolean(env.AI_GATEWAY_API_KEY || env.VERCEL_OIDC_TOKEN),
      openAI: Boolean(creds.apiKey),
      twilio: Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN),
    },
    hasKnowledge: await hasKnowledge(workspaceId),
  };
  return base;
}

export const get = ownerProcedure.voiceAi.get.handler(async ({ context }) => {
  requireConfig(context);
  const record = await getVoiceAiConfig(context.workspaceId);
  return toConfig(record, context.workspaceId);
});

export const update = ownerProcedure.voiceAi.update.handler(
  async ({ context, input }) => {
    requireConfig(context);
    const { hasKnowledge, ...values } = input;
    void hasKnowledge;
    assertVoiceProvider(context.workspaceFeatures, values.voiceProvider);
    const voice = VOICES.find((entry) => entry.id === values.voiceId);
    if (!voice || !values.languages.every((l) => voice.languages.includes(l))) {
      throw unconfigured("That voice doesn't support every selected language.");
    }
    const solo = values.languages.filter((l) => SOLO_LANGUAGES.has(l));
    if (values.languages.length > 1 && solo.length > 0) {
      throw unconfigured(`${solo.join(", ")} can only be used on its own.`);
    }
    const saved = await upsertVoiceAiConfig(context.workspaceId, {
      ...values,
      voiceProvider: values.voiceProvider,
      whoSpeaksFirst: values.whoSpeaksFirst,
      actions: asJson(values.actions),
      postCall: asJson(values.postCall),
      reporting: asJson(values.reporting),
      outbound: asJson(values.outbound),
      advanced: asJson(values.advanced),
    });
    if (!saved) throw unconfigured("The voice settings couldn't be saved.");
    return toConfig(saved, context.workspaceId);
  },
);

export const listVoices = ownerProcedure.voiceAi.listVoices.handler(
  async ({ context, input }) => {
    requireConfig(context);
    const wanted = input.languages ?? [];
    const filters = input.filters ?? {};
    const voices = VOICES.filter(
      (voice) =>
        (wanted.length === 0 ||
          wanted.every((language) => voice.languages.includes(language))) &&
        (!filters.provider || voice.provider === filters.provider) &&
        (!filters.accent || voice.accent === filters.accent) &&
        (!filters.gender || voice.gender === filters.gender) &&
        (!filters.quality || voice.quality === filters.quality) &&
        (!filters.search ||
          voice.name.toLowerCase().includes(filters.search.toLowerCase())),
    ).map((voice) => ({
      ...voice,
      languages: [...voice.languages],
    }));
    return { voices, languages: [...LANGUAGES] };
  },
);

export const listModels = ownerProcedure.voiceAi.listModels.handler(
  async ({ context }) => {
    requireConfig(context);
    return {
      voiceModels: VOICE_MODELS.map((model) => ({ ...model })),
      chatModels: CHAT_MODELS.map((model) => ({ ...model })),
    };
  },
);

export const audition = ownerProcedure.voiceAi.audition.handler(
  async ({ context, input }) => {
    requireConfig(context);
    const voice = VOICES.find((entry) => entry.id === input.voiceId);
    if (!voice) throw unconfigured("That voice isn't in the catalog.");
    assertVoiceProvider(context.workspaceFeatures, voice.provider);
    const record = await getVoiceAiConfig(context.workspaceId);
    const language = record?.languages[0] ?? "English";
    const voiceModel = record?.voiceModel ?? "auto";
    const creds = await credentials(context.workspaceId);
    assertAudioProvider(creds);
    try {
      const adapter = speechAdapterFor(voice.provider);
      const audio = await adapter.speak({
        text: voice.sampleText,
        voiceId: voice.id,
        voiceModel,
        language,
        speed: 1,
        apiKey: creds.apiKey,
        baseUrl: creds.baseUrl,
      });
      return {
        voiceId: voice.id,
        audioBase64: Buffer.from(audio).toString("base64"),
        contentType: "audio/mpeg",
        sampleText: voice.sampleText,
      };
    } catch (error) {
      if (error instanceof VoiceProviderUnavailableError) {
        throw unconfigured(error.message);
      }
      throw unconfigured("The speech provider couldn't render this preview.");
    }
  },
);

export const listCalls = ownerProcedure.voiceAi.listCalls.handler(
  async ({ context, input }) => {
    requireConfig(context);
    const calls = await listVoiceCalls(context.workspaceId, {
      limit: input.limit ?? 100,
      status: input.status,
      direction: input.direction,
      mode: input.mode,
    });
    return { calls: calls.map(toCall) };
  },
);

export const getCall = ownerProcedure.voiceAi.getCall.handler(
  async ({ context, input }) => {
    requireConfig(context);
    const call = await getVoiceCall(context.workspaceId, input.callId);
    if (!call) throw unconfigured("That call doesn't exist.");
    return toCall(call);
  },
);

export const listPhoneNumbers = ownerProcedure.voiceAi.listPhoneNumbers.handler(
  async ({ context }) => {
    requireConfig(context);
    const numbers = await listVoicePhoneNumbers(context.workspaceId);
    return { phoneNumbers: numbers.map(toPhoneNumber) };
  },
);

/** Purchases a Twilio number and routes its voice webhook to this app. */
export const buyPhoneNumber = ownerProcedure.voiceAi.buyPhoneNumber.handler(
  async ({ context, input }) => {
    requireConfig(context);
    const existingNumbers = await listVoicePhoneNumbers(context.workspaceId);
    if (existingNumbers.some((number) => number.active)) {
      throw unconfigured("This workspace already has an active phone number.");
    }
    // One deterministic claim per workspace: a concurrent purchase hits the
    // unique provision_key constraint instead of buying a second billable number.
    const provisionKey = `claim-${context.workspaceId}`;
    if (
      existingNumbers.some((number) => number.provisionKey === provisionKey)
    ) {
      throw unconfigured("A number purchase is already in progress.");
    }
    const sid = env.TWILIO_ACCOUNT_SID;
    const token = env.TWILIO_AUTH_TOKEN;
    const webhook = env.TWILIO_WEBHOOK_URL;
    if (!sid || !token || !webhook) {
      throw unconfigured("Twilio isn't configured for this deployment.");
    }

    await saveVoicePhoneNumber(context.workspaceId, {
      provider: "twilio",
      number: `claim:${provisionKey}`,
      friendlyName: input.friendlyName ?? "Provisioning…",
      active: false,
      provisionKey,
    });

    try {
      const purchased = await buyLocalNumber(
        { sid, token },
        { areaCode: Number(input.areaCode), voiceUrl: webhook },
      );
      if (!purchased) {
        throw unconfigured("No number is available in that area code.");
      }
      const saved = await settleVoicePhoneNumber(
        context.workspaceId,
        provisionKey,
        {
          number: purchased.phoneNumber,
          friendlyName:
            input.friendlyName ??
            purchased.friendlyName ??
            purchased.phoneNumber,
        },
      );
      if (!saved) {
        throw unconfigured(
          "The purchase claim was lost. Check Twilio for the number.",
        );
      }
      return toPhoneNumber(saved);
    } catch (error) {
      await deleteVoicePhoneNumberClaim(context.workspaceId, provisionKey);
      throw error;
    }
  },
);

/** Creates the call row before any audio is captured. */
export const startWebCall = ownerProcedure.voiceAi.startWebCall.handler(
  async ({ context }) => {
    requireConfig(context);
    const record = await getVoiceAiConfig(context.workspaceId);
    const config = await toConfig(record, context.workspaceId);
    assertVoiceProvider(context.workspaceFeatures, config.voiceProvider);
    const providerCallId = `web-${randomBytes(16).toString("hex")}`;
    const token = randomBytes(24).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const call = await saveVoiceCall(context.workspaceId, {
      providerCallId,
      tokenHash,
      direction: "inbound",
      mode: "web",
      status: "ringing",
      fromNumber: "browser",
      toNumber: "web",
      primaryLanguage: config.languages[0] ?? "English",
      voiceId: config.voiceId,
      model: config.model,
      transcript: [],
    });
    return {
      callId: call.id,
      token,
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      roomName: `call-${call.id}`,
      primaryLanguage: config.languages[0] ?? "English",
      voiceId: config.voiceId,
      voiceModel: config.voiceModel,
      model: config.model,
      welcomeMessage: config.welcomeMessage,
      whoSpeaksFirst: config.whoSpeaksFirst,
      pauseBeforeSpeakingSeconds: config.pauseBeforeSpeakingSeconds,
    };
  },
);

export const endWebCall = ownerProcedure.voiceAi.endWebCall.handler(
  async ({ context, input }) => {
    requireConfig(context);
    const call = await getVoiceCall(context.workspaceId, input.callId);
    if (!call || call.mode !== "web") {
      throw unconfigured("That web call doesn't exist.");
    }
    if (call.status === "completed" || call.status === "failed") {
      return toCall(call);
    }
    const config = await toConfig(
      await getVoiceAiConfig(context.workspaceId),
      context.workspaceId,
    );
    const postCall = await buildPostCallFields({
      config,
      transcript: call.transcript,
      previousTranslated: call.translatedTranscript,
    });
    const updated = await completeVoiceCall(context.workspaceId, input.callId, {
      status: input.error ? "failed" : "completed",
      endedAt: Temporal.Now.instant(),
      durationSeconds: input.durationSeconds,
      error: input.error ?? null,
      expectedStatuses: [call.status],
      ...postCall,
    });
    if (!updated) throw unconfigured("That web call couldn't be finished.");
    if (!input.error) {
      await dispatchPostCallWorkflow({
        workspaceId: context.workspaceId,
        config,
        callId: call.id,
        summary: postCall.summary,
      });
    }
    return toCall(updated);
  },
);

/**
 * Used by the Twilio webhook to resolve a number to a workspace without a
 * session. It intentionally reads only the active-number index.
 */
export async function resolveVoiceNumber(number: string) {
  return getVoicePhoneNumberByNumber(number);
}

/** One push-to-talk turn for the browser: transcribe, answer, then speak. */
export const webCallTurn = ownerProcedure.voiceAi.webCallTurn.handler(
  async ({ context, input }) => {
    requireConfig(context);
    const call = await getVoiceCall(context.workspaceId, input.callId);
    if (
      !call ||
      call.mode !== "web" ||
      call.status === "completed" ||
      call.status === "failed"
    ) {
      throw unconfigured("That web call isn't active.");
    }
    const supplied = createHash("sha256").update(input.token).digest();
    const expected = call.tokenHash
      ? Buffer.from(call.tokenHash, "hex")
      : Buffer.alloc(0);
    if (
      expected.length !== supplied.length ||
      !timingSafeEqual(expected, supplied)
    ) {
      throw unconfigured("That web call token isn't valid.");
    }
    const record = await getVoiceAiConfig(context.workspaceId);
    const config = await toConfig(record, context.workspaceId);
    assertVoiceProvider(context.workspaceFeatures, config.voiceProvider);
    const creds = await credentials(context.workspaceId);
    assertAudioProvider(creds);
    const language = config.languages[0] ?? "English";
    const advanced = asRecord(config.advanced);
    const savedSpeed = advanced["voiceSpeed"];
    const speed =
      typeof savedSpeed === "number" && Number.isFinite(savedSpeed)
        ? Math.min(2, Math.max(0.5, savedSpeed))
        : 1;
    const audio = Uint8Array.from(Buffer.from(input.audioBase64, "base64"));

    let transcript: string;
    let turn: Awaited<ReturnType<typeof runVoiceTurn>>;
    try {
      transcript = await transcriptionAdapterFor(
        config.voiceProvider,
      ).transcribe({
        audio,
        language,
        apiKey: creds.apiKey,
        baseUrl: creds.baseUrl,
      });
      if (!transcript.trim()) {
        throw new Error("No speech detected");
      }
      turn = await runVoiceTurn({
        workspaceId: context.workspaceId,
        config,
        text: transcript,
        previousQuestion: input.history?.at(-1) ?? null,
      });
    } catch (error) {
      console.error(`Voice turn failed for call ${call.id}`, error);
      await completeVoiceCall(context.workspaceId, call.id, {
        status: "failed",
        error: "The voice turn failed",
        expectedStatuses: [call.status],
      });
      throw unconfigured(voiceFailureMessage(error));
    }

    let text = turn.text;
    let status: "active" | "completed" = "active";
    if (turn.outcome === "handoff") {
      text = "I couldn't find that answer in the knowledge base. Goodbye.";
      status = "completed";
    }
    const nextTranscript = [...call.transcript, transcript, text];
    const postCall = await buildPostCallFields({
      config,
      transcript: nextTranscript,
      previousTranslated: call.translatedTranscript,
    });
    const updated = await completeVoiceCall(context.workspaceId, call.id, {
      status,
      appendTranscript: [transcript, text],
      expectedStatuses: [call.status],
      ...postCall,
    });
    if (!updated) {
      throw unconfigured("The call changed while this turn was processing.");
    }
    if (status === "completed") {
      await dispatchPostCallWorkflow({
        workspaceId: context.workspaceId,
        config,
        callId: call.id,
        summary: postCall.summary,
      });
    }

    let audioBase64 = "";
    const contentType = "audio/mpeg";
    try {
      const spoken = await speechAdapterFor(config.voiceProvider).speak({
        text,
        voiceId: config.voiceId,
        voiceModel: config.voiceModel,
        language,
        speed,
        apiKey: creds.apiKey,
        baseUrl: creds.baseUrl,
      });
      audioBase64 = Buffer.from(spoken).toString("base64");
    } catch {
      // The turn still succeeds; the browser falls back to speechSynthesis.
    }

    return {
      transcript,
      text,
      outcome: turn.outcome,
      audioBase64,
      contentType,
    };
  },
);

/** Starts a billable outbound call from the workspace's active Twilio number. */
export const startOutboundCall =
  ownerProcedure.voiceAi.startOutboundCall.handler(
    async ({ context, input }) => {
      requireConfig(context);
      const numbers = await listVoicePhoneNumbers(context.workspaceId);
      const from = numbers.find((number) => number.active);
      if (!from) {
        throw unconfigured("Buy an active phone number before calling out.");
      }
      const sid = env.TWILIO_ACCOUNT_SID;
      const token = env.TWILIO_AUTH_TOKEN;
      const webhook = env.TWILIO_WEBHOOK_URL;
      if (!sid || !token || !webhook) {
        throw unconfigured("Twilio isn't configured for this deployment.");
      }

      const call = await placeOutboundCall(
        { sid, token },
        { to: input.to, from: from.number, url: webhook },
      );
      const config = await getVoiceAiConfig(context.workspaceId);
      await saveVoiceCall(context.workspaceId, {
        providerCallId: call.sid,
        direction: "outbound",
        mode: "phone",
        status: "ringing",
        fromNumber: from.number,
        toNumber: input.to,
        primaryLanguage: config?.languages[0] ?? "English",
        voiceId: config?.voiceId ?? "",
        model: config?.model ?? "",
        transcript: [],
      });
      return {
        callSid: call.sid,
        fromNumber: from.number,
        toNumber: input.to,
        status: call.status,
      };
    },
  );
