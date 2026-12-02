import "server-only";

import { createOpenAI } from "@ai-sdk/openai";
import { createGateway, generateSpeech, transcribe } from "ai";
import type { VoiceProvider } from "@systemcraft/shared";
import { fetchAgentProvider } from "../agent/provider-fetch.ts";

export type VoiceProviderId = VoiceProvider;

export type SpeakInput = {
  text: string;
  voiceId: string;
  voiceModel: string;
  language: string;
  speed: number;
  apiKey?: string;
  baseUrl?: string;
};

export type TranscribeInput = {
  audio: Uint8Array;
  language: string;
  apiKey?: string;
  baseUrl?: string;
};

/**
 * One provider is one definition in the registry. To add a provider:
 *   1. add its id to `voiceProviderSchema` in packages/shared/src/schemas/voice-ai.ts
 *   2. implement a `VoiceProviderDefinition` and pass it to `registerVoiceProvider`
 *   3. add its voices/models to apps/web/lib/voice/catalog.ts
 * No handler or pipeline changes are needed.
 */
export type VoiceProviderDefinition = {
  id: VoiceProviderId;
  label: string;
  speech: boolean;
  transcription: boolean;
  /** Provider used for transcription when this one only speaks. */
  transcriptionFallback?: VoiceProviderId;
  /** Catalog voice-model id → provider model id. Missing ids fail explicitly. */
  speechModels?: Record<string, string>;
  isConfigured(input: { apiKey?: string }): boolean;
  speak(input: SpeakInput): Promise<Uint8Array>;
  transcribe(input: TranscribeInput): Promise<string>;
};

export class VoiceProviderUnavailableError extends Error {
  readonly provider: string;

  constructor(provider: string, detail: string) {
    super(`${provider} is not available: ${detail}`);
    this.name = "VoiceProviderUnavailableError";
    this.provider = provider;
  }
}

function requireConfigured(
  definition: VoiceProviderDefinition,
  input: { apiKey?: string; baseUrl?: string },
): void {
  if (!definition.isConfigured({ apiKey: input.apiKey })) {
    throw new VoiceProviderUnavailableError(
      definition.id,
      `${definition.label} is not configured`,
    );
  }
}

// ---------------------------------------------------------------------------
// Built-in provider definitions

// Speech and transcription live on the gateway's own endpoints (/v4/ai/...),
// so they need `gateway.speechModel`/`gateway.transcriptionModel`; passing a
// bare model id would target the chat endpoints and 404.
const audioGateway = createGateway();

/** OpenAI-compatible endpoints already configured for text in AgentConfig. */
const existingProvider: VoiceProviderDefinition = {
  id: "existing",
  label: "OpenAI / Gemini / custom endpoint",
  speech: true,
  transcription: true,
  isConfigured: ({ apiKey }) => Boolean(apiKey),
  async speak(input) {
    requireConfigured(existingProvider, input);
    const provider = createOpenAI({
      apiKey: input.apiKey,
      baseURL: input.baseUrl?.trim() || "https://api.openai.com/v1",
      fetch: fetchAgentProvider,
    });
    const openAiSpeechModels = new Set([
      "tts-1",
      "tts-1-hd",
      "gpt-4o-mini-tts",
    ]);
    const model = provider.speechModel?.(
      openAiSpeechModels.has(input.voiceModel)
        ? input.voiceModel
        : "gpt-4o-mini-tts",
    );
    if (!model) {
      throw new VoiceProviderUnavailableError(
        "existing",
        "the configured endpoint does not support speech generation",
      );
    }
    const result = await generateSpeech({
      model,
      text: input.text,
      voice: input.voiceId || "alloy",
      speed: input.speed,
      language: input.language.toLowerCase().slice(0, 2),
      maxRetries: 1,
    });
    return result.audio.uint8Array;
  },
  async transcribe(input) {
    requireConfigured(existingProvider, input);
    const provider = createOpenAI({
      apiKey: input.apiKey,
      baseURL: input.baseUrl?.trim() || "https://api.openai.com/v1",
      fetch: fetchAgentProvider,
    });
    const model = provider.transcriptionModel?.("gpt-4o-mini-transcribe");
    if (!model) {
      throw new VoiceProviderUnavailableError(
        "existing",
        "the configured endpoint does not support transcription",
      );
    }
    const result = await transcribe({
      model,
      audio: input.audio,
      maxRetries: 1,
    });
    return result.text;
  },
};

