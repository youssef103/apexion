import * as z from "zod";

// ---------------------------------------------------------------------------
// Shared vocabulary

/** A catalog language name. The first entry in a config's list is primary. */
export const languageSchema = z.string().trim().min(1).max(60);
export type Language = z.infer<typeof languageSchema>;

export const voiceProviderSchema = z.enum([
  "existing",
  "elevenlabs",
  "chatterbox",
]);
export type VoiceProvider = z.infer<typeof voiceProviderSchema>;

export const whoSpeaksFirstSchema = z.enum(["ai", "caller"]);
export type WhoSpeaksFirst = z.infer<typeof whoSpeaksFirstSchema>;

export const callDirectionSchema = z.enum(["inbound", "outbound"]);
export type CallDirection = z.infer<typeof callDirectionSchema>;

export const callModeSchema = z.enum(["web", "phone"]);
export type CallMode = z.infer<typeof callModeSchema>;

export const callStatusSchema = z.enum([
  "ringing",
  "active",
  "completed",
  "failed",
]);
export type CallStatus = z.infer<typeof callStatusSchema>;

export const voiceGenderSchema = z.enum(["Female", "Male", "Neutral"]);
export type VoiceGender = z.infer<typeof voiceGenderSchema>;

export const voiceQualitySchema = z.enum(["High Quality", "Medium Quality"]);
export type VoiceQuality = z.infer<typeof voiceQualitySchema>;

export const modelSpeedSchema = z.enum(["Fastest", "Fast", "Slow"]);
export type ModelSpeed = z.infer<typeof modelSpeedSchema>;

export const modelQualitySchema = z.enum([
  "Highest Quality",
  "High Quality",
  "Medium Quality",
]);
export type ModelQuality = z.infer<typeof modelQualitySchema>;

export const chatModelProviderSchema = z.enum([
  "OpenAI",
  "Anthropic",
  "Google",
  "Realtime",
]);
export type ChatModelProvider = z.infer<typeof chatModelProviderSchema>;

/**
 * The five settings sections are validated by the editor that produces them;
 * the contract only guarantees a JSON object so the stored shape can evolve.
 */
export const voiceAiJsonSchema = z.record(z.string(), z.unknown());
export type VoiceAiJson = z.infer<typeof voiceAiJsonSchema>;

// ---------------------------------------------------------------------------
// Configuration

/** Credential availability is derived server-side; never sent as an input. */
export const voiceAiCredentialFlagsSchema = z.object({
  elevenLabs: z.boolean(),
  openAI: z.boolean(),
  twilio: z.boolean(),
});
export type VoiceAiCredentialFlags = z.infer<
  typeof voiceAiCredentialFlagsSchema
>;

export const voiceAiConfigSchema = z.object({
  agentName: z.string(),
  voiceProvider: voiceProviderSchema,
  voiceId: z.string(),
  voiceModel: z.string(),
  model: z.string(),
  languages: z.array(languageSchema).min(1),
  timezone: z.string(),
  prompt: z.string(),
  welcomeMessage: z.string(),
  whoSpeaksFirst: whoSpeaksFirstSchema,
  pauseBeforeSpeakingSeconds: z.number().int().min(0).max(30),
  knowledgeBaseId: z.string().uuid().nullable(),
  actions: voiceAiJsonSchema,
  postCall: voiceAiJsonSchema,
  reporting: voiceAiJsonSchema,
  outbound: voiceAiJsonSchema,
  advanced: voiceAiJsonSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  hasCredentials: voiceAiCredentialFlagsSchema,
  /** Whether the workspace has any knowledge base content to ground answers. */
  hasKnowledge: z.boolean(),
});
export type VoiceAiConfig = z.infer<typeof voiceAiConfigSchema>;

/** Full replacement input. Workspace identity comes from the session. */
export const updateVoiceAiConfigSchema = z.object({
  agentName: z.string().trim().min(1).max(120),
  voiceProvider: voiceProviderSchema,
  voiceId: z.string().trim().min(1).max(200),
  voiceModel: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(120),
  languages: z.array(languageSchema).min(1).max(20),
  timezone: z.string().trim().min(1).max(80),
  prompt: z.string().max(8000),
  welcomeMessage: z.string().max(2000),
  whoSpeaksFirst: whoSpeaksFirstSchema,
  pauseBeforeSpeakingSeconds: z.number().int().min(0).max(30),
  knowledgeBaseId: z.string().uuid().nullable(),
  actions: voiceAiJsonSchema,
  postCall: voiceAiJsonSchema,
  reporting: voiceAiJsonSchema,
  outbound: voiceAiJsonSchema,
  advanced: voiceAiJsonSchema,
  /** Derived by the handler; accepted for compatibility but never stored. */
  hasKnowledge: z.boolean().optional(),
});
export type UpdateVoiceAiConfigInput = z.infer<
  typeof updateVoiceAiConfigSchema
