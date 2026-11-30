import assert from "node:assert/strict";
import test, { mock } from "node:test";

const calls = {
  neon: [] as Array<Record<string, unknown>>,
  openai: [] as Array<Record<string, unknown>>,
  embeddedModels: [] as string[],
  queryValues: [] as string[],
  passageBatches: [] as string[][],
};
let queryEmbedding = [1, 2, 3];

mock.module("@ai-sdk/openai", {
  namedExports: {
    createOpenAI: (options: Record<string, unknown>) => {
      calls.openai.push(options);
      return {
        embedding: (model: string) => {
          calls.embeddedModels.push(model);
          return { model };
        },
      };
    },
  },
});
mock.module("@neon/ai-sdk-provider", {
  namedExports: {
    createNeon: (options: Record<string, unknown>) => {
      calls.neon.push(options);
      return () => ({ provider: "neon-test-model" });
    },
  },
});
mock.module("ai", {
  namedExports: {
    embed: async (input: { value: string }) => {
      calls.queryValues.push(input.value);
      return { embedding: queryEmbedding };
    },
    embedMany: async (input: { values: string[] }) => {
      calls.passageBatches.push(input.values);
      return {
        embeddings: input.values.map((_, index) => [index + 1, 2, 3]),
      };
    },
  },
});
mock.module("@systemcraft/shared", {
  namedExports: {
    EMBEDDING_DIMENSIONS: 3,
    EMBEDDING_MODEL: "test-embedding-model",
    embeddingQuery: (value: string) => `query:${value}`,
  },
});
const { embedPassages, embedQuery, neon } = await import("./ai.ts");

test("Functions AI providers share normalized gateway config and cache instances", async () => {
  const oldBaseUrl = process.env["NEON_AI_GATEWAY_BASE_URL"];
  const oldToken = process.env["NEON_AI_GATEWAY_TOKEN"];
  process.env["NEON_AI_GATEWAY_BASE_URL"] = "https://gateway.example/";
  process.env["NEON_AI_GATEWAY_TOKEN"] = "gateway-token";

  try {
    const firstNeon = neon();
    assert.equal(neon(), firstNeon);
    assert.deepEqual(calls.neon[0], {
      baseURL: "https://gateway.example",
      apiKey: "gateway-token",
    });

    assert.deepEqual(await embedQuery("support question"), [1, 2, 3]);
    assert.deepEqual(calls.queryValues, ["query:support question"]);
    assert.deepEqual(await embedPassages(["one", "two"]), [
      [1, 2, 3],
      [2, 2, 3],
    ]);
    assert.equal(calls.openai.length, 1);
    assert.equal(calls.openai[0]?.baseURL, "https://gateway.example/v1");
    assert.deepEqual(calls.embeddedModels, [
      "test-embedding-model",
      "test-embedding-model",
    ]);
  } finally {
    if (oldBaseUrl === undefined)
      delete process.env["NEON_AI_GATEWAY_BASE_URL"];
    else process.env["NEON_AI_GATEWAY_BASE_URL"] = oldBaseUrl;
    if (oldToken === undefined) delete process.env["NEON_AI_GATEWAY_TOKEN"];
    else process.env["NEON_AI_GATEWAY_TOKEN"] = oldToken;
  }
});

test("Functions AI rejects an embedding with the wrong dimension", async () => {
  queryEmbedding = [1, 2];
  await assert.rejects(embedQuery("bad embedding"), /expected 3/);
  queryEmbedding = [1, 2, 3];
});
