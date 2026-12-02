import { findMembershipByUserId, searchChunks } from "@systemcraft/db";
import {
  AGENT_MODELS,
  RETRIEVAL_CONTEXT_SIMILARITY,
  RETRIEVAL_MIN_SIMILARITY,
  RETRIEVAL_TOP_K,
} from "@systemcraft/shared";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { stepCountIs, streamText, tool } from "ai";
import { z } from "zod";

import { embedQuery, neon } from "./ai";
import { requireEnv } from "./env";

const jwks = createRemoteJWKSet(new URL(requireEnv("NEON_AUTH_JWKS_URL")));
const issuer = new URL(requireEnv("NEON_AUTH_BASE_URL")).origin;

const requestSchema = z.object({
  question: z.string().trim().min(1).max(2000),
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type",
};

function json(body: Record<string, unknown>, status: number): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

async function authenticatedUserId(request: Request): Promise<string | null> {
  const header = request.headers.get("authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) return null;
  try {
    const { payload } = await jwtVerify(header.slice(7), jwks, { issuer });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

const agent = {
  async fetch(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405);
    }

    const userId = await authenticatedUserId(request);
    if (!userId) return json({ error: "unauthorized" }, 401);

    const parsed = requestSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) return json({ error: "invalid_body" }, 400);

    // workspaceId comes from the verified user, never from the request.
    const membership = await findMembershipByUserId(userId);
    if (!membership) return json({ error: "workspace_required" }, 403);
    const workspaceId = membership.workspace.id;

    const result = streamText({
      model: neon()(AGENT_MODELS.answer.id),
      system:
        "You are a customer support agent. Always call searchKnowledge before answering. Answer only from the passages it returns. If it returns no passages, say you don't have enough information in the knowledge base. Never answer from general knowledge.",
      prompt: parsed.data.question,
      tools: {
        searchKnowledge: tool({
          description:
            "Search this workspace's knowledge base for passages that answer a support question.",
          inputSchema: z.object({ question: z.string().min(1) }),
          execute: async ({ question }) => {
            const vector = await embedQuery(question);
            const chunks = await searchChunks(
              workspaceId,
              vector,
              RETRIEVAL_TOP_K,
            );
            const best = chunks[0]?.score ?? 0;
            if (best < RETRIEVAL_MIN_SIMILARITY) return { passages: [] };
            return {
              passages: chunks
                .filter((chunk) => chunk.score >= RETRIEVAL_CONTEXT_SIMILARITY)
                .map((chunk) => ({
                  source: chunk.sourceName,
                  text: chunk.content,
                })),
            };
          },
        }),
      },
      stopWhen: stepCountIs(3),
      maxRetries: 1,
      onError(error) {
        console.error("[agent] stream error", error);
      },
    });

    return result.toTextStreamResponse({ headers: corsHeaders });
  },
};

export default agent;