>;

export const voiceAiDefaults = {
  agentName: "AI Agent",
  voiceProvider: "elevenlabs",
  voiceId: "jessica",
  voiceModel: "auto",
  model: "gpt-5-1",
  languages: ["English"],
  timezone: "UTC",
  prompt: "",
  welcomeMessage: "",
  whoSpeaksFirst: "ai",
  pauseBeforeSpeakingSeconds: 0,
  knowledgeBaseId: null,
  actions: {},
  postCall: {},
  reporting: {},
  outbound: {},
  advanced: {},
} satisfies z.input<typeof updateVoiceAiConfigSchema>;

// ---------------------------------------------------------------------------
// Catalogs

export const voiceCatalogEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  provider: voiceProviderSchema,
  providerLabel: z.string(),
  languages: z.array(languageSchema),
  accent: z.string(),
  gender: voiceGenderSchema,
  quality: voiceQualitySchema,
  costPerMinute: z.string(),
  sampleText: z.string(),
  liked: z.boolean().optional(),
});
export type VoiceCatalogEntry = z.infer<typeof voiceCatalogEntrySchema>;

export const voiceCatalogSchema = z.object({
  voices: z.array(voiceCatalogEntrySchema),
  languages: z.array(languageSchema),
});
export type VoiceCatalog = z.infer<typeof voiceCatalogSchema>;

export const listVoicesInputSchema = z.object({
  languages: z.array(languageSchema).min(1).optional(),
  filters: z
    .object({
      provider: voiceProviderSchema.optional(),
      accent: z.string().max(60).optional(),
      gender: voiceGenderSchema.optional(),
      quality: voiceQualitySchema.optional(),
      search: z.string().max(120).optional(),
    })
    .optional(),
});
export type ListVoicesInput = z.infer<typeof listVoicesInputSchema>;

export const voiceModelSchema = z.object({
  id: z.string(),
  name: z.string(),
  provider: voiceProviderSchema,
  languages: z.string(),
  speed: modelSpeedSchema,
  quality: modelQualitySchema,
  costPerMinute: z.string(),
  deprecated: z.boolean().optional(),
  note: z.string().optional(),
});
export type VoiceModel = z.infer<typeof voiceModelSchema>;

export const chatModelSchema = z.object({
  id: z.string(),
  label: z.string(),
  provider: chatModelProviderSchema,
  costPerMinute: z.string(),
  note: z.string().optional(),
});
export type ChatModel = z.infer<typeof chatModelSchema>;

export const modelCatalogSchema = z.object({
  voiceModels: z.array(voiceModelSchema),
  chatModels: z.array(chatModelSchema),
});
export type ModelCatalog = z.infer<typeof modelCatalogSchema>;

export const listModelsInputSchema = z.object({
  languages: z.array(languageSchema).min(1).optional(),
});
export type ListModelsInput = z.infer<typeof listModelsInputSchema>;

/** Ids of voices that speak every requested language; empty languages = all. */
export function compatibleVoiceIds(
  languages: readonly string[],
  voices: readonly VoiceCatalogEntry[],
): string[] {
  const wanted = languages.map((language) => language.trim());
  if (wanted.length === 0) return voices.map((voice) => voice.id);
  return voices
    .filter((voice) =>
      wanted.every((language) => voice.languages.includes(language)),
    )
    .map((voice) => voice.id);
}

export const auditionInputSchema = z.object({
  voiceId: z.string().trim().min(1).max(200),
});
export type AuditionInput = z.infer<typeof auditionInputSchema>;

export const auditionSchema = z.object({
  voiceId: z.string(),
  audioBase64: z.string(),
  contentType: z.string(),
  sampleText: z.string(),
});
export type Audition = z.infer<typeof auditionSchema>;

export const providerStatusSchema = z.object({
  voice: z.object({ available: z.boolean(), reason: z.string().nullable() }),
  model: z.object({ available: z.boolean(), reason: z.string().nullable() }),
  phone: z.object({ available: z.boolean(), reason: z.string().nullable() }),
});
export type ProviderStatus = z.infer<typeof providerStatusSchema>;

