import type { UpdateVoiceAiConfigInput } from "@systemcraft/shared";
import * as z from "zod";

const actionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  trigger: z.string().min(1),
  enabled: z.boolean(),
});
const actionsSchema = z
  .object({
    items: z.array(actionSchema),
    spamGuard: z.boolean(),
    hangupPrompt: z.string(),
  })
  .partial();
const postCallSchema = z
  .object({
    summaryToNotes: z.boolean(),
    emailNotifications: z.boolean(),
    recipients: z.array(z.string()),
    workflowId: z.string(),
  })
  .partial();
const reportingSchema = z
  .object({ enabled: z.boolean(), email: z.string(), target: z.string() })
  .partial();
const importedSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().optional(),
  prompt: z.string().trim().min(1).max(8000),
  welcomeMessage: z.string().trim().min(1).max(2000),
  actions: actionsSchema.optional(),
  postCall: postCallSchema.optional(),
  reporting: reportingSchema.optional(),
});

const handoff = {
  id: "template-handoff",
  name: "Handoff",
  trigger: "The caller asks for a person or the knowledge base cannot answer",
  enabled: true,
};
const booking = {
  id: "template-booking",
  name: "Appointment booking",
  trigger: "The caller asks to book an appointment",
  enabled: true,
};

export type AgentTemplate = {
  id: string;
  name: string;
  description: string;
  prompt: string;
  welcomeMessage: string;
  actions?: z.infer<typeof actionsSchema>;
  postCall?: z.infer<typeof postCallSchema>;
  reporting?: z.infer<typeof reportingSchema>;
};

export const AGENT_TEMPLATES: readonly AgentTemplate[] = [
  {
    id: "support",
    name: "Customer support",
    description:
      "Resolve common questions from your knowledge base and hand off when unsure.",
    prompt:
      "You are a calm customer support agent. Answer only from the connected knowledge base, ask one short clarifying question when needed, and hand off instead of guessing.",
    welcomeMessage: "Thanks for calling. How can I help you today?",
    actions: { items: [handoff] },
    postCall: { summaryToNotes: true },
  },
  {
    id: "sales",
    name: "Sales qualification",
    description:
      "Qualify interest, answer product questions and route ready buyers to your team.",
    prompt:
      "You are a helpful sales qualification agent. Use only the connected knowledge base for product facts, learn the visitor's goal, and hand off qualified buyers to the team without making promises.",
    welcomeMessage: "Welcome. What are you hoping to accomplish?",
    actions: { items: [handoff, booking] },
    postCall: { summaryToNotes: true },
  },
  {
    id: "appointments",
    name: "Appointment booking",
    description:
      "Answer service questions and help callers find the right booking path.",
    prompt:
      "You are an appointment booking agent. Explain services from the connected knowledge base, collect the caller's intent, and use booking actions only when the caller clearly wants an appointment.",
    welcomeMessage:
      "Hi, I can help you find the right appointment. What do you need?",
    actions: { items: [handoff, booking] },
    postCall: { summaryToNotes: true },
  },
];

export function mergeVoiceTemplate(
  current: UpdateVoiceAiConfigInput,
  template: AgentTemplate,
): UpdateVoiceAiConfigInput {
  const { items, ...actionSettings } = template.actions ?? {};
  const currentItems = z.array(z.unknown()).safeParse(current.actions.items);
  const additions = items?.filter(
    (item) =>
      !(currentItems.data ?? []).some((existing) => {
        const parsed = actionSchema.safeParse(existing);
        return parsed.success && parsed.data.id === item.id;
      }),
  );
  return {
    ...current,
    prompt: template.prompt,
    welcomeMessage: template.welcomeMessage,
    actions: {
      ...current.actions,
      ...actionSettings,
      ...(additions?.length
        ? { items: [...(currentItems.data ?? []), ...additions] }
        : {}),
    },
    postCall: { ...current.postCall, ...template.postCall },
    reporting: { ...current.reporting, ...template.reporting },
  };
}

export function parseImportedAgentTemplate(
  value: unknown,
): AgentTemplate | null {
  const parsed = importedSchema.safeParse(value);
  if (!parsed.success) return null;
  return {
    ...parsed.data,
    id: `imported-${crypto.randomUUID()}`,
    description: parsed.data.description ?? "",
  };
}
