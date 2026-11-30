import assert from "node:assert/strict";
import test from "node:test";
import {
  voiceProviderSchema,
  type VoiceProvider,
} from "../../../../packages/shared/src/schemas/voice-ai.ts";
import {
  listVoiceProviders,
  registerVoiceProvider,
  transcriptionProvider,
  voiceProvider,
  VoiceProviderUnavailableError,
  type VoiceProviderId as AdapterVoiceProviderId,
} from "./adapters.ts";
import {
  VOICE_MODELS,
  VOICES,
  type VoiceProviderId as CatalogVoiceProviderId,
} from "./catalog.ts";

const PROVIDERS: readonly VoiceProvider[] = [
  "existing",
  "elevenlabs",
  "chatterbox",
];
const adapterProviderIds: readonly AdapterVoiceProviderId[] = PROVIDERS;
const catalogProviderIds: readonly CatalogVoiceProviderId[] = PROVIDERS;

test("voice registry and catalogs share the provider schema", () => {
  assert.deepEqual(voiceProviderSchema.options, PROVIDERS);
  assert.deepEqual(adapterProviderIds, catalogProviderIds);
  for (const model of VOICE_MODELS) {
    assert.equal(voiceProviderSchema.safeParse(model.provider).success, true);
  }
  for (const voice of VOICES) {
    assert.equal(voiceProviderSchema.safeParse(voice.provider).success, true);
  }
});

test("built-in provider capabilities and transcription fallback stay registered", () => {
  assert.deepEqual(
    listVoiceProviders().map(({ id, speech, transcription }) => ({
      id,
      speech,
      transcription,
    })),
    [
      { id: "existing", speech: true, transcription: true },
      { id: "elevenlabs", speech: true, transcription: true },
      { id: "chatterbox", speech: true, transcription: false },
    ],
  );
  assert.equal(transcriptionProvider("chatterbox").id, "existing");
  assert.equal(voiceProvider("chatterbox").speech, true);
  assert.throws(
    () => voiceProvider("missing-provider"),
    (error: unknown) =>
      error instanceof VoiceProviderUnavailableError &&
      error.provider === "missing-provider" &&
      error.message ===
        "missing-provider is not available: unknown speech provider",
  );
});

test("registration replaces a provider definition and can be restored", () => {
  const original = voiceProvider("existing");
  registerVoiceProvider({ ...original, label: "Temporary provider" });
  try {
    assert.equal(voiceProvider("existing").label, "Temporary provider");
  } finally {
    registerVoiceProvider(original);
  }
  assert.equal(voiceProvider("existing").label, original.label);
});

test("speech-only provider reports an explicit transcription capability error", async () => {
  await assert.rejects(
    voiceProvider("chatterbox").transcribe({
      audio: new Uint8Array(),
      language: "en",
    }),
    (error: unknown) =>
      error instanceof VoiceProviderUnavailableError &&
      /text-to-speech only/.test(error.message),
  );
});
