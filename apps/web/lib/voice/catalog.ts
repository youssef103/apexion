/**
 * Static, browser-safe catalog data for the Voice AI builder. The server
 * adapter registry in lib/voice/adapters.ts owns the runtime mapping from a
 * catalog id to a speech provider.
 */

import type { VoiceProvider } from "@systemcraft/shared";

export type VoiceProviderId = VoiceProvider;

export type VoiceCatalogEntry = {
  id: string;
  name: string;
  description: string;
  provider: VoiceProviderId;
  providerLabel: string;
  languages: readonly string[];
  accent: string;
  gender: "Female" | "Male" | "Neutral";
  quality: "High Quality" | "Medium Quality";
  costPerMinute: string;
  sampleText: string;
  liked?: boolean;
};

export type VoiceModelOption = {
  id: string;
  name: string;
  provider: VoiceProviderId;
  languages: string;
  speed: "Fastest" | "Fast" | "Slow";
  quality: "Highest Quality" | "High Quality" | "Medium Quality";
  costPerMinute: string;
  deprecated?: boolean;
  note?: string;
};

export type ChatModelOption = {
  id: string;
  label: string;
  provider: "OpenAI" | "Anthropic" | "Google" | "Realtime";
  costPerMinute: string;
  note?: string;
};

export const LANGUAGES = [
  "English",
  "German",
  "Spanish",
  "French",
  "Portuguese",
  "Italian",
  "Dutch",
  "Hindi",
  "Japanese",
  "Polish",
  "Romanian",
  "Turkish",
  "Vietnamese",
  "Swedish",
  "Norwegian",
  "Russian",
  "Indonesian",
  "Greek",
  "Danish",
  "Finnish",
  "Chinese",
  "Korean",
  "Slovak",
  "Bulgarian",
  "Malay",
  "Hungarian",
  "Arabic",
  "Tamil",
  "Ukrainian",
  "Filipino",
  "Czech",
  "Croatian",
  "Afrikaans",
  "Armenian",
  "Azerbaijani",
  "Bosnian",
  "Galician",
  "Hebrew",
  "Icelandic",
  "Kannada",
  "Kazakh",
  "Latvian",
  "Lithuanian",
  "Macedonian",
  "Marathi",
  "Nepali",
  "Persian",
  "Serbian",
  "Slovenian",
  "Swahili",
  "Thai",
  "Urdu",
  "Welsh",
] as const;

/** Languages that cannot be combined with any other language. */
export const SOLO_LANGUAGES = new Set<string>([
  "Arabic",
  "Chinese",
  "Japanese",
  "Korean",
  "Thai",
  "Vietnamese",
  "Tamil",
  "Hebrew",
  "Hindi",
]);

export const ACCENTS = [
  "American",
  "British",
  "Australian",
  "Scottish",
  "Neutral",
] as const;

export const VOICE_MODELS: readonly VoiceModelOption[] = [
  {
    id: "auto",
    name: "Auto",
    provider: "elevenlabs",
    languages: "Automatic",
    speed: "Fast",
    quality: "Highest Quality",
    costPerMinute: "$0.035/min",
    note: "Automatically selects the best compatible model",
  },
  {
    id: "v4",
    name: "V4",
    provider: "elevenlabs",
    languages: "Multilingual",
    speed: "Slow",
    quality: "Highest Quality",
    costPerMinute: "$0.17/min",
  },
  {
    id: "v4-turbo",
    name: "V4 Turbo",
    provider: "elevenlabs",
    languages: "Multilingual",
    speed: "Fast",
    quality: "Highest Quality",
    costPerMinute: "$0.07/min",
  },
  {
    id: "v3",
    name: "V3",
    provider: "elevenlabs",
    languages: "Multilingual",
    speed: "Slow",
    quality: "Highest Quality",
    costPerMinute: "$0.17/min",
  },
  {
    id: "multilingual-v2",
    name: "Multilingual V2",
    provider: "elevenlabs",
    languages: "Multilingual",
    speed: "Slow",
    quality: "High Quality",
    costPerMinute: "$0.05/min",
  },
  {
    id: "flash-v2-5",
    name: "Flash V2.5",
    provider: "elevenlabs",
    languages: "Multilingual",
    speed: "Fastest",
    quality: "Medium Quality",
    costPerMinute: "$0.035/min",
  },
  {
    id: "flash-v2",
    name: "Flash V2",
    provider: "elevenlabs",
    languages: "English only",
    speed: "Fastest",
    quality: "Medium Quality",
    costPerMinute: "$0.035/min",
  },
  {
    id: "turbo-v2-5",
    name: "Turbo V2.5",
    provider: "elevenlabs",
    languages: "Multilingual",
    speed: "Fast",
    quality: "High Quality",
    costPerMinute: "$0.035/min",
    deprecated: true,
  },
  {
    id: "turbo-v2",
    name: "Turbo V2",
    provider: "elevenlabs",
    languages: "English only",
    speed: "Fast",
    quality: "High Quality",
    costPerMinute: "$0.035/min",
    deprecated: true,
  },
];

