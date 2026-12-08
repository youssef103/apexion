import assert from "node:assert/strict";
import { test } from "node:test";

const WORKSPACE = "ws-1";

async function policy(
  t: import("node:test").TestContext,
  widget: { workspaceId: string; allowedDomains: string[] } | null,
  domains: { host: string; verifiedAt: unknown }[] = [],
) {
  t.mock.module("@systemcraft/db", {
    namedExports: {
      getPublicCalendarWidget: async () => widget,
      listSiteDomains: async () => domains,
    },
  });
  const previous = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
  t.after(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = previous;
  });
  const { calendarWidgetContentSecurityPolicy } = await import(
    `./frame-csp.ts?${Math.random()}`
  );
  return calendarWidgetContentSecurityPolicy({
    widgetId: "w",
    nonce: "n0nce",
    development: false,
  }) as Promise<string>;
}

test("an unknown widget cannot be framed anywhere", async (t) => {
  assert.match(await policy(t, null), /frame-ancestors 'none'/);
});

test("a widget is framable on its allowed domains, verified Sites and the app", async (t) => {
  const csp = await policy(
    t,
    { workspaceId: WORKSPACE, allowedDomains: ["shop.example"] },
    [
      { host: "book.site.example", verifiedAt: new Date() },
      { host: "draft.site.example", verifiedAt: null },
    ],
  );
  const ancestors = /frame-ancestors ([^;]*)/.exec(csp)?.[1] ?? "";
  assert.match(ancestors, /shop\.example/);
  assert.match(ancestors, /book\.site\.example/);
  assert.match(ancestors, /app\.example\.com/);
  assert.doesNotMatch(ancestors, /draft\.site\.example/);
  assert.doesNotMatch(ancestors, /(^|\s)\*(\s|$)/);
});

test("a widget with no domains is framable only by verified Sites and the app", async (t) => {
  const csp = await policy(t, {
    workspaceId: WORKSPACE,
    allowedDomains: [],
  });
  const ancestors = /frame-ancestors ([^;]*)/.exec(csp)?.[1] ?? "";
  assert.match(ancestors, /app\.example\.com/);
  assert.doesNotMatch(ancestors, /shop\.example/);
});
