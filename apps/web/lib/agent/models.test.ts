import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("ChatGPT plan credentials are only selected for the official API", () => {
  const source = readFileSync(new URL("./models.ts", import.meta.url), "utf8");
  assert.match(
    source,
    /config\.provider === "openai"\s*&&\s*\(config\.baseUrl \|\| OPENAI_BASE_URL\) === OPENAI_BASE_URL\s*&&\s*hasOpenAITokens\(config\)/,
  );
  const plan = source.slice(
    source.indexOf('spec.authMethod === "chatgpt_plan"'),
    source.indexOf("if (spec.baseUrl && spec.apiKey)"),
  );
  assert.match(plan, /baseURL: OPENAI_BASE_URL/);
  assert.match(plan, /redirect: "error"/);
});
