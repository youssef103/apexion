import * as z from "zod";

/**
 * Model IDs are deployment configuration, not code. Set these in both the web
 * app and the `jobs` function: the embedding model and its dimensions must be
 * identical everywhere, or stored vectors stop matching queries. The defaults
 * keep local development zero-config.
 */
const modelEnvSchema = z.object({
  AGENT_CLASSIFIER_MODEL: z.string().trim().min(1).optional(),
  AGENT_FAST_MODEL: z.string().trim().min(1).optional(),
  AGENT_ANSWER_MODEL: z.string().trim().min(1).optional(),
  AGENT_SUGGESTED_QUESTIONS_MODEL: z.string().trim().min(1).optional(),
  AGENT_EMBEDDING_MODEL: z.string().trim().min(1).optional(),
  AGENT_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().optional(),
});

function readModelEnv(): z.infer<typeof modelEnvSchema> {
  const globals = globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> };
  };
  const source = globals.process?.env ?? {};
  const set = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value?.trim()),
  );
  return modelEnvSchema.parse(set);
}

const modelEnv = readModelEnv();

export const AGENT_MODELS = {
  classifier: {
    id: modelEnv.AGENT_CLASSIFIER_MODEL ?? "gpt-5-4-nano",
    reasoningEffort: "none",
  },
  /** Off-topic refusals and small-talk replies. Never the answer model. */
  fast: {
    id: modelEnv.AGENT_FAST_MODEL ?? "gpt-5-4-nano",
    reasoningEffort: "none",
  },
  answer: {
    id: modelEnv.AGENT_ANSWER_MODEL ?? "gpt-5-6-terra",
    reasoningEffort: "none",
  },
  suggestedQuestions: {
    id: modelEnv.AGENT_SUGGESTED_QUESTIONS_MODEL ?? "gpt-5-6-terra",
    reasoningEffort: "medium",
  },
} as const satisfies Record<
  string,
  { id: string; reasoningEffort: "none" | "low" | "medium" }
>;

/**
 * Chunks and questions must be embedded with the same model and dimensions.
 * Vectors come back unit-normalized, so cosine similarity is the dot product.
 */
export const EMBEDDING_MODEL =
  modelEnv.AGENT_EMBEDDING_MODEL ?? "qwen3-embedding-0-6b";
export const EMBEDDING_DIMENSIONS = modelEnv.AGENT_EMBEDDING_DIMENSIONS ?? 1024;

/** Qwen3 embeddings expect an instruction on queries only, never on passages. */
export function embeddingQuery(question: string): string {
  return `Instruct: Given a customer support question, retrieve passages from the knowledge base that answer it\nQuery: ${question}`;
}

export const RETRIEVAL_TOP_K = 5;
/** The best chunk must reach this cosine similarity, or the question hands off. */
export const RETRIEVAL_MIN_SIMILARITY = 0.5;
/** Once one chunk is relevant, others this similar join it as context. */
export const RETRIEVAL_CONTEXT_SIMILARITY = 0.4;
/** Follow-ups this short are embedded together with the previous question. */
export const FOLLOW_UP_MAX_WORDS = 6;
export const AGENT_HISTORY_MESSAGES = 10;
