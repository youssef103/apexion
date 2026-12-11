import * as z from "zod";
import {
  TEXT_AI_MAX_INPUT,
  TEXT_AI_MODES,
  TEXT_AI_PURPOSES,
} from "../text-ai";

export const improveTextSchema = z
  .object({
    text: z.string().trim().min(1).max(TEXT_AI_MAX_INPUT),
    format: z.enum(["plain", "html"]),
    mode: z.enum(TEXT_AI_MODES),
    purpose: z.enum(TEXT_AI_PURPOSES),
  })
  .strict();
export type ImproveTextInput = z.infer<typeof improveTextSchema>;

export const improveTextResultSchema = z
  .object({ text: z.string().max(TEXT_AI_MAX_INPUT * 3) })
  .strict();
export type ImproveTextResult = z.infer<typeof improveTextResultSchema>;