export const CHAT_MODELS: readonly ChatModelOption[] = [
  {
    id: "gpt-6-sol",
    label: "GPT 6 Sol",
    provider: "OpenAI",
    costPerMinute: "$0.032–$0.048/min",
  },
  {
    id: "gpt-6-1-terra",
    label: "GPT 6.1 Terra",
    provider: "OpenAI",
    costPerMinute: "$0.016–$0.024/min",
  },
  {
    id: "gpt-5-6-luna",
    label: "GPT 5.6 Luna",
    provider: "OpenAI",
    costPerMinute: "$0.003–$0.005/min",
  },
  {
    id: "gpt-5-2",
    label: "GPT 5.2",
    provider: "OpenAI",
    costPerMinute: "$0.028–$0.042/min",
  },
  {
    id: "gpt-5-1",
    label: "GPT 5.1",
    provider: "OpenAI",
    costPerMinute: "$0.020–$0.030/min",
  },
  {
    id: "gpt-4-1",
    label: "GPT 4.1",
    provider: "OpenAI",
    costPerMinute: "$0.032–$0.048/min",
    note: "Retires Jan 4, 2027",
  },
  {
    id: "gpt-4-1-mini",
    label: "GPT 4.1 mini",
    provider: "OpenAI",
    costPerMinute: "$0.006–$0.010/min",
    note: "Retires Jan 4, 2027",
  },
  {
    id: "claude-4-6-sonnet",
    label: "Claude 4.6 Sonnet",
    provider: "Anthropic",
    costPerMinute: "$0.048–$0.072/min",
  },
  {
    id: "claude-4-5-haiku",
    label: "Claude 4.5 Haiku",
    provider: "Anthropic",
    costPerMinute: "$0.016–$0.024/min",
  },
  {
    id: "gemini-3-1-flash-lite",
    label: "Gemini 3.1 Flash Lite",
    provider: "Google",
    costPerMinute: "$0.004–$0.006/min",
  },
  {
    id: "gemini-3-0-flash",
    label: "Gemini 3.0 Flash",
    provider: "Google",
    costPerMinute: "$0.008–$0.012/min",
  },
  {
    id: "gpt-realtime-2-1",
    label: "GPT Realtime 2.1",
    provider: "Realtime",
    costPerMinute: "$0.20/min",
  },
  {
    id: "gpt-realtime-2",
    label: "GPT Realtime 2",
    provider: "Realtime",
    costPerMinute: "$0.20/min",
  },
  {
    id: "gpt-live-1",
    label: "GPT Live 1",
    provider: "Realtime",
    costPerMinute: "$0.12/min",
  },
  {
    id: "gemini-3-8-live",
    label: "Gemini 3.8 Live",
    provider: "Realtime",
    costPerMinute: "$0.10/min",
  },
];

const voice = (
  id: string,
  name: string,
  description: string,
  provider: VoiceProviderId,
  providerLabel: string,
  languages: readonly string[],
  accent: string,
  gender: "Female" | "Male" | "Neutral",
  quality: "High Quality" | "Medium Quality" = "High Quality",
  liked = false,
): VoiceCatalogEntry => ({
  id,
  name,
  description,
  provider,
  providerLabel,
  languages,
  accent,
  gender,
  quality,
  costPerMinute: provider === "elevenlabs" ? "$0.035/min" : "Included",
  sampleText: `Hi, this is ${name}. How can I help you today?`,
  liked,
});

