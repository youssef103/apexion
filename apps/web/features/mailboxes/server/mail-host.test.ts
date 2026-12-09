import assert from "node:assert/strict";
import test from "node:test";
import {
  assertMailPort,
  describeMailError,
  isConnectFailure,
  MailboxConnectError,
  resolveMailHost,
} from "./mail-host.ts";

const resolver =
  (answers: Record<string, string[]>) => async (host: string) => {
    const found = answers[host];
    if (!found) throw new Error("ENOTFOUND");
    return found;
  };

test("a public mail server resolves to its address, keeping the name for TLS", async () => {
  const target = await resolveMailHost(
    "Mail.Example.COM.",
    resolver({ "mail.example.com": ["93.184.216.34"] }),
  );
  assert.deepEqual(target, {
    address: "93.184.216.34",
    addresses: ["93.184.216.34"],
    servername: "mail.example.com",
  });
});

test("an IPv4 address is tried first even when DNS lists IPv6 first", async () => {
  const target = await resolveMailHost(
    "imap.mail.example.com",
    resolver({
      "imap.mail.example.com": [
        "2001:4998:24:120d::1:0",
        "2001:4998:24:120d::1:1",
        "87.248.103.8",
        "87.248.103.9",
      ],
    }),
  );
  assert.deepEqual(target, {
    address: "87.248.103.8",
    addresses: ["87.248.103.8", "2001:4998:24:120d::1:0"],
    servername: "imap.mail.example.com",
  });
});

test("an IPv6-only host is still reachable", async () => {
  const target = await resolveMailHost(
    "mail.example.com",
    resolver({ "mail.example.com": ["2001:4998:24:120d::1:0"] }),
  );
  assert.deepEqual(target.addresses, ["2001:4998:24:120d::1:0"]);
});

test("only failures before the server answered move on to the next address", () => {
  const withCode = (code: string, extra: object = {}) =>
    Object.assign(new Error("failed"), { code }, extra);
  // imapflow passes the socket error through.
  assert.equal(isConnectFailure(withCode("ENETUNREACH")), true);
  assert.equal(isConnectFailure(withCode("ECONNREFUSED")), true);
  assert.equal(isConnectFailure(withCode("CONNECT_TIMEOUT")), true);
  // nodemailer wraps it and keeps the system code.
  assert.equal(
    isConnectFailure(withCode("ESOCKET", { originalCode: "EHOSTUNREACH" })),
    true,
  );
  assert.equal(
    isConnectFailure(withCode("ETIMEDOUT", { timeoutType: "CONNECT_TIMEOUT" })),
    true,
  );
  // Once the server answered, trying elsewhere could send twice.
  assert.equal(
    isConnectFailure(withCode("ETIMEDOUT", { timeoutType: "SOCKET_TIMEOUT" })),
    false,
  );
  assert.equal(isConnectFailure(withCode("EAUTH")), false);
  assert.equal(isConnectFailure(withCode("ETLS")), false);
  assert.equal(isConnectFailure(null), false);
});

test("mail errors are logged as codes and a short message only", () => {
  const error = Object.assign(new Error("Invalid login:\n535 bad"), {
    code: "EAUTH",
    responseCode: 535,
    command: "AUTH PLAIN",
    auth: { user: "a@example.com", pass: "secret" },
  });
  const line = describeMailError(error);
  assert.match(line, /code=EAUTH/);
  assert.match(line, /responseCode=535/);
  assert.doesNotMatch(line, /secret/);
});

test("private, loopback and metadata addresses are refused", async () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.5",
    "169.254.169.254",
    "::1",
    "192.168.1.1",
  ]) {
    await assert.rejects(
      resolveMailHost(
        "mail.example.com",
        resolver({ "mail.example.com": [address] }),
      ),
      (error: unknown) =>
        error instanceof MailboxConnectError && error.reason === "blocked_host",
      address,
    );
  }
  await assert.rejects(resolveMailHost("127.0.0.1"), MailboxConnectError);
});

test("one private record among public ones is still refused (rebinding)", async () => {
  await assert.rejects(
    resolveMailHost(
      "mail.example.com",
      resolver({ "mail.example.com": ["93.184.216.34", "10.1.2.3"] }),
    ),
    (error: unknown) =>
      error instanceof MailboxConnectError && error.reason === "blocked_host",
  );
});

test("unknown or malformed hosts are unreachable, not blocked", async () => {
  await assert.rejects(
    resolveMailHost("missing.example.com", resolver({})),
    (error: unknown) =>
      error instanceof MailboxConnectError && error.reason === "unreachable",
  );
  await assert.rejects(
    resolveMailHost("not a host", resolver({})),
    (error: unknown) =>
      error instanceof MailboxConnectError && error.reason === "unreachable",
  );
});

test("only standard mail ports are allowed", () => {
  assert.doesNotThrow(() => assertMailPort("imap", 993));
  assert.doesNotThrow(() => assertMailPort("smtp", 587));
  assert.throws(() => assertMailPort("imap", 22), MailboxConnectError);
  assert.throws(() => assertMailPort("smtp", 6379), MailboxConnectError);
});
