import "server-only";
import net from "node:net";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import type { MailboxFolder, MailServerEndpoint } from "@systemcraft/shared";
import {
  assertMailPort,
  describeMailError,
  isConnectFailure,
  MailboxConnectError,
  resolveMailHost,
} from "../mail-host";
import {
  composeRawEmail,
  envelopeRecipients,
  newMessageId,
  parseRawEmail,
  type OutgoingEmail,
} from "../mime";
import {
  MailboxProviderError,
  numberState,
  stringState,
  type FetchedEmail,
  type JsonState,
  type MailboxAdapter,
  type ProviderContext,
  type SyncResult,
} from "./types";

const TIMEOUT_MS = 20_000;
/**
 * Connect timeout per address when a host has two (IPv4 and IPv6), so trying
 * both stays within the old single-address budget.
 */
const FAILOVER_CONNECT_TIMEOUT_MS = 10_000;

function connectTimeout(addresses: readonly string[]): number {
  return addresses.length > 1 ? FAILOVER_CONNECT_TIMEOUT_MS : TIMEOUT_MS;
}
const MAX_PER_SYNC = 25;

/**
 * How a mailbox signs in: a password (IMAP accounts, often an app password)
 * or an OAuth access token sent with XOAUTH2 (Yahoo).
 */
export type MailLogin =
  | { username: string; password: string }
  | { username: string; accessToken: string };

// imapflow reads these at runtime but its published types leave them out.
type ImapOptions = NonNullable<ConstructorParameters<typeof ImapFlow>[0]> & {
  doSTARTTLS?: boolean;
  connectionTimeout?: number;
  greetingTimeout?: number;
  socketTimeout?: number;
};

function imapAuth(login: MailLogin): ImapOptions["auth"] {
  return "accessToken" in login
    ? { user: login.username, accessToken: login.accessToken }
    : { user: login.username, pass: login.password };
}

function smtpAuth(login: MailLogin) {
  return "accessToken" in login
    ? {
        type: "OAuth2" as const,
        user: login.username,
        accessToken: login.accessToken,
      }
    : { user: login.username, pass: login.password };
}

/**
 * IMAP response codes (RFC 5530) that refuse a login only for now: the
 * server is down, busy or over a limit. Not a reason to ask for a reconnect.
 */
const TRANSIENT_IMAP_CODES = new Set([
  "UNAVAILABLE",
  "LIMIT",
  "INUSE",
  "SERVERBUG",
]);

/**
 * True when the server turned the credentials down, so the owner must sign
 * in again. A login refused "for now" (IMAP [UNAVAILABLE], SMTP 4xx) is not.
 */
export function isAuthFailure(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("authenticationFailed" in error && error.authenticationFailed === true) {
    const serverCode =
      "serverResponseCode" in error
        ? String(error.serverResponseCode).toUpperCase()
        : "";
    return !TRANSIENT_IMAP_CODES.has(serverCode);
  }
  const responseCode =
    "responseCode" in error ? Number(error.responseCode) : Number.NaN;
  // nodemailer: EAUTH. A 4xx reply to AUTH (e.g. 454) means try again later.
  if ("code" in error && error.code === "EAUTH")
    return !(responseCode >= 400 && responseCode < 500);
  // SMTP 535 is "authentication credentials invalid".
  return responseCode === 535;
}

function isTlsFailure(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  const codes = [
    String(error.code),
    "originalCode" in error ? String(error.originalCode) : "",
  ];
  return codes.some(
    (code) =>
      code === "ETLS" ||
      code.startsWith("ERR_TLS") ||
      code.startsWith("ERR_SSL") ||
      code.includes("CERT") ||
      code.includes("SIGNATURE"),
  );
}

/**
 * Opens an IMAP session to a validated address of the host, trying the next
 * one only when the connection itself failed. TLS is required either way.
 */
async function openImap(
  endpoint: MailServerEndpoint,
  login: MailLogin,
): Promise<ImapFlow> {
  assertMailPort("imap", endpoint.port);
  const target = await resolveMailHost(endpoint.host);
  // The first address's failure explains most; the IPv6 fallback's
  // "no route" usually doesn't.
  let firstError: unknown = null;
  for (const address of target.addresses) {
    const options: ImapOptions = {
      host: address,
      servername: target.servername,
      port: endpoint.port,
      secure: endpoint.secure,
      // STARTTLS must succeed on a plain port; no silent cleartext fallback.
      ...(endpoint.secure ? {} : { doSTARTTLS: true }),
      auth: imapAuth(login),
      tls: {
        servername: target.servername,
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
      },
      logger: false,
      disableAutoIdle: true,
      connectionTimeout: connectTimeout(target.addresses),
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS * 3,
    };
    const client = new ImapFlow(options);
    client.on("error", () => undefined);
    try {
      // Logging in has no side effects, so a retry elsewhere is always safe.
      await client.connect();
      return client;
    } catch (error) {
      firstError ??= error;
      client.close();
      if (!isConnectFailure(error)) throw error;
    }
  }
  throw firstError;
}