export const VOICES: readonly VoiceCatalogEntry[] = [
  voice(
    "jessica",
    "Jessica",
    "Friendly and Conversational",
    "elevenlabs",
    "ElevenLabs",
    ["English", "Spanish"],
    "American",
    "Female",
    "High Quality",
    true,
  ),
  voice(
    "dakota",
    "Dakota",
    "Warm and professional",
    "elevenlabs",
    "ElevenLabs",
    ["English", "Spanish"],
    "American",
    "Female",
  ),
  voice(
    "hope",
    "Hope",
    "Your conversational bestie",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Female",
  ),
  voice(
    "eryn",
    "Eryn",
    "A natural conversational female voice",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Female",
  ),
  voice(
    "apple",
    "Apple",
    "Quirky & Relatable",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Female",
  ),
  voice(
    "autumn-veil",
    "Autumn Veil",
    "Warm & Reflective",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Female",
  ),
  voice(
    "christopher",
    "Christopher",
    "Friendly Guy Next Door",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Male",
  ),
  voice(
    "chill-phil",
    "Chill Phil",
    "Calm Meditative Narrator",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "British",
    "Male",
  ),
  voice(
    "clyde",
    "Clyde",
    "Vintage Male Radio Announcer",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Male",
  ),
  voice(
    "declan-sage",
    "Declan Sage",
    "Wise, Deliberate, Captivating",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Male",
  ),
  voice(
    "donovan",
    "Donovan",
    "Steady and confident",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Male",
  ),
  voice(
    "isla",
    "Isla",
    "Bright and clear",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "Scottish",
    "Female",
  ),
  voice(
    "jerry-b",
    "Jerry B",
    "Hyper-Real & Conversational",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Male",
  ),
  voice(
    "nova-westbrook",
    "Nova Westbrook",
    "Counselor and Friend",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Female",
  ),
  voice(
    "lee",
    "Lee",
    "Middle-Aged Australian Male",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "Australian",
    "Male",
  ),
  voice(
    "peter",
    "Peter",
    "Calm and dependable",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Male",
  ),
  voice(
    "sabine",
    "Sabine",
    "Fun and Dynamic Narrator",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "American",
    "Female",
  ),
  voice(
    "james",
    "James",
    "British Professional Smooth",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "British",
    "Male",
  ),
  voice(
    "russell",
    "Russell",
    "Dramatic British TV",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "British",
    "Male",
  ),
  voice(
    "stuart",
    "Stuart",
    "Energetic and enthusiastic",
    "elevenlabs",
    "ElevenLabs",
    ["English"],
    "Australian",
    "Male",
  ),
  voice(
    "sophia",
    "Sophia",
    "Multilingual assistant",
    "existing",
    "OpenAI / Gemini",
    ["English", "Spanish", "French", "German"],
    "Neutral",
    "Female",
  ),
  voice(
    "atlas",
    "Atlas",
    "Multilingual assistant",
    "existing",
    "OpenAI / Gemini",
    ["English", "Spanish", "French"],
    "Neutral",
    "Male",
  ),
  voice(
    "nova-chatterbox",
    "Nova",
    "Self-hosted Chatterbox voice",
    "chatterbox",
    "Chatterbox (Modal)",
    ["English", "Spanish"],
    "Neutral",
    "Neutral",
    "Medium Quality",
  ),
  voice(
    "ember-chatterbox",
    "Ember",
    "Expressive Chatterbox voice",
    "chatterbox",
    "Chatterbox (Modal)",
    ["English", "Spanish"],
    "Neutral",
    "Neutral",
    "Medium Quality",
  ),
];

export function compatibleVoices(
  languages: readonly string[],
): readonly VoiceCatalogEntry[] {
  if (languages.length === 0) return VOICES;
  return VOICES.filter((entry) =>
    languages.every((language) => entry.languages.includes(language)),
  );
}

export function incompatibleLanguages(
  languages: readonly string[],
): string | null {
  if (languages.length < 2) return null;
  const solo = languages.filter((language) => SOLO_LANGUAGES.has(language));
  if (solo.length > 0) {
    return `${solo.join(", ")} can only be used on its own. Remove the other language or switch to single-select.`;
  }
  return null;
}

export function languageLabel(languages: readonly string[]): string {
  if (languages.length === 0) return "English";
  return languages.length === 1
    ? languages[0]
    : `${languages[0]}+${languages.length - 1}`;
}
