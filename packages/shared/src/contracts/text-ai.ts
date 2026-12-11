import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { ownerErrors } from "../errors";
import {
  improveTextResultSchema,
  improveTextSchema,
} from "../schemas/text-ai";

/** One AI text helper shared by every text box (chat, email, marketing...). */
export const textAiContract = {
  textAi: {
    improve: oc
      .errors(ownerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/text-ai/improve",
          summary: "Improve or draft text with AI",
          tags: ["Text AI"],
        }),
      )
      .input(improveTextSchema)
      .output(improveTextResultSchema),
  },
};