// ---------------------------------------------------------------------------
// Calls and phone numbers

export const callSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  conversationId: z.string().uuid().nullable(),
  tokenHash: z.string().nullable(),
  direction: callDirectionSchema,
  mode: callModeSchema,
  status: callStatusSchema,
  fromNumber: z.string(),
  toNumber: z.string(),
  primaryLanguage: languageSchema,
  voiceId: z.string(),
  model: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  durationSeconds: z.number().int().nullable(),
  recordingUrl: z.string().nullable(),
  transcript: z.array(z.string()),
  summary: z.string().nullable(),
  translatedTranscript: z.array(z.string()),
  error: z.string().nullable(),
  createdAt: z.string(),
});
export type Call = z.infer<typeof callSchema>;

export const listCallsSchema = z.object({ calls: z.array(callSchema) });
export type ListCalls = z.infer<typeof listCallsSchema>;

export const listCallsInputSchema = z.object({
  limit: z.number().int().min(1).max(200).optional(),
  status: callStatusSchema.optional(),
  direction: callDirectionSchema.optional(),
  mode: callModeSchema.optional(),
});
export type ListCallsInput = z.infer<typeof listCallsInputSchema>;

export const callIdSchema = z.object({ callId: z.string().uuid() });
export type CallIdInput = z.infer<typeof callIdSchema>;

export const phoneNumberSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  provider: z.literal("twilio"),
  number: z.string(),
  friendlyName: z.string(),
  active: z.boolean(),
  createdAt: z.string(),
});
export type PhoneNumber = z.infer<typeof phoneNumberSchema>;

export const listPhoneNumbersSchema = z.object({
  phoneNumbers: z.array(phoneNumberSchema),
});
export type ListPhoneNumbers = z.infer<typeof listPhoneNumbersSchema>;

export const buyPhoneNumberInputSchema = z.object({
  areaCode: z.string().regex(/^\d{3}$/),
  friendlyName: z.string().trim().min(1).max(120).optional(),
  /** Buying a number is a billable external action and needs explicit consent. */
  confirm: z.literal(true),
});
export type BuyPhoneNumberInput = z.infer<typeof buyPhoneNumberInputSchema>;

// ---------------------------------------------------------------------------
// Web calls

export const webCallSessionSchema = z.object({
  callId: z.string().uuid(),
  token: z.string(),
  expiresAt: z.string(),
  roomName: z.string(),
  primaryLanguage: languageSchema,
  voiceId: z.string(),
  voiceModel: z.string(),
  model: z.string(),
  welcomeMessage: z.string(),
  whoSpeaksFirst: whoSpeaksFirstSchema,
  pauseBeforeSpeakingSeconds: z.number().int().min(0).max(30),
});
export type WebCallSession = z.infer<typeof webCallSessionSchema>;

export const endWebCallSchema = z.object({
  callId: z.string().uuid(),
  durationSeconds: z.number().int().min(0).optional(),
  transcript: z.array(z.string()).optional(),
  error: z.string().max(500).optional(),
});
export type EndWebCallInput = z.infer<typeof endWebCallSchema>;

// ---------------------------------------------------------------------------
// Web call turns

export const webCallTurnInputSchema = z.object({
  audioBase64: z.string().min(1),
  callId: z.string().uuid(),
  token: z.string().min(1).max(200),
  history: z.array(z.string()).max(20).optional(),
});
export type WebCallTurnInput = z.infer<typeof webCallTurnInputSchema>;

export const webCallTurnResultSchema = z.object({
  transcript: z.string(),
  text: z.string(),
  outcome: z.enum(["answered", "small_talk", "declined", "handoff"]),
  /** Empty when the configured speech provider can't render audio. */
  audioBase64: z.string(),
  contentType: z.string(),
});
export type WebCallTurnResult = z.infer<typeof webCallTurnResultSchema>;

// ---------------------------------------------------------------------------
// Outbound calls

export const startOutboundCallInputSchema = z.object({
  to: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{6,14}$/, "Use E.164 format, like +14155550100"),
});
export type StartOutboundCallInput = z.infer<
  typeof startOutboundCallInputSchema
>;

export const outboundCallResultSchema = z.object({
  callSid: z.string(),
  fromNumber: z.string(),
  toNumber: z.string(),
  status: z.string(),
});
export type OutboundCallResult = z.infer<typeof outboundCallResultSchema>;
