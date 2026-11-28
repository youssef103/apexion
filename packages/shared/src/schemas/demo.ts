import * as z from "zod";

export const demoEventSchema = z.object({
  id: z.string().uuid(),
  label: z.string(),
  createdAt: z.string(),
});
export type DemoEvent = z.infer<typeof demoEventSchema>;

export const createDemoEventSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, { error: "Enter a label." })
    .max(80, { error: "Keep the label under 80 characters." }),
});
export type CreateDemoEventInput = z.infer<typeof createDemoEventSchema>;

// The sealed live query the dashboard subscribes with: a short-lived bearer
// capability minted by the server, per `@neon/realtime`'s SealedLiveQuery.
export const sealedLiveQuerySchema = z.object({
  capability: z.string(),
  queryFingerprint: z.string(),
  expiresAt: z.number(),
});
export type SealedLiveQueryPayload = z.infer<typeof sealedLiveQuerySchema>;

// What a live demo event row looks like in the browser: the Realtime client
// decodes a timestamptz to Date, unlike the JSON-safe API row above.
export type DemoEventRow = {
  id: string;
  label: string;
  createdAt: Date;
};