/**
 * Picks the address to use for SMTP with a bare TCP connect, before any mail
 * command. SMTP itself is never retried on another address: a socket error
 * after DATA can look like a connect failure, and retrying would send twice.
 */
async function reachableAddress(
  addresses: readonly string[],
  port: number,
): Promise<string> {
  if (addresses.length === 1) return addresses[0]!;
  let firstError: unknown = null;
  for (const address of addresses) {
    try {
      await new Promise<void>((resolve, reject) => {
        const socket = net.connect({ host: address, port });
        socket.setTimeout(FAILOVER_CONNECT_TIMEOUT_MS, () =>
          socket.destroy(
            Object.assign(new Error("Connection timeout"), {
              code: "CONNECT_TIMEOUT",
            }),
          ),
        );
        socket.once("connect", () => {
          socket.destroy();
          resolve();
        });
        socket.once("error", reject);
      });
      return address;
    } catch (error) {
      firstError ??= error;
      if (!isConnectFailure(error)) throw error;
    }
  }
  throw firstError;
}

async function withImap<T>(
  endpoint: MailServerEndpoint,
  login: MailLogin,
  work: (client: ImapFlow) => Promise<T>,
): Promise<T> {
  let client: ImapFlow | null = null;
  try {
    client = await openImap(endpoint, login);
    return await work(client);
  } catch (error) {
    if (error instanceof MailboxConnectError) throw error;
    if (error instanceof MailboxProviderError) throw error;
    if (isAuthFailure(error))
      throw new MailboxProviderError(
        "auth",
        "The IMAP server rejected the login.",
      );
    throw new MailboxProviderError(
      "temporary",
      error instanceof Error ? error.message.slice(0, 300) : "IMAP failed.",
    );
  } finally {
    await client?.logout().catch(() => undefined);
  }
}

function smtpTransport(
  endpoint: MailServerEndpoint,
  address: string,
  servername: string,
  login: MailLogin,
) {
  return nodemailer.createTransport({
    host: address,
    port: endpoint.port,
    secure: endpoint.secure,
    // Without implicit TLS, STARTTLS is mandatory: never send a password in clear.
    requireTLS: !endpoint.secure,
    auth: smtpAuth(login),
    tls: {
      servername,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
    },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS * 3,
  });
}

/**
 * Runs one SMTP exchange against a validated address of the host that
 * accepted a TCP connection. Exactly one attempt: see reachableAddress.
 */
async function withSmtp<T>(
  endpoint: MailServerEndpoint,
  login: MailLogin,
  work: (transport: ReturnType<typeof smtpTransport>) => Promise<T>,
): Promise<T> {
  assertMailPort("smtp", endpoint.port);
  const target = await resolveMailHost(endpoint.host);
  const address = await reachableAddress(target.addresses, endpoint.port);
  const transport = smtpTransport(endpoint, address, target.servername, login);
  try {
    return await work(transport);
  } finally {
    transport.close();
  }
}

/** Proves the SMTP login works without sending anything. */
export async function verifySmtp(
  endpoint: MailServerEndpoint,
  login: MailLogin,
): Promise<void> {
  try {
    await withSmtp(endpoint, login, (transport) => transport.verify());
  } catch (error) {
    if (error instanceof MailboxConnectError) throw error;
    console.warn("Mailbox SMTP check failed:", describeMailError(error));
    if (isAuthFailure(error))
      throw new MailboxConnectError(
        "login",
        "The SMTP server rejected the login.",
      );
    if (isTlsFailure(error))
      throw new MailboxConnectError(
        "tls",
        "The SMTP server's TLS connection failed.",
      );
    throw new MailboxConnectError(
      "unreachable",
      "The SMTP server didn't answer.",
    );
  }
}

/** Proves the IMAP login works and returns its folders. */
export async function verifyImap(
  endpoint: MailServerEndpoint,
  login: MailLogin,
): Promise<MailboxFolder[]> {
  let client: ImapFlow | null = null;
  try {
    client = await openImap(endpoint, login);
    return (await client.list()).map((folder) => ({
      id: folder.path,
      name: folder.path,
    }));
  } catch (error) {
    if (error instanceof MailboxConnectError) throw error;
    console.warn("Mailbox IMAP check failed:", describeMailError(error));
    if (isAuthFailure(error))
      throw new MailboxConnectError(
        "login",
        "The IMAP server rejected the login.",
      );
    if (isTlsFailure(error))
      throw new MailboxConnectError(
        "tls",
        "The IMAP server's TLS connection failed.",
      );
    throw new MailboxConnectError(
      "unreachable",
      "The IMAP server didn't answer.",
    );
  } finally {
    await client?.logout().catch(() => undefined);
  }
}