/** ElevenLabs voices served by Vercel AI Gateway through AI SDK 7 model strings. */
const elevenLabsProvider: VoiceProviderDefinition = {
  id: "elevenlabs",
  label: "ElevenLabs (Vercel AI Gateway)",
  speech: true,
  transcription: true,
  transcriptionFallback: "existing",
  speechModels: {
    auto: "elevenlabs/eleven-v4",
    v4: "elevenlabs/eleven-v4",
    "v4-turbo": "elevenlabs/eleven-turbo-v4",
    v3: "elevenlabs/eleven-v3",
    "multilingual-v2": "elevenlabs/eleven-multilingual-v2",
    "flash-v2-5": "elevenlabs/eleven-flash-v2.5",
    "flash-v2": "elevenlabs/eleven-flash-v2",
  },
  isConfigured: () =>
    Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN),
  async speak(input) {
    requireConfigured(elevenLabsProvider, input);
    const gatewayModel = elevenLabsProvider.speechModels?.[input.voiceModel];
    if (!gatewayModel) {
      throw new VoiceProviderUnavailableError(
        "elevenlabs",
        `the voice model "${input.voiceModel}" has no gateway mapping`,
      );
    }
    const result = await generateSpeech({
      model: audioGateway.speechModel(gatewayModel),
      text: input.text,
      voice: input.voiceId,
      speed: input.speed,
      maxRetries: 1,
    });
    return result.audio.uint8Array;
  },
  async transcribe(input) {
    const result = await transcribe({
      model: audioGateway.transcriptionModel("openai/gpt-4o-mini-transcribe"),
      audio: input.audio,
      maxRetries: 1,
    });
    return result.text;
  },
};

/** Chatterbox hosted as an inference endpoint (for example on Modal). */
const chatterboxProvider: VoiceProviderDefinition = {
  id: "chatterbox",
  label: "Chatterbox (Modal)",
  speech: true,
  transcription: false,
  transcriptionFallback: "existing",
  isConfigured: () => Boolean(process.env.MODAL_CHATTERBOX_ENDPOINT),
  async speak(input) {
    requireConfigured(chatterboxProvider, input);
    // Modal's documented Chatterbox endpoint takes `prompt` as a query param;
    // the JSON body also supports custom deployments that read `text`.
    const endpoint = new URL(process.env.MODAL_CHATTERBOX_ENDPOINT!.trim());
    endpoint.searchParams.set("prompt", input.text);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(process.env.MODAL_CHATTERBOX_TOKEN
          ? {
              authorization: `Bearer ${process.env.MODAL_CHATTERBOX_TOKEN}`,
              "x-api-key": process.env.MODAL_CHATTERBOX_TOKEN,
            }
          : {}),
      },
      body: JSON.stringify({
        text: input.text,
        voice: input.voiceId,
        language: input.language,
        speed: input.speed,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      throw new VoiceProviderUnavailableError(
        "chatterbox",
        `the inference endpoint returned ${response.status}`,
      );
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const payload: unknown = await response.json();
      if (
        typeof payload === "object" &&
        payload !== null &&
        "audioBase64" in payload &&
        typeof payload.audioBase64 === "string"
      ) {
        return Uint8Array.from(Buffer.from(payload.audioBase64, "base64"));
      }
      throw new VoiceProviderUnavailableError(
        "chatterbox",
        "the inference response had no audioBase64 field",
      );
    }
    return new Uint8Array(await response.arrayBuffer());
  },
  async transcribe() {
    throw new VoiceProviderUnavailableError(
      "chatterbox",
      "Chatterbox is text-to-speech only; configure a transcription provider",
    );
  },
};

// ---------------------------------------------------------------------------
// Registry

const registry = new Map<VoiceProviderId, VoiceProviderDefinition>();

export function registerVoiceProvider(
  definition: VoiceProviderDefinition,
): void {
  registry.set(definition.id, definition);
}

export function voiceProvider(id: string): VoiceProviderDefinition {
  const definition = registry.get(id as VoiceProviderId);
  if (!definition) {
    throw new VoiceProviderUnavailableError(
      id || "unknown",
      "unknown speech provider",
    );
  }
  return definition;
}

/** The provider that should transcribe for a given voice provider. */
export function transcriptionProvider(id: string): VoiceProviderDefinition {
  const definition = voiceProvider(id);
  if (definition.transcription) return definition;
  const fallbackId = definition.transcriptionFallback;
  const fallback = fallbackId ? registry.get(fallbackId) : undefined;
  if (!fallback?.transcription) {
    throw new VoiceProviderUnavailableError(
      definition.id,
      "no transcription provider is registered",
    );
  }
  return fallback;
}

export function listVoiceProviders(): Array<{
  id: VoiceProviderId;
  label: string;
  speech: boolean;
  transcription: boolean;
}> {
  return [...registry.values()].map(({ id, label, speech, transcription }) => ({
    id,
    label,
    speech,
    transcription,
  }));
}

for (const definition of [
  existingProvider,
  elevenLabsProvider,
  chatterboxProvider,
]) {
  registerVoiceProvider(definition);
}

/** Compatibility helpers used by the oRPC handler. */
export const speechAdapterFor = voiceProvider;
export const transcriptionAdapterFor = transcriptionProvider;
