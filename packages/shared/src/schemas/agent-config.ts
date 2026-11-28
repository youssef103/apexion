import * as z from "zod";

export const agentProviderSchema = z.enum([
  "neon",
  "openai",
  "gemini",
  "custom",
]);
export type AgentProvider = z.infer<typeof agentProviderSchema>;

// Provider presets the dashboard uses to prefill fields and fetch models.
export const OPENAI_BASE_URL = "https://api.openai.com/v1";
export const GEMINI_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta";
/** GPT-5-class reasoning efforts, newest first for the datalist. */
export const OPENAI_REASONING_EFFORTS = [
  "none",
  "low",
  "medium",
  "high",
  "xhigh",
] as const;

/** Suggested reasoning efforts per provider; any value is still accepted. */
export const REASONING_EFFORT_SUGGESTIONS: Record<
  AgentProvider,
  readonly string[]
> = {
  neon: ["none", "low", "medium"],
  openai: OPENAI_REASONING_EFFORTS,
  gemini: [],
  custom: ["none", "low", "medium"],
};

export const reasoningEffortSchema = z.string().trim();
export type ReasoningEffort = z.infer<typeof reasoningEffortSchema>;

/** Weekly business hours, evaluated in the schedule's IANA timezone. */
export const businessHoursSchema = z.object({
  timezone: z.string().min(1).max(64),
  /** `day` is 0 (Sunday) to 6 (Saturday); close must be after open. */
  intervals: z
    .array(
      z.object({
        day: z.number().int().min(0).max(6),
        open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      }),
    )
    .refine(
      (intervals) =>
        intervals.every(({ open, close }) => open < close) &&
        intervals.every(
          (interval, index, all) =>
            all.findIndex(
              (other) =>
                other.day === interval.day &&
                other.open === interval.open &&
                other.close === interval.close,
            ) === index,
        ),
      "Business hours must not span midnight or repeat the same interval.",
    ),
});
export type BusinessHours = z.infer<typeof businessHoursSchema>;

export const agentConfigSchema = z.object({
  provider: agentProviderSchema,
  baseUrl: z.string().nullable(),
  model: z.string(),
  reasoningEffort: reasoningEffortSchema,
  enabled: z.boolean(),
  /** Master switch: may the agent take over the widget at all? */
  agentEnabled: z.boolean(),
  /** Auto mode: agent activates during the business-hours schedule. */
  agentAuto: z.boolean(),
  businessHours: businessHoursSchema.nullable(),
  hasKey: z.boolean(),
  openaiConnected: z.boolean(),
  openaiOAuthReady: z.boolean(),
});
export type AgentConfig = z.infer<typeof agentConfigSchema>;

export const updateAgentConfigSchema = z.object({
  provider: agentProviderSchema,
  baseUrl: z.string().trim().nullable(),
  apiKey: z.string().optional(),
  model: z.string().trim().min(1).max(120),
  reasoningEffort: reasoningEffortSchema,
  enabled: z.boolean(),
  agentEnabled: z.boolean().optional(),
  agentAuto: z.boolean().optional(),
  businessHours: businessHoursSchema.nullable().optional(),
});
export type UpdateAgentConfigInput = z.infer<typeof updateAgentConfigSchema>;

export const testAgentConnectionSchema = updateAgentConfigSchema;
export type TestAgentConnectionInput = z.infer<
  typeof testAgentConnectionSchema
>;

export const testAgentConnectionResultSchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
  latencyMs: z.number().optional(),
});
export type TestAgentConnectionResult = z.infer<
  typeof testAgentConnectionResultSchema
>;

export const listAgentModelsSchema = z.object({
  provider: agentProviderSchema,
  baseUrl: z.string().trim().nullable().optional(),
  apiKey: z.string().optional(),
});
export type ListAgentModelsInput = z.infer<typeof listAgentModelsSchema>;

export const getAgentModelsSchema = z.object({
  provider: agentProviderSchema,
  baseUrl: z.string().trim().nullable().optional(),
});
export type GetAgentModelsInput = z.infer<typeof getAgentModelsSchema>;

export const availableAgentModelSchema = z.object({
  id: z.string(),
  name: z.string(),
  reasoningEfforts: z.array(z.string()),
  inputCostPerToken: z.string().nullable(),
  outputCostPerToken: z.string().nullable(),
  pricingSource: z.string().nullable(),
  /** Why the gateway can't serve this model yet, e.g. "paid_plan_required". */
  unavailableReason: z.string().nullable(),
});
export type AvailableAgentModel = z.infer<typeof availableAgentModelSchema>;

export const agentModelCatalogSchema = z.object({
  models: z.array(availableAgentModelSchema),
  refreshedAt: z.string().nullable(),
});
export type AgentModelCatalog = z.infer<typeof agentModelCatalogSchema>;

export const listAgentModelsResultSchema = agentModelCatalogSchema.extend({
  error: z.string().optional(),
  recoveryUrl: z.string().url().optional(),
  refreshedAt: z.string().nullable().optional(),
});
export type ListAgentModelsResult = z.infer<typeof listAgentModelsResultSchema>;

export const disconnectOpenAIResultSchema = z.object({
  ok: z.boolean(),
  revoked: z.boolean(),
});
export type DisconnectOpenAIResult = z.infer<
  typeof disconnectOpenAIResultSchema
>;
