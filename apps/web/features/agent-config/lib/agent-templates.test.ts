import assert from "node:assert/strict";
import test from "node:test";
import {
  AGENT_TEMPLATES,
  mergeVoiceTemplate,
  parseImportedAgentTemplate,
} from "./agent-templates.ts";

test("agent templates provide editable support, sales and appointment presets", () => {
  assert.deepEqual(
    AGENT_TEMPLATES.map((template) => template.id),
    ["support", "sales", "appointments"],
  );
  for (const template of AGENT_TEMPLATES) {
    assert.ok(template.name);
    assert.ok(template.description);
    assert.ok(template.prompt);
    assert.ok(template.welcomeMessage);
  }
});

test("merging a template preserves the selected voice configuration", () => {
  const current = {
    agentName: "Existing agent",
    voiceProvider: "elevenlabs" as const,
    voiceId: "jessica",
    voiceModel: "auto",
    model: "gpt-5-1",
    languages: ["English"],
    timezone: "UTC",
    prompt: "old prompt",
    welcomeMessage: "old welcome",
    whoSpeaksFirst: "ai" as const,
    pauseBeforeSpeakingSeconds: 2,
    knowledgeBaseId: null,
    actions: {
      spamGuard: true,
      items: [
        { id: "custom", name: "Custom", trigger: "When asked", enabled: true },
      ],
    },
    postCall: { workflowId: "existing-workflow", recipients: ["owner"] },
    reporting: { enabled: true, email: "owner@example.com" },
    outbound: {},
    advanced: {},
  };

  const merged = mergeVoiceTemplate(current, AGENT_TEMPLATES[0]);

  assert.equal(merged.prompt, AGENT_TEMPLATES[0].prompt);
  assert.equal(merged.welcomeMessage, AGENT_TEMPLATES[0].welcomeMessage);
  assert.equal(merged.voiceId, "jessica");
  assert.equal(merged.pauseBeforeSpeakingSeconds, 2);
  assert.deepEqual(merged.actions, {
    spamGuard: true,
    items: [
      ...current.actions.items,
      ...(AGENT_TEMPLATES[0].actions?.items ?? []),
    ],
  });
  assert.equal(merged.postCall.workflowId, "existing-workflow");
  assert.deepEqual(merged.postCall.recipients, ["owner"]);
  assert.equal(merged.reporting.email, "owner@example.com");
  assert.deepEqual(mergeVoiceTemplate(merged, AGENT_TEMPLATES[0]), merged);
});

test("imported templates require grounded instructions and a welcome message", () => {
  const imported = parseImportedAgentTemplate({
    name: "Imported concierge",
    description: "A custom imported agent.",
    prompt: "Use the knowledge base and hand off when unsure.",
    welcomeMessage: "How can I help?",
    actions: { spamGuard: true },
  });

  assert.equal(imported?.name, "Imported concierge");
  assert.deepEqual(imported?.actions, { spamGuard: true });
  assert.equal(
    parseImportedAgentTemplate({ ...imported, actions: { items: [false] } }),
    null,
  );
  assert.equal(parseImportedAgentTemplate({ name: "Missing prompt" }), null);
});