async function smtpSend(
  endpoint: MailServerEndpoint,
  login: MailLogin,
  email: OutgoingEmail,
): Promise<{ messageId: string; raw: Buffer }> {
  const messageId = newMessageId(email.from.address);
  const raw = await composeRawEmail(email, messageId);
  try {
    await withSmtp(endpoint, login, (transport) =>
      transport.sendMail({
        envelope: {
          from: email.from.address,
          to: envelopeRecipients(email),
        },
        raw,
      }),
    );
    return { messageId, raw };
  } catch (error) {
    if (error instanceof MailboxConnectError) throw error;
    if (isAuthFailure(error))
      throw new MailboxProviderError(
        "auth",
        "The SMTP server rejected the login.",
      );
    const responseCode =
      error && typeof error === "object" && "responseCode" in error
        ? Number(error.responseCode)
        : 0;
    throw new MailboxProviderError(
      responseCode >= 500 && responseCode !== 554 ? "permanent" : "temporary",
      error instanceof Error ? error.message.slice(0, 300) : "SMTP failed.",
    );
  }
}

/** Folders the Inbox can read: everything except containers. */
export function listImapFolders(
  endpoint: MailServerEndpoint,
  login: MailLogin,
): Promise<MailboxFolder[]> {
  return withImap(endpoint, login, async (client) =>
    (await client.list())
      .filter((folder) => !folder.flags.has("\\Noselect"))
      .map((folder) => ({ id: folder.path, name: folder.path })),
  );
}

/**
 * Sends over SMTP, then keeps a copy in Sent like a mail client would.
 * `saveSentCopy: false` is for servers that file sent mail themselves
 * (Yahoo), where a copy would show up twice.
 */
export async function sendWithSentCopy(
  imap: MailServerEndpoint,
  smtp: MailServerEndpoint,
  login: MailLogin,
  email: OutgoingEmail,
  { saveSentCopy = true }: { saveSentCopy?: boolean } = {},
): Promise<string> {
  const { messageId, raw } = await smtpSend(smtp, login, email);
  if (!saveSentCopy) return messageId;
  // Failing this doesn't undo a message that already went out.
  await withImap(imap, login, async (client) => {
    const sent = (await client.list()).find(
      (folder) => folder.specialUse === "\\Sent",
    );
    if (sent) await client.append(sent.path, raw, ["\\Seen"]);
  }).catch(() => undefined);
  return messageId;
}

/** New mail in the mailbox's chosen folder since the stored UID cursor. */
export async function syncImapFolder(
  endpoint: MailServerEndpoint,
  login: MailLogin,
  context: ProviderContext,
  state: JsonState | null,
): Promise<SyncResult> {
  const folder = context.mailbox.inboundFolderId;
  if (!folder) return { messages: [], syncState: state ?? {} };
  return withImap(endpoint, login, async (client) => {
    const opened = await client.mailboxOpen(folder, { readOnly: true });
    const validity = opened.uidValidity.toString();
    const lastUid = numberState(state, "lastUid");
    if (stringState(state, "uidValidity") !== validity || lastUid === null) {
      // First sync, or the server renumbered the folder: start from now.
      return {
        messages: [],
        syncState: { uidValidity: validity, lastUid: opened.uidNext - 1 },
      };
    }
    const messages: FetchedEmail[] = [];
    let highest = lastUid;
    if (opened.uidNext - 1 > lastUid) {
      for await (const message of client.fetch(
        `${lastUid + 1}:*`,
        { uid: true, source: true },
        { uid: true },
      )) {
        // `n:*` always returns the newest message, even one already seen.
        if (message.uid <= lastUid || !message.source) continue;
        const parsed = await parseRawEmail(message.source);
        messages.push({
          ...parsed,
          providerMessageId: `imap:${context.mailbox.id}:${validity}:${message.uid}`,
        });
        highest = Math.max(highest, message.uid);
        if (messages.length >= MAX_PER_SYNC) break;
      }
    }
    return {
      messages,
      syncState: { uidValidity: validity, lastUid: highest },
    };
  });
}

export const smtpAdapter: MailboxAdapter = {
  async listFolders() {
    return [];
  },
  async send(context, email) {
    const credentials = context.credentials;
    if (credentials.provider !== "smtp" && credentials.provider !== "imap")
      throw new MailboxProviderError("permanent", "Not an SMTP mailbox.");
    return (await smtpSend(credentials.smtp, credentials, email)).messageId;
  },
  async sync(_context, state) {
    return { messages: [], syncState: state ?? {} };
  },
};

function imapCredentials(context: ProviderContext) {
  const credentials = context.credentials;
  if (credentials.provider !== "imap")
    throw new MailboxProviderError("permanent", "Not an IMAP mailbox.");
  return credentials;
}

export const imapAdapter: MailboxAdapter = {
  async listFolders(context) {
    const credentials = imapCredentials(context);
    return listImapFolders(credentials.imap, credentials);
  },
  async send(context, email) {
    const credentials = imapCredentials(context);
    return sendWithSentCopy(
      credentials.imap,
      credentials.smtp,
      credentials,
      email,
    );
  },
  async sync(context, state) {
    const credentials = imapCredentials(context);
    return syncImapFolder(credentials.imap, credentials, context, state);
  },
};
