import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_LEAD_CAPTURE_SETTINGS,
  leadCaptureSettingsSchema,
  normalizeLeadCaptureSettings,
} from "../schemas/widget.ts";
import { leadCapturedPayloadSchema } from "../schemas/workflows.ts";

test("lead payload requires name and email, allows optional phone and company", () => {
  const valid = leadCapturedPayloadSchema.parse({
    name: "Ada Lovelace",
    email: "ada@example.com",
    phone: null,
    company: null,
  });
  assert.deepEqual(valid, {
    name: "Ada Lovelace",
    email: "ada@example.com",
    phone: null,
    company: null,
    conversationId: null,
  });
  const withExtras = leadCapturedPayloadSchema.parse({
    name: "  Grace Hopper  ",
    email: "GRACE@example.com",
    phone: "+1 (555) 123-4567",
    company: "  Analytical Engines  ",
  });
  assert.equal(withExtras.name, "Grace Hopper");
  assert.equal(withExtras.company, "Analytical Engines");
});

test("lead payload rejects invalid email, empty name and junk phone", () => {
  for (const input of [
    { name: "", email: "ada@example.com", phone: null, company: null },
    { name: "Ada", email: "not-an-email", phone: null, company: null },
    { name: "Ada", email: "ada@example.com", phone: "call me", company: null },
  ]) {
    assert.equal(leadCapturedPayloadSchema.safeParse(input).success, false);
  }
});

test("lead capture settings default off and normalize untrusted stored JSON", () => {
  assert.equal(DEFAULT_LEAD_CAPTURE_SETTINGS.enabled, false);
  assert.equal(
    leadCaptureSettingsSchema.safeParse(DEFAULT_LEAD_CAPTURE_SETTINGS).success,
    true,
  );
  assert.deepEqual(
    normalizeLeadCaptureSettings(null),
    DEFAULT_LEAD_CAPTURE_SETTINGS,
  );
  assert.deepEqual(
    normalizeLeadCaptureSettings({ enabled: "yes" }),
    DEFAULT_LEAD_CAPTURE_SETTINGS,
  );
  const enabled = normalizeLeadCaptureSettings({
    enabled: true,
    prompt: "Want a call?",
    labels: {
      name: "Full name",
      email: "Work email",
      phone: "Phone",
      company: "Company",
    },
  });
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.labels.name, "Full name");
});
