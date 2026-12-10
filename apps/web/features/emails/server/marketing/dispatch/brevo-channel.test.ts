import assert from "node:assert/strict";
import test from "node:test";
import { createBrevoRecipientChannel } from "../provider-capabilities.ts";

/** A fetch that answers from a script and records every request; nothing leaves the process. */
function scriptedFetch(answer: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; body: unknown }[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
    return answer(url, init ?? {});
  }) as typeof fetch;
  return { fn, calls };
}

const message = {
  to: "a@example.com",
  subject: "Hi",
  html: "<p>Hi</p>",
  text: "Hi",
  tag: "apx:c1:A",
  idempotencyKey: "email-dispatch:s1",
  senderName: "News",
  senderEmail: "news@example.com",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

test("Brevo send outcomes are classified so the ledger never re-sends", async () => {
  const cases: [number | "throw", string][] = [
    [201, "sent"],
    [429, "deferred"],
    [400, "failed"],
    [401, "down"],
    [503, "unknown"],
    ["throw", "unknown"],
  ];
  for (const [status, expected] of cases) {
    const { fn, calls } = scriptedFetch(() => {
      if (status === "throw") throw new Error("socket hang up");
      return json(status, status === 201 ? { messageId: "<m1>" } : { message: "nope" });
    });
    const channel = createBrevoRecipientChannel({ accessToken: "key" }, { fetch: fn });
    const result = await channel.send(message);
    assert.equal(result.status, expected, `HTTP ${status}`);
    const body = calls[0]?.body as Record<string, unknown>;
    assert.deepEqual(body["tags"], ["apx:c1:A"]);
    assert.deepEqual(body["to"], [{ email: "a@example.com" }]);
    assert.deepEqual(body["sender"], { name: "News", email: "news@example.com" });
  }
});

test("Brevo daily credits come from the account plan and count down", async () => {
  const { fn } = scriptedFetch((url) =>
    url.endsWith("/account")
      ? json(200, { plan: [{ type: "free", creditsType: "sendLimit", credits: 2 }] })
      : json(201, { messageId: "<m>" }),
  );
  const channel = createBrevoRecipientChannel({ accessToken: "key" }, { fetch: fn });
  assert.equal(await channel.remaining(), 2);
  await channel.send(message);
  assert.equal(await channel.remaining(), 1);
  const failing = createBrevoRecipientChannel(
    { accessToken: "key" },
    { fetch: scriptedFetch(() => json(500, {})).fn },
  );
  // Unknown limit: send nothing rather than overrun it.
  assert.equal(await failing.remaining(), 0);
});

test("Brevo variant stats and opens are read per tag", async () => {
  const { fn, calls } = scriptedFetch((url) => {
    if (url.includes("aggregatedReport")) {
      return json(200, url.includes("%3AA") ? { delivered: 10, uniqueOpens: 4, uniqueClicks: 2 } : { requests: 8, uniqueOpens: 1, uniqueClicks: 3 });
    }
    const offset = Number(new URL(url).searchParams.get("offset"));
    const events = offset === 0 ? Array.from({ length: 2500 }, (_, i) => ({ email: `U${i}@Example.com` })) : [{ email: "last@example.com" }];
    return json(200, { events });
  });
  const channel = createBrevoRecipientChannel({ accessToken: "key" }, { fetch: fn });
  const stats = await channel.variantStats(["apx:c1:A", "apx:c1:B"], 3);
  assert.deepEqual(stats.get("apx:c1:A"), { sent: 10, opens: 4, clicks: 2 });
  assert.deepEqual(stats.get("apx:c1:B"), { sent: 8, opens: 1, clicks: 3 });
  const opened = await channel.openedEmails("apx:c1", 5);
  assert.equal(opened.size, 2501);
  assert.ok(opened.has("u0@example.com"));
  assert.ok(calls.some((c) => c.url.includes("event=opened") && c.url.includes("offset=2500")));
});
