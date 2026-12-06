import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { mock } from "node:test";

registerHooks({ resolve(specifier, context, nextResolve) {
  try { return nextResolve(specifier, context); }
  catch (error) {
    if (specifier.startsWith(".") && !/\.(?:ts|js|json)$/i.test(specifier)) return nextResolve(`${specifier}.ts`, context);
    throw error;
  }
} });

const rows = new Map<string, unknown>();
const key = (workspace: string, provider: string) => `${workspace}:${provider}`;
type Plan = { text: string; values: unknown[] };
const raw = {
  sql: (parts: TemplateStringsArray, ...values: unknown[]) => ({
    returnsRow: () => ({ build: (): Plan => ({ text: parts.join("?"), values }) }),
  }),
};
const query = async ({ text, values }: Plan) => {
  if (text.includes("SELECT email_field_mappings")) {
    const [workspace, provider] = values as string[];
    const value = rows.get(key(workspace!, provider!));
    return value === undefined ? [] : [{ email_field_mappings: value }];
  }
  if (text.includes("UPDATE marketing_connector_credentials")) {
    const [value, workspace, provider] = values as string[];
    rows.set(key(workspace!, provider!), JSON.parse(value!));
    return [{ id: "credential" }];
  }
  throw new Error(`Unexpected SQL: ${text}`);
};
const db = {
  raw,
  runtime: () => ({ query }),
  transaction: async <T>(fn: (tx: { query: typeof query }) => Promise<T>) => fn({ query }),
  orm: { public: { MarketingConnectorCredential: { select: () => ({
    create: async () => { throw new Error("duplicate"); },
    where: (where: { workspaceId: string; provider: string }) => ({ update: async (data: Record<string, unknown>) => {
      if ("emailFieldMappings" in data) rows.set(key(where.workspaceId, where.provider), data.emailFieldMappings);
      return { id: "credential", provider: "brevo", kind: "email", accountLabel: null, createdAt: "now", updatedAt: "now" };
    } }),
  }) } } },
};
mock.module("../client.ts", { namedExports: { getDb: () => db } });
mock.module("../errors.ts", { namedExports: { isUniqueViolation: () => true } });
const credentials = await import("./credentials.ts");

test("empty database default reads as empty mappings while malformed stored data fails", async () => {
  rows.clear();
  rows.set(key("a", "brevo"), {});
  assert.deepEqual(await credentials.getEmailProviderMappings("a", "brevo"), []);
  rows.set(key("a", "brevo"), { version: 2, byAudience: {} });
  await assert.rejects(credentials.getEmailProviderMappings("a", "brevo"));
});

test("re-saving credential tokens preserves saved mappings", async () => {
  rows.clear();
  const mappings = [{ customFieldId: "11111111-1111-4111-8111-111111111111", providerFieldId: "FIRST" }];
  rows.set(key("a", "brevo"), {});
  await credentials.saveEmailProviderMappings("a", "brevo", undefined, mappings);
  await credentials.saveConnectorCredential("a", { provider: "brevo", kind: "email", encryptedTokens: "new", tokenIv: "iv", tokenTag: "tag" });
  assert.deepEqual(await credentials.getEmailProviderMappings("a", "brevo"), mappings);
});

test("mappings remain isolated by workspace, provider and Mailchimp audience", async () => {
  rows.clear();
  rows.set(key("a", "mailchimp"), {});
  rows.set(key("b", "mailchimp"), {});
  rows.set(key("a", "brevo"), {});
  const first = [{ customFieldId: "11111111-1111-4111-8111-111111111111", providerFieldId: "FIRST" }];
  const second = [{ customFieldId: "22222222-2222-4222-8222-222222222222", providerFieldId: "SECOND" }];
  await assert.rejects(credentials.saveEmailProviderMappings("a", "mailchimp", undefined, first));
  await credentials.saveEmailProviderMappings("a", "mailchimp", "list1", first);
  await credentials.saveEmailProviderMappings("a", "mailchimp", "list2", second);
  assert.deepEqual(await credentials.getEmailProviderMappings("a", "mailchimp", "list1"), first);
  assert.deepEqual(await credentials.getEmailProviderMappings("a", "mailchimp", "list2"), second);
  assert.deepEqual(await credentials.getEmailProviderMappings("b", "mailchimp", "list1"), []);
  assert.deepEqual(await credentials.getEmailProviderMappings("a", "brevo"), []);
  await assert.rejects(credentials.saveEmailProviderMappings("a", "brevo", undefined, [...first, ...first]));
});
