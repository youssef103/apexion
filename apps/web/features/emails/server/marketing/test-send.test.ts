import assert from "node:assert/strict";
import test from "node:test";
import { fakeEmailConnector } from "@/lib/marketing/connectors/fake";
import type {
  EmailProviderConnector,
  SendTestEmailInput,
} from "../connectors/email/types";
import { isMutatingProcedure } from "@/platform/mcp/write-classifier";
import {
  TEST_SEND_LIMITS,
  sendTestEmail,
  testSubject,
  type TestSendDeps,
} from "./test-send.ts";

const ACCOUNT = "Owner@Example.com";

function memoryLimiter() {
  const counts = new Map<string, number>();
  const keys: string[] = [];
  return {
    keys,
    check: async (input: { key: string; limit: number; windowMs: number }) => {
      keys.push(input.key);
      const next = (counts.get(input.key) ?? 0) + 1;
      counts.set(input.key, next);
      return {
        allowed: next <= input.limit,
        retryAfterMs: next <= input.limit ? 0 : 90_000,
      };
    },
  };
}

function recordingConnector(overrides: Partial<EmailProviderConnector> = {}): {
  connector: EmailProviderConnector;
  sent: SendTestEmailInput[];
} {
  const sent: SendTestEmailInput[] = [];
  return {
    sent,
    connector: {
      ...fakeEmailConnector,
      simulated: false,
      async sendTest(input) {
        sent.push(input);
        return { simulated: false, status: "sent", raw: {} };
      },
      ...overrides,
    },
  };
}

function deps(
  connector: EmailProviderConnector,
  limiter = memoryLimiter(),
  workspaceId = "ws-1",
): TestSendDeps & { limiter: ReturnType<typeof memoryLimiter> } {
  return {
    workspaceId,
    accountEmail: ACCOUNT,
    checkLimit: limiter.check,
    hashKey: (value) => `h(${value})`,
    getConnector: async () => connector,
    limiter,
  };
}

const input = {
  provider: "brevo" as const,
  to: "owner@example.com",
  subject: "Spring sale",
  html: "<p>Hello {{first_name}}</p>",
  text: null,
};

test("sends one [Test] message to the account address with no contact data", async () => {
  const { connector, sent } = recordingConnector();
  const result = await sendTestEmail(deps(connector), input);
  assert.deepEqual(result, { status: "sent" });
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.keys(sent[0]!).sort(), [
    "html",
    "subject",
    "text",
    "to",
  ]);
  assert.equal(sent[0]!.subject, "[Test] Spring sale");
  assert.equal(sent[0]!.to, "owner@example.com");
  assert.equal(sent[0]!.html, input.html);
});

test("subject prefix is added once and control characters are removed", () => {
  assert.equal(testSubject("[Test] Hi"), "[Test] Hi");
  assert.equal(testSubject("[test] Hi"), "[test] Hi");
  assert.equal(testSubject("Hi\r\nBcc: x@y.z"), "[Test] Hi Bcc: x@y.z");
});

test("any address other than the signed-in account is refused before limits or provider", async () => {
  const { connector, sent } = recordingConnector();
  const d = deps(connector);
  const result = await sendTestEmail(d, { ...input, to: "victim@other.com" });
  assert.deepEqual(result, { status: "recipient_not_allowed" });
  assert.equal(sent.length, 0);
  assert.equal(d.limiter.keys.length, 0);
});

test("recipient matching ignores case and surrounding whitespace", async () => {
  const { connector, sent } = recordingConnector();
  const result = await sendTestEmail(deps(connector), {
    ...input,
    to: " OWNER@example.com ",
  });
  assert.equal(result.status, "sent");
  assert.equal(sent[0]!.to, "owner@example.com");
});

test("the per-workspace window blocks the next send and never reaches the provider", async () => {
  const { connector, sent } = recordingConnector();
  const limiter = memoryLimiter();
  // The recipient window (5) is below the workspace window (10), so give every
  // call its own recipient bucket to exercise the workspace window alone.
  const d = deps(connector, limiter);
  d.hashKey = (() => {
    let n = 0;
    return () => `r${n++}`;
  })();
  for (let i = 0; i < TEST_SEND_LIMITS.workspace.limit; i += 1) {
    assert.equal((await sendTestEmail(d, input)).status, "sent");
  }
  const blocked = await sendTestEmail(d, input);
  assert.deepEqual(blocked, { status: "rate_limited", retryAfterSeconds: 90 });
  assert.equal(sent.length, TEST_SEND_LIMITS.workspace.limit);
});

