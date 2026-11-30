import assert from "node:assert/strict";
import test, { mock } from "node:test";

const calls = {
  google: [] as Array<Record<string, unknown>>,
  openai: [] as Array<Record<string, unknown>>,
  neon: [] as Array<Record<string, unknown>>,
};

mock.module("@ai-sdk/google", {
  namedExports: {
    createGoogleGenerativeAI: (options: Record<string, unknown>) => {
      calls.google.push(options);
      return (id: string) => ({ provider: "gemini", id });
    },
  },
});
mock.module("@ai-sdk/openai", {
  namedExports: {
    createOpenAI: (options: Record<string, unknown>) => {
      calls.openai.push(options);
      return {
        chat: (id: string) => ({ provider: "openai-chat", id }),
        responses: (id: string) => ({ provider: "openai-responses", id }),
        embedding: (id: string) => ({ provider: "openai-embedding", id }),
      };
    },
  },
});
mock.module("@neon/ai-sdk-provider", {
  namedExports: {
    createNeon: (options: Record<string, unknown>) => {
      calls.neon.push(options);
      return (id: string) => ({ provider: "neon", id });
    },
  },
});
mock.module("@systemcraft/shared", {
  namedExports: {
    EMBEDDING_MODEL: "test-embedding-model",
    GEMINI_BASE_URL: "https://generativelanguage.googleapis.com/v1beta",
    OPENAI_BASE_URL: "https://api.openai.com/v1",
  },
});

const { embeddingModel, languageModel, reasoningOptions } =
  await import("./model-providers.ts");

test("provider selection and reasoning options preserve each current path", () => {
  const oldBaseUrl = process.env["NEON_AI_GATEWAY_BASE_URL"];
  const oldToken = process.env["NEON_AI_GATEWAY_TOKEN"];
  delete process.env["NEON_AI_GATEWAY_BASE_URL"];
  delete process.env["NEON_AI_GATEWAY_TOKEN"];

  try {
    assert.throws(
      () => languageModel({ id: "gateway-model", reasoningEffort: "none" }),
      /The Neon AI Gateway isn't configured/,
    );
    assert.throws(
      () =>
        languageModel({
          id: "gemini-model",
          reasoningEffort: "none",
          provider: "gemini",
        }),
      /A Google AI Studio API key is required/,
    );

    process.env["NEON_AI_GATEWAY_BASE_URL"] = "https://gateway.example/";
    process.env["NEON_AI_GATEWAY_TOKEN"] = "gateway-token";

    assert.deepEqual(
      languageModel({
        id: "gemini-model",
        reasoningEffort: "high",
        reasoningEfforts: ["low", "high"],
        provider: "gemini",
        baseUrl: "https://gemini.example/v1",
        apiKey: "gemini-key",
      }),
      { provider: "gemini", id: "gemini-model" },
    );
    assert.deepEqual(calls.google[0], {
      apiKey: "gemini-key",
      baseURL: "https://gemini.example/v1",
      fetch: calls.google[0]?.fetch,
    });
    assert.equal(typeof calls.google[0]?.fetch, "function");
    assert.deepEqual(
      languageModel({
        id: "gpt-plan",
        reasoningEffort: "medium",
        provider: "openai",
        authMethod: "chatgpt_plan",
        apiKey: "plan-token",
      }),
      { provider: "openai-responses", id: "gpt-plan" },
    );
    assert.equal(calls.openai[0]?.baseURL, "https://api.openai.com/v1");
    assert.equal(typeof calls.openai[0]?.fetch, "function");
    assert.deepEqual(
      languageModel({
        id: "gpt-api-key",
        reasoningEffort: "none",
        provider: "openai",
        baseUrl: "https://api.openai.com/v1",
        apiKey: "openai-key",
      }),
      { provider: "openai-chat", id: "gpt-api-key" },
    );
    assert.equal(calls.openai[1]?.baseURL, "https://api.openai.com/v1");
    assert.deepEqual(
      languageModel({
        id: "custom-model",
        reasoningEffort: "low",
        provider: "custom",
        baseUrl: "https://custom.example/v1/",
        apiKey: "custom-key",
      }),
      { provider: "openai-chat", id: "custom-model" },
    );
    assert.equal(calls.openai[2]?.baseURL, "https://custom.example/v1");
    assert.deepEqual(
      languageModel({ id: "gateway-model", reasoningEffort: "none" }),
      { provider: "neon", id: "gateway-model" },
    );
    assert.deepEqual(calls.neon[0], {
      baseURL: "https://gateway.example",
      apiKey: "gateway-token",
    });

    assert.deepEqual(
      reasoningOptions({
        id: "gemini-model",
        reasoningEffort: "high",
        reasoningEfforts: ["low", "high"],
        provider: "gemini",
      }),
      { google: { thinkingConfig: { thinkingLevel: "high" } } },
    );
    assert.deepEqual(
      reasoningOptions({
        id: "gemini-model",
        reasoningEffort: "high",
        reasoningEfforts: ["low"],
        provider: "gemini",
      }),
      {},
    );
    assert.deepEqual(
      reasoningOptions({
        id: "gpt-plan",
        reasoningEffort: "medium",
        provider: "openai",
        authMethod: "chatgpt_plan",
      }),
      {
        openai: {
          reasoningEffort: "medium",
          store: false,
          systemMessageMode: "developer",
        },
      },
    );
    assert.deepEqual(reasoningOptions({ id: "gpt", reasoningEffort: "low" }), {
      openai: { reasoningEffort: "low" },
    });
  } finally {
    if (oldBaseUrl === undefined)
      delete process.env["NEON_AI_GATEWAY_BASE_URL"];
    else process.env["NEON_AI_GATEWAY_BASE_URL"] = oldBaseUrl;
    if (oldToken === undefined) delete process.env["NEON_AI_GATEWAY_TOKEN"];
    else process.env["NEON_AI_GATEWAY_TOKEN"] = oldToken;
  }
});

test("web embedding provider uses the gateway OpenAI-compatible endpoint", () => {
  const oldBaseUrl = process.env["NEON_AI_GATEWAY_BASE_URL"];
  const oldToken = process.env["NEON_AI_GATEWAY_TOKEN"];
  process.env["NEON_AI_GATEWAY_BASE_URL"] = "https://gateway.example/";
  process.env["NEON_AI_GATEWAY_TOKEN"] = "gateway-token";

  try {
    assert.deepEqual(embeddingModel(), {
      provider: "openai-embedding",
      id: "test-embedding-model",
    });
    assert.equal(calls.openai[3]?.baseURL, "https://gateway.example/v1");
  } finally {
    if (oldBaseUrl === undefined)
      delete process.env["NEON_AI_GATEWAY_BASE_URL"];
    else process.env["NEON_AI_GATEWAY_BASE_URL"] = oldBaseUrl;
    if (oldToken === undefined) delete process.env["NEON_AI_GATEWAY_TOKEN"];
    else process.env["NEON_AI_GATEWAY_TOKEN"] = oldToken;
  }
});