test("the per-recipient window blocks across workspaces", async () => {
  const { connector, sent } = recordingConnector();
  const limiter = memoryLimiter();
  for (let i = 0; i < TEST_SEND_LIMITS.recipient.limit; i += 1) {
    const result = await sendTestEmail(
      deps(connector, limiter, `ws-${i}`),
      input,
    );
    assert.equal(result.status, "sent");
  }
  const blocked = await sendTestEmail(deps(connector, limiter, "ws-x"), input);
  assert.equal(blocked.status, "rate_limited");
  assert.equal(sent.length, TEST_SEND_LIMITS.recipient.limit);
});

test("the fake connector reports simulated and never claims delivery", async () => {
  const result = await sendTestEmail(deps(fakeEmailConnector), input);
  assert.deepEqual(result, { status: "simulated" });
});

test("providers without a single send map to unsupported with their reason", async () => {
  const { connector } = recordingConnector({
    async sendTest() {
      return {
        simulated: false,
        status: "unsupported",
        reason: "Only saved templates.",
        raw: {},
      };
    },
  });
  assert.deepEqual(await sendTestEmail(deps(connector), input), {
    status: "unsupported",
    message: "Only saved templates.",
  });
});

test("provider errors become a failed result with a bounded message", async () => {
  const { connector } = recordingConnector({
    async sendTest() {
      throw new Error("Brevo request failed (400): " + "x".repeat(900));
    },
  });
  const result = await sendTestEmail(deps(connector), input);
  assert.equal(result.status, "failed");
  assert.ok((result.message ?? "").length <= 500);
  assert.ok(!(result.message ?? "").includes("Brevo"));
  const resolveFailure = await sendTestEmail(
    { ...deps(connector), getConnector: async () => Promise.reject("boom") },
    input,
  );
  assert.deepEqual(resolveFailure, {
    status: "failed",
    message:
      "The test email could not be sent. Check the provider connection and try again.",
  });
});

test("sendTest is classified as a write so the capability gate applies", () => {
  assert.equal(isMutatingProcedure("sendTest"), true);
});

test("merge fields are resolved against the sample contact, escaped, and recipient limits still apply", async () => {
  const { connector, sent } = recordingConnector();
  const asked: (string | undefined)[] = [];
  const result = await sendTestEmail(
    {
      ...deps(connector),
      loadMergeContext: async (sampleContactId) => {
        asked.push(sampleContactId);
        return {
          contact: {
            name: "Zoë <script>",
            emails: [{ value: "z@example.com" }],
          },
          customValues: [{ key: "brand", value: "Acme & Co" }],
        };
      },
    },
    {
      ...input,
      subject: "Hi {{contact.first_name}}\r\nBcc: x@y.z",
      html: '<p>{{contact.full_name}} {{custom_values.brand}} {{contact.nick}}</p><a href="https://x.com/?e={{contact.email}}">x</a>',
      text: "Hi {{contact.first_name | there}}",
      sampleContactId: "11111111-1111-4111-8111-111111111111",
    },
  );
  assert.equal(result.status, "sent");
  assert.deepEqual(asked, ["11111111-1111-4111-8111-111111111111"]);
  assert.equal(
    sent[0]!.subject,
    "[Test] Hi Zoë\r\nBcc: x@y.z".replace("\r\n", " "),
  );
  assert.equal(
    sent[0]!.html,
    '<p>Zoë &lt;script&gt; Acme &amp; Co {{contact.nick}}</p><a href="https://x.com/?e=z%40example.com">x</a>',
  );
  assert.equal(sent[0]!.text, "Hi Zoë");
  assert.equal(sent[0]!.to, "owner@example.com");
});

test("a refused recipient never loads merge data", async () => {
  const { connector } = recordingConnector();
  let loaded = false;
  const result = await sendTestEmail(
    {
      ...deps(connector),
      loadMergeContext: async () => {
        loaded = true;
        return {};
      },
    },
    { ...input, to: "victim@other.com" },
  );
  assert.equal(result.status, "recipient_not_allowed");
  assert.equal(loaded, false);
});

test("without a loader a generic sample contact fills the tokens", async () => {
  const { connector, sent } = recordingConnector();
  await sendTestEmail(deps(connector), {
    ...input,
    html: "<p>Hello {{contact.first_name}}</p>",
  });
  assert.equal(sent[0]!.html, "<p>Hello Alex</p>");
});
