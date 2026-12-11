import { and, or } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import { getDb, type Db } from "./client";
import type { Varchar } from "@prisma/orm-postgres/target/codec-types";
import { asVarchar } from "./varchar";
import { isUniqueViolation } from "./errors";
import { toVisitorRecord, visitorFields, type VisitorRecord } from "./visitors";

/** Stored attachment and delivery shapes; mapped to shared schemas in the web app. */
export type StoredAttachment = {
  key: string;
  name: string;
  mime: string;
  size: number;
};
export type StoredDelivery = {
  status: "pending" | "sent" | "failed";
  error: string | null;
};

export type ConversationStateValue = "ai" | "waiting" | "human" | "closed";
export type HandoffReasonValue =
  | "low_confidence"
  | "no_relevant_knowledge"
  | "visitor_requested"
  | "agent_off";
export type MessageAuthorValue =
  "visitor" | "agent" | "member" | "internal" | "system";
export type MessageClassificationValue =
  "support_question" | "small_talk" | "off_topic" | "human_request";

export type SystemEventValue =
  | { kind: "greeting"; body: string }
  | { kind: "handoff"; reason: HandoffReasonValue }
  | { kind: "taken_over" }
  | { kind: "handed_back" }
  | { kind: "closed"; by: "member" | "inactivity" };

export const OPEN_STATES = [
  "ai",
  "waiting",
  "human",
] as const satisfies readonly ConversationStateValue[];

// Prisma suffixes index names with a hash that changes with the index.
const OPEN_CONVERSATION_INDEX = {
  prefix: "conversations_one_open_per_visitor",
};
const MAX_CREATE_ATTEMPTS = 3;

export type ConversationRecord = {
  id: string;
  visitorId: string;
  widgetId: string | null;
  state: ConversationStateValue;
  handoffReason: HandoffReasonValue | null;
  createdAt: string;
  lastMessageAt: string;
  lastVisitorMessageAt: string | null;
  ownerReadAt: string | null;
  closedAt: string | null;
  /** Strictly increases with every write to the conversation or its messages. */
  updatedAt: string;
  /** Contact details left through the offline contact form; null until then. */
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  /** Linked sales-side CRM contact; distinct from the offline contact form. */
  crmContactId: string | null;
};

export type MessageMemberRecord = {
  id: string;
  name: string;
  avatarUrl: string | null;
  avatarKey: string | null;
};

/** Sanitized HTML, Cc, Bcc and sender name an owner's email was sent with. */
export type StoredEmailDetails = {
  bodyHtml: string | null;
  cc: string[];
  bcc: string[];
  fromName: string | null;
};

export type MessageRecord = {
  id: string;
  conversationId: string;
  author: MessageAuthorValue;
  body: string;
  attachments: StoredAttachment[];
  /** Email details of an owner's message; null for plain messages. */
  email: StoredEmailDetails | null;
  /** Raw jsonb for system messages; parse it with `systemEventSchema`. */
  event: unknown;
  classification: MessageClassificationValue | null;
  declined: boolean;
  internal: boolean;
  createdAt: string;
  member: MessageMemberRecord | null;
  delivery: StoredDelivery | null;
};

export type ConversationSummaryRecord = ConversationRecord & {
  visitor: VisitorRecord;
  unread: boolean;
  preview: string | null;
};

export type ConversationDetailRecord = ConversationSummaryRecord & {
  messages: MessageRecord[];
  olderMessageCursor: string | null;
};

export type MessageDraft =
  | {
      author: "visitor";
      body: string;
      attachments?: StoredAttachment[];
      externalId?: string;
    }
  | {
      author: "member";
      body: string;
      memberId: string | null;
      actorUserId?: string | null;
      actorName?: string | null;
      attachments?: StoredAttachment[];
      email?: StoredEmailDetails;
    }
  | {
      author: "internal";
      body: string;
      memberId: string | null;
      actorUserId?: string | null;
      actorName?: string | null;
    }
  /** `id` lets the streamed reply and the saved message share one id. */
  | {
      author: "agent";
      body: string;
      id?: string;
      attachments?: StoredAttachment[];
    }
  | { author: "system"; event: SystemEventValue };

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Instant = Temporal.Instant;

const conversationFields = [
  "id",
  "visitorId",
  "widgetId",
  "state",
  "handoffReason",
  "createdAt",
  "lastMessageAt",
  "lastVisitorMessageAt",
  "ownerReadAt",
  "closedAt",
  "updatedAt",
  "contactName",
  "contactEmail",
  "contactPhone",
  "crmContactId",
] as const;

const messageFields = [
  "id",
  "conversationId",
  "author",
  "body",
  "bodyHtml",
  "emailCc",
  "emailBcc",
  "emailFromName",
  "attachments",
  "event",
  "classification",
  "declined",
  "internal",
  "actorUserId",
  "actorName",
  "createdAt",
] as const;

type ConversationRow = {
  id: string;
  visitorId: string;
  widgetId: string | null;
  state: ConversationStateValue;
  handoffReason: HandoffReasonValue | null;
  createdAt: Instant;
  lastMessageAt: Instant;
  lastVisitorMessageAt: Instant | null;
  ownerReadAt: Instant | null;
  closedAt: Instant | null;
  updatedAt: Instant;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  crmContactId: string | null;
};

type MessageRow = {
  id: string;
  conversationId: string;
  author: MessageAuthorValue;
  body: string;
  bodyHtml: string | null;
  emailCc: unknown;
  emailBcc: unknown;
  emailFromName: string | null;
  attachments: unknown;
  event: unknown;
  classification: MessageClassificationValue | null;
  declined: boolean;
  internal: boolean;
  actorUserId: string | null;
  actorName: string | null;
  createdAt: Instant;
  member: MessageMemberRecord | null;
  delivery: StoredDelivery | null;
};

function toConversationRecord(row: ConversationRow): ConversationRecord {
  return {
    id: row.id,
    visitorId: row.visitorId,
    widgetId: row.widgetId,
    state: row.state,
    handoffReason: row.handoffReason,
    createdAt: row.createdAt.toString(),
    lastMessageAt: row.lastMessageAt.toString(),
    lastVisitorMessageAt: row.lastVisitorMessageAt?.toString() ?? null,
    ownerReadAt: row.ownerReadAt?.toString() ?? null,
    closedAt: row.closedAt?.toString() ?? null,
    updatedAt: row.updatedAt.toString(),
    contactName: row.contactName,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    crmContactId: row.crmContactId,
  };
}

function addressList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function toEmailDetails(
  row: Pick<MessageRow, "bodyHtml" | "emailCc" | "emailBcc" | "emailFromName">,
): StoredEmailDetails | null {
  const cc = addressList(row.emailCc);
  const bcc = addressList(row.emailBcc);
  if (!row.bodyHtml && !cc.length && !bcc.length && !row.emailFromName) {
    return null;
  }
  return {
    bodyHtml: row.bodyHtml,
    cc,
    bcc,
    fromName: row.emailFromName,
  };
}

function emailColumns(email: StoredEmailDetails | undefined) {
  if (!email) return {};
  return {
    ...(email.bodyHtml ? { bodyHtml: email.bodyHtml } : {}),
    ...(email.cc.length ? { emailCc: email.cc } : {}),
    ...(email.bcc.length ? { emailBcc: email.bcc } : {}),
    ...(email.fromName
      ? { emailFromName: asVarchar<200>(email.fromName) }
      : {}),
  };
}

function toMessageRecord(row: MessageRow): MessageRecord {
  return {
    id: row.id,
    conversationId: row.conversationId,
    author: row.author,
    body: row.body,
    attachments: Array.isArray(row.attachments)
      ? (row.attachments as StoredAttachment[])
      : [],
    email: toEmailDetails(row),
    event: row.event,
    classification: row.classification,
    declined: row.declined,
    internal: row.internal,
    createdAt: row.createdAt.toString(),
    member: row.member
      ? {
          id: row.member.id,
          name: row.member.name,
          avatarUrl: row.member.avatarUrl,
          avatarKey: row.member.avatarKey,
        }
      : row.actorName
        ? {
            id: row.actorUserId ?? "",
            name: row.actorName,
            avatarUrl: null,
            avatarKey: null,
          }
        : null,
    delivery: row.delivery ?? null,
  };
}

function isUnread(row: ConversationRow): boolean {
  if (!row.lastVisitorMessageAt) return false;
  if (!row.ownerReadAt) return true;
  return (
    Temporal.Instant.compare(row.lastVisitorMessageAt, row.ownerReadAt) > 0
  );
}

function actorSnapshot(draft: {
  actorUserId?: string | null;
  actorName?: string | null;
}): { actorUserId?: string; actorName?: Varchar<200> } {
  return {
    ...(draft.actorUserId ? { actorUserId: draft.actorUserId } : {}),
    ...(draft.actorName ? { actorName: asVarchar<200>(draft.actorName) } : {}),
  };
}

// Messages written in one transaction would share Postgres `now()`, so each
// gets an explicit, strictly increasing timestamp from `clock_timestamp()`.
async function insertMessages(
  tx: Tx,
  workspaceId: string,
  conversationId: string,
  drafts: readonly MessageDraft[],
  at: Instant,
): Promise<string[]> {
  const ids: string[] = [];
  for (const [index, draft] of drafts.entries()) {
    const createdAt = at.add({ microseconds: index });
    let created: { id: string };
    switch (draft.author) {
      case "visitor":
        created = await tx.orm.public.Message.select("id").create({
          conversationId,
          workspaceId,
          author: "visitor",
          body: draft.body,
          ...(draft.externalId ? { externalId: draft.externalId } : {}),
          ...(draft.attachments?.length
            ? { attachments: draft.attachments }
            : {}),
          createdAt,
        });
        break;
      case "member":
        created = await tx.orm.public.Message.select("id").create({
          conversationId,
          workspaceId,
          author: "member",
          ...(draft.memberId ? { memberId: draft.memberId } : {}),
          ...actorSnapshot(draft),
          body: draft.body,
          ...emailColumns(draft.email),
          ...(draft.attachments?.length
            ? { attachments: draft.attachments }
            : {}),
          createdAt,
        });
        break;
      case "internal":
        created = await tx.orm.public.Message.select("id").create({
          conversationId,
          workspaceId,
          author: "internal",
          ...(draft.memberId ? { memberId: draft.memberId } : {}),
          ...actorSnapshot(draft),
          body: draft.body,
          internal: true,
          createdAt,
        });
        break;
      case "agent":
        created = await tx.orm.public.Message.select("id").create({
          ...(draft.id ? { id: draft.id } : {}),
          conversationId,
          workspaceId,
          author: "agent",
          body: draft.body,
          ...(draft.attachments?.length
            ? { attachments: draft.attachments }
            : {}),
          createdAt,
        });
        break;
      case "system":
        created = await tx.orm.public.Message.select("id").create({
          conversationId,
          workspaceId,
          author: "system",
          event: draft.event,
          createdAt,
        });
        break;
      default: {
        const unhandled: never = draft;
        throw new Error(`Unhandled message draft: ${String(unhandled)}`);
      }
    }
    ids.push(created.id);
  }
  return ids;
}

function lastDraftAt(drafts: readonly MessageDraft[], at: Instant): Instant {
  return at.add({ microseconds: Math.max(drafts.length - 1, 0) });
}

function lastVisitorDraftAt(
  drafts: readonly MessageDraft[],
  at: Instant,
): Instant | null {
  let last: Instant | null = null;
  for (const [index, draft] of drafts.entries()) {
    if (draft.author === "visitor") last = at.add({ microseconds: index });
  }
  return last;
}

// ---------------------------------------------------------------------------
// Visitor side

export async function findOpenConversation(
  workspaceId: string,
  visitorId: string,
): Promise<ConversationRecord | null> {
  const row = await getDb()
    .orm.public.Conversation.select(...conversationFields)
    .where((c) =>
      and(
        c.workspaceId.eq(workspaceId),
        c.visitorId.eq(visitorId),
        c.state.in([...OPEN_STATES]),
      ),
    )
    .first();
  return row ? toConversationRecord(row) : null;
}

/**
 * Whether an attachment key belongs to a message in one of this visitor's
 * conversations. Used to authorize presigned downloads for the widget.
 */
export async function hasVisitorAttachment(
  workspaceId: string,
  visitorId: string,
  key: string,
): Promise<boolean> {
  const db = getDb();
  const plan = db.raw.sql`
    SELECT 1 AS one
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE m.workspace_id = ${workspaceId}::uuid
      AND c.visitor_id = ${visitorId}::uuid
      AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(m.attachments) AS a
        WHERE a->>'key' = ${key}
      )
    LIMIT 1`
    .returnsRow({ one: "pg/int4@1" })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.length > 0;
}

/** Whether a provider update was already saved, so a retried webhook is a no-op. */
export async function hasChannelMessage(
  workspaceId: string,
  externalId: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.Message.select("id")
    .where({ workspaceId, externalId })
    .first();
  return row !== null;
}

export async function findLatestConversation(
  workspaceId: string,
  visitorId: string,
): Promise<ConversationRecord | null> {
  const row = await getDb()
    .orm.public.Conversation.select(...conversationFields)
    .where({ workspaceId, visitorId })
    .orderBy([(c) => c.createdAt.desc(), (c) => c.id.desc()])
    .first();
  return row ? toConversationRecord(row) : null;
}

export async function hasVisitorConversation(
  workspaceId: string,
  visitorId: string,
  conversationId: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.Conversation.select("id")
    .where({ id: conversationId, workspaceId, visitorId })
    .first();
  return row !== null;
}

/** The latest `limit` messages across all of a visitor's conversations, oldest first. */
export async function listVisitorMessages(
  workspaceId: string,
  visitorId: string,
  limit: number,
): Promise<MessageRecord[]> {
  const db = getDb();
  const conversations = await db.orm.public.Conversation.select("id")
    .where({ workspaceId, visitorId })
    .all();
  if (conversations.length === 0) return [];
  const rows = await db.orm.public.Message.select(...messageFields)
    .include("member", (member) =>
      member.select("id", "name", "avatarUrl", "avatarKey"),
    )
    .include("delivery", (delivery) => delivery.select("status", "error"))
    .where((m) =>
      and(
        m.workspaceId.eq(workspaceId),
        m.conversationId.in(conversations.map((c) => c.id)),
        m.author.in(VISITOR_THREAD_AUTHORS),
      ),
    )
    .orderBy([(m) => m.createdAt.desc(), (m) => m.id.desc()])
    .limit(limit)
    .all();
  return rows.map(toMessageRecord).reverse();
}

type ConversationUpdate = {
  state?: ConversationStateValue;
  handoffReason?: HandoffReasonValue;
};

// One plain UPDATE, so Postgres re-checks the state guard against the latest
// committed row when a concurrent transition wins the row lock first. Unset
// fields are passed as '' and keep their value. Returns the database clock
// read after the lock is held, so messages order by when they were applied;
// it never falls behind the previous write's `updated_at`, so that keeps
// strictly increasing too.
async function guardedUpdate(
  tx: Tx,
  workspaceId: string,
  conversationId: string,
  fromStates: readonly ConversationStateValue[],
  set: ConversationUpdate,
): Promise<Instant | null> {
  const plan = getDb().raw.sql`
    UPDATE conversations
    SET state = COALESCE(NULLIF(${set.state ?? ""}, ''), state),
        handoff_reason = COALESCE(NULLIF(${set.handoffReason ?? ""}, ''), handoff_reason),
        closed_at = CASE WHEN ${set.state ?? ""} = 'closed' THEN clock_timestamp() ELSE closed_at END,
        updated_at = GREATEST(clock_timestamp(), updated_at + interval '1 microsecond')
    WHERE id = ${conversationId}::uuid
      AND workspace_id = ${workspaceId}::uuid
      AND state = ANY(string_to_array(${fromStates.join(",")}, ','))
    RETURNING updated_at AS at`
    .returnsRow({ at: "pg/timestamptz-temporal@1" })
    .build();
  const [row] = await tx.query(plan);
  return row ? Temporal.Instant.from(row.at.toString()) : null;
}

async function databaseNow(tx: Tx): Promise<Instant> {
  const plan = getDb().raw.sql`SELECT clock_timestamp() AS at`
    .returnsRow({
      at: "pg/timestamptz-temporal@1",
    })
    .build();
  const [row] = await tx.query(plan);
  if (!row) throw new Error("clock_timestamp() returned no row");
  return Temporal.Instant.from(row.at.toString());
}

async function touchConversation(
  tx: Tx,
  workspaceId: string,
  conversationId: string,
  drafts: readonly MessageDraft[],
  at: Instant,
): Promise<void> {
  if (drafts.length === 0) return;
  const lastAt = lastDraftAt(drafts, at);
  const lastVisitorAt = lastVisitorDraftAt(drafts, at);
  await tx.orm.public.Conversation.select("id")
    .where({ id: conversationId, workspaceId })
    .update({
      lastMessageAt: lastAt,
      updatedAt: lastAt,
      ...(lastVisitorAt ? { lastVisitorMessageAt: lastVisitorAt } : {}),
    });
}

/**
 * A guarded update and its messages in one transaction; nothing is written when
 * the guard fails (`null`). Returns the inserted message ids in order.
 */
async function guardedTransition(
  workspaceId: string,
  conversationId: string,
  input: {
    fromStates: readonly ConversationStateValue[];
    set: ConversationUpdate;
    messages: readonly MessageDraft[];
  },
): Promise<string[] | null> {
  return getDb().transaction(async (tx) => {
    const at = await guardedUpdate(
      tx,
      workspaceId,
      conversationId,
      input.fromStates,
      input.set,
    );
    if (!at) return null;
    const messageIds = await insertMessages(
      tx,
      workspaceId,
      conversationId,
      input.messages,
      at,
    );
    await touchConversation(
      tx,
      workspaceId,
      conversationId,
      input.messages,
      at,
    );
    return messageIds;
  });
}

/** Appends to the visitor's open conversation. `null` when there's none (any more). */
async function appendToOpenConversation(
  workspaceId: string,
  visitorId: string,
  drafts: readonly MessageDraft[],
): Promise<{ conversationId: string; messageIds: string[] } | null> {
  const open = await findOpenConversation(workspaceId, visitorId);
  if (!open) return null;
  const messageIds = await guardedTransition(workspaceId, open.id, {
    fromStates: OPEN_STATES,
    set: {},
    messages: drafts,
  });
  return messageIds ? { conversationId: open.id, messageIds } : null;
}

async function createConversation(
  workspaceId: string,
  visitorId: string,
  input: {
    state: ConversationStateValue;
    handoffReason: HandoffReasonValue | null;
    messages: readonly MessageDraft[];
    contact?: VisitorContact;
    /** A thread the owner starts: its mailbox, subject and contact. */
    thread?: { mailboxId: string; subject: string; contactId: string };
  },
): Promise<{ conversationId: string; messageIds: string[] }> {
  return getDb().transaction(async (tx) => {
    const at = await databaseNow(tx);
    const visitor = await tx.orm.public.Visitor.select("widgetId")
      .where({ id: visitorId, workspaceId })
      .first();
    const conversation = await tx.orm.public.Conversation.select("id").create({
      workspaceId,
      visitorId,
      widgetId: visitor?.widgetId ?? null,
      state: input.state,
      handoffReason: input.handoffReason,
      createdAt: at,
      lastMessageAt: lastDraftAt(input.messages, at),
      updatedAt: lastDraftAt(input.messages, at),
      lastVisitorMessageAt: lastVisitorDraftAt(input.messages, at),
      ...(input.contact
        ? {
            contactName: input.contact.name,
            contactEmail: input.contact.email,
            contactPhone: input.contact.phone,
          }
        : {}),
      ...(input.thread
        ? {
            mailboxId: input.thread.mailboxId,
            channelSubject: input.thread.subject,
            crmContactId: input.thread.contactId,
          }
        : {}),
    });
    const messageIds = await insertMessages(
      tx,
      workspaceId,
      conversation.id,
      input.messages,
      at,
    );
    return { conversationId: conversation.id, messageIds };
  });
}

/**
 * Runs `attempt`, and when the visitor has no open conversation, creates one.
 * A concurrent request may create it first; the loser then retries against the winner.
 */
async function withOpenConversation<T>(
  attempt: () => Promise<T | null>,
  create: () => Promise<T>,
): Promise<T> {
  for (let i = 0; i < MAX_CREATE_ATTEMPTS; i++) {
    const existing = await attempt();
    if (existing !== null) return existing;
    try {
      return await create();
    } catch (error) {
      if (!isUniqueViolation(error, OPEN_CONVERSATION_INDEX)) throw error;
    }
  }
  throw new Error("Couldn't find or create the visitor's open conversation");
}

export type NewConversation = {
  state: ConversationStateValue;
  handoffReason: HandoffReasonValue | null;
  /** Null for channel conversations: the channel itself already shows the visitor's message. */
  greeting: string | null;
};

/** Contact details a visitor left through the offline contact form. */
export type VisitorContact = {
  name: string;
  email: string | null;
  phone: string | null;
};

export type VisitorWrite = {
  conversationId: string;
  /** Whether this write created the conversation or changed its state. */
  changed: boolean;
  /** The messages this write inserted, in order. */
  messageIds: string[];
  /** The visitor message this write inserted, if any. */
  visitorMessageId: string | null;
};

/**
 * Saves contact details on an agent-off waiting conversation. The state guard
 * keeps contact details out of live chats; `null` when the guard fails.
 */
async function saveAgentOffContact(
  workspaceId: string,
  conversationId: string,
  contact: VisitorContact,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    UPDATE conversations
    SET contact_name = ${contact.name},
        contact_email = NULLIF(${contact.email ?? ""}, ''),
        contact_phone = NULLIF(${contact.phone ?? ""}, ''),
        updated_at = GREATEST(clock_timestamp(), updated_at + interval '1 microsecond')
    WHERE id = ${conversationId}::uuid
      AND workspace_id = ${workspaceId}::uuid
      AND state = 'waiting'
      AND handoff_reason = 'agent_off'
    RETURNING id`
    .returnsRow({ id: { codecId: "pg/uuid@1" } })
    .build();
  const [row] = await getDb().runtime().query(plan);
  return row !== undefined;
}

/**
 * Saves lead-capture details on the visitor's open conversation. Scoped by
 * workspace and visitor, and never changes conversation state; `null` when
 * the visitor has no open conversation. Overwriting the same values is safe.
 */
export async function saveVisitorContactDetails(
  workspaceId: string,
  visitorId: string,
  contact: VisitorContact,
): Promise<string | null> {
  const plan = getDb().raw.sql`
    UPDATE conversations
    SET contact_name = ${contact.name},
        contact_email = NULLIF(${contact.email ?? ""}, ''),
        contact_phone = NULLIF(${contact.phone ?? ""}, ''),
        updated_at = GREATEST(clock_timestamp(), updated_at + interval '1 microsecond')
    WHERE id IN (
      SELECT id FROM conversations
      WHERE workspace_id = ${workspaceId}::uuid
        AND visitor_id = ${visitorId}::uuid
        AND state IN ('ai', 'waiting', 'human')
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    )
    AND workspace_id = ${workspaceId}::uuid
    RETURNING id`
    .returnsRow({ id: { codecId: "pg/uuid@1" } })
    .build();
  const [row] = await getDb().runtime().query(plan);
  return row?.id ?? null;
}

/**
 * Links an unlinked conversation to a CRM contact in the same workspace.
 * Idempotent: an existing link is never replaced, so a replayed lead action
 * can't relink the conversation to a different contact.
 */
export async function linkConversationToContact(
  workspaceId: string,
  conversationId: string,
  contactId: string,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    UPDATE conversations c
    SET crm_contact_id = ${contactId}::uuid,
        updated_at = GREATEST(clock_timestamp(), c.updated_at + interval '1 microsecond')
    WHERE c.id = ${conversationId}::uuid
      AND c.workspace_id = ${workspaceId}::uuid
      AND c.crm_contact_id IS NULL
      AND EXISTS (
        SELECT 1 FROM crm_contacts ct
        WHERE ct.id = ${contactId}::uuid AND ct.workspace_id = ${workspaceId}::uuid
      )
    RETURNING c.id`
    .returnsRow({ id: { codecId: "pg/uuid@1" } })
    .build();
  const [row] = await getDb().runtime().query(plan);
  return row !== undefined;
}

/**
 * Owner-driven change of a conversation's CRM contact link. Passing `null`
 * unlinks. Both ids are checked against the caller's workspace.
 */
export async function setConversationCrmContact(
  workspaceId: string,
  conversationId: string,
  contactId: string | null,
): Promise<boolean> {
  const scope =
    contactId === null
      ? getDb().raw.sql`
        UPDATE conversations c
        SET crm_contact_id = NULL,
            crm_contact_unlinked_at = clock_timestamp(),
            updated_at = GREATEST(clock_timestamp(), c.updated_at + interval '1 microsecond')
        WHERE c.id = ${conversationId}::uuid
          AND c.workspace_id = ${workspaceId}::uuid
        RETURNING c.id`
      : getDb().raw.sql`
        UPDATE conversations c
        SET crm_contact_id = ${contactId}::uuid,
            crm_contact_unlinked_at = NULL,
            updated_at = GREATEST(clock_timestamp(), c.updated_at + interval '1 microsecond')
        WHERE c.id = ${conversationId}::uuid
          AND c.workspace_id = ${workspaceId}::uuid
          AND EXISTS (
            SELECT 1 FROM crm_contacts ct
            WHERE ct.id = ${contactId}::uuid AND ct.workspace_id = ${workspaceId}::uuid
          )
        RETURNING c.id`;
  const plan = scope.returnsRow({ id: { codecId: "pg/uuid@1" } }).build();
  const [row] = await getDb().runtime().query(plan);
  return row !== undefined;
}

/**
 * Links every conversation of a visitor that isn't linked yet to a contact.
 * Conversations already linked to another contact keep their link. Returns the
 * ids it changed.
 */
export async function linkVisitorConversationsToContact(
  workspaceId: string,
  visitorId: string,
  contactId: string,
): Promise<string[]> {
  const plan = getDb().raw.sql`
    UPDATE conversations c
    SET crm_contact_id = ${contactId}::uuid,
        updated_at = GREATEST(clock_timestamp(), c.updated_at + interval '1 microsecond')
    WHERE c.workspace_id = ${workspaceId}::uuid
      AND c.visitor_id = ${visitorId}::uuid
      AND c.crm_contact_id IS NULL
      AND EXISTS (
        SELECT 1 FROM crm_contacts ct
        WHERE ct.id = ${contactId}::uuid AND ct.workspace_id = ${workspaceId}::uuid
      )
    RETURNING c.id`
    .returnsRow({ id: { codecId: "pg/uuid@1" } })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.map((row) => row.id);
}

const MIN_PHONE_DIGITS = 7;
/** Trailing digits compared when one number lacks the country code. */
const PHONE_SUFFIX_DIGITS = 9;

/** A phone number reduced to its digits, for matching across formats. */
export function phoneDigits(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

/** `Jane <jane@x.com>` (as some providers send it) to `jane@x.com`. */
export function bareEmailAddress(value: string): string {
  return (/<([^>]+)>/.exec(value)?.[1] ?? value).trim().toLowerCase();
}

/**
 * Active contacts whose email (email channel) or phone (SMS, WhatsApp)
 * matches a channel visitor's address. Phones match on all digits, or on the
 * last nine when one side lacks the country code. At most two ids: callers
 * link only when exactly one contact matches.
 */
export async function findContactsForChannelAddress(
  workspaceId: string,
  channel: string,
  address: string,
): Promise<string[]> {
  const email = bareEmailAddress(address);
  const digits = phoneDigits(address);
  const byPhone =
    (channel === "sms" || channel === "whatsapp") &&
    digits.length >= MIN_PHONE_DIGITS;
  if (channel !== "email" && !byPhone) return [];
  const plan = getDb().raw.sql`
    SELECT ct.id
    FROM crm_contacts ct
    WHERE ct.workspace_id = ${workspaceId}::uuid
      AND ct.deleted_at IS NULL
      AND (
        (${channel}::text = 'email' AND EXISTS (
          SELECT 1 FROM crm_contact_emails e
          WHERE e.contact_id = ct.id AND lower(trim(e.value)) = ${email}::text
        ))
        OR (${byPhone ? "phone" : ""}::text = 'phone' AND EXISTS (
          SELECT 1 FROM crm_contact_phones p
          CROSS JOIN LATERAL (
            SELECT regexp_replace(p.value, '[^0-9]', '', 'g') AS d
          ) pd
          WHERE p.contact_id = ct.id
            AND (
              pd.d = ${digits}::text
              OR (
                length(pd.d) >= ${PHONE_SUFFIX_DIGITS}::int
                AND length(${digits}::text) >= ${PHONE_SUFFIX_DIGITS}::int
                AND right(pd.d, ${PHONE_SUFFIX_DIGITS}::int)
                  = right(${digits}::text, ${PHONE_SUFFIX_DIGITS}::int)
              )
            )
        ))
      )
    LIMIT 2`
    .returnsRow({ id: { codecId: "pg/uuid@1" } })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.map((row) => row.id);
}

/**
 * Links a contact's unlinked email, SMS and WhatsApp conversations: those
 * whose visitor address is one of the contact's emails or phones, and no
 * other active contact's. Never touches a conversation an owner unlinked.
 * Returns the ids it changed. Catches conversations that arrived before the
 * contact (or its address) existed.
 */
export async function linkMatchingConversationsToContact(
  workspaceId: string,
  contactId: string,
): Promise<string[]> {
  const plan = getDb().raw.sql`
    WITH visitor_address AS (
      SELECT v.id,
             v.channel,
             lower(trim(coalesce(substring(v.external_id from '<([^>]+)>'), v.external_id))) AS email,
             regexp_replace(v.external_id, '[^0-9]', '', 'g') AS digits
      FROM visitors v
      WHERE v.workspace_id = ${workspaceId}::uuid
        AND v.channel IN ('email', 'sms', 'whatsapp')
        AND v.external_id IS NOT NULL
    ),
    contact_phone AS (
      SELECT p.contact_id, regexp_replace(p.value, '[^0-9]', '', 'g') AS digits
      FROM crm_contact_phones p
      JOIN crm_contacts ct ON ct.id = p.contact_id
      WHERE ct.workspace_id = ${workspaceId}::uuid AND ct.deleted_at IS NULL
    ),
    contact_email AS (
      SELECT e.contact_id, lower(trim(e.value)) AS email
      FROM crm_contact_emails e
      JOIN crm_contacts ct ON ct.id = e.contact_id
      WHERE ct.workspace_id = ${workspaceId}::uuid AND ct.deleted_at IS NULL
    ),
    owners AS (
      -- Every active contact whose address matches each visitor.
      SELECT va.id AS visitor_id, ce.contact_id
      FROM visitor_address va
      JOIN contact_email ce ON va.channel = 'email' AND ce.email = va.email
      UNION
      SELECT va.id, cp.contact_id
      FROM visitor_address va
      JOIN contact_phone cp
        ON va.channel IN ('sms', 'whatsapp')
       AND length(va.digits) >= ${MIN_PHONE_DIGITS}::int
       AND (
         cp.digits = va.digits
         OR (
           length(cp.digits) >= ${PHONE_SUFFIX_DIGITS}::int
           AND length(va.digits) >= ${PHONE_SUFFIX_DIGITS}::int
           AND right(cp.digits, ${PHONE_SUFFIX_DIGITS}::int) = right(va.digits, ${PHONE_SUFFIX_DIGITS}::int)
         )
       )
    ),
    sole_owner AS (
      SELECT visitor_id
      FROM owners
      GROUP BY visitor_id
      HAVING count(*) = 1 AND bool_and(contact_id = ${contactId}::uuid)
    )
    UPDATE conversations c
    SET crm_contact_id = ${contactId}::uuid,
        updated_at = GREATEST(clock_timestamp(), c.updated_at + interval '1 microsecond')
    FROM sole_owner so
    WHERE c.workspace_id = ${workspaceId}::uuid
      AND c.visitor_id = so.visitor_id
      AND c.crm_contact_id IS NULL
      AND c.crm_contact_unlinked_at IS NULL
    RETURNING c.id`
    .returnsRow({ id: { codecId: "pg/uuid@1" } })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.map((row) => row.id);
}

/**
 * Opens a conversation that starts with the owner's message (a new email
 * thread to a contact): `human` state, linked to the contact, sent from the
 * mailbox with the subject. Null when the visitor already has an open
 * conversation, which the caller replies in instead.
 */
export async function startMemberConversation(
  workspaceId: string,
  visitorId: string,
  input: {
    message: MessageDraft;
    contactId: string;
    mailboxId: string;
    subject: string;
  },
): Promise<{ conversationId: string; messageIds: string[] } | null> {
  let created: { conversationId: string; messageIds: string[] };
  try {
    created = await createConversation(workspaceId, visitorId, {
      state: "human",
      handoffReason: null,
      messages: [input.message],
      thread: {
        mailboxId: input.mailboxId,
        subject: input.subject,
        contactId: input.contactId,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error, OPEN_CONVERSATION_INDEX)) return null;
    throw error;
  }
  return created;
}

/** A contact's linked conversations, newest activity first. */
export async function listContactConversations(
  workspaceId: string,
  contactId: string,
): Promise<ConversationSummaryRecord[]> {
  const rows = await conversationsWithSummary(workspaceId)
    .where({ crmContactId: contactId })
    .orderBy([(c) => c.lastMessageAt.desc(), (c) => c.id.desc()])
    .all();
  return rows.map(toSummaryRecord);
}

/**
 * Appends a visitor message to their open conversation, or starts a new one:
 * greeting, the message, then the handoff notice when it starts `waiting`.
 * Contact details are saved only when the conversation is (or starts as) an
 * agent-off handoff, never on a live chat.
 */
export async function addVisitorMessage(
  workspaceId: string,
  visitorId: string,
  input: {
    body: string;
    attachments?: StoredAttachment[];
    externalId?: string;
    newConversation: NewConversation;
    contact?: VisitorContact;
  },
): Promise<VisitorWrite> {
  const message: MessageDraft = {
    author: "visitor",
    body: input.body,
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    ...(input.externalId ? { externalId: input.externalId } : {}),
  };
  const { state, handoffReason, greeting } = input.newConversation;
  const contact =
    state === "waiting" && handoffReason === "agent_off"
      ? input.contact
      : undefined;
  return withOpenConversation<VisitorWrite>(
    async () => {
      const appended = await appendToOpenConversation(workspaceId, visitorId, [
        message,
      ]);
      if (!appended) return null;
      if (contact) {
        await saveAgentOffContact(
          workspaceId,
          appended.conversationId,
          contact,
        );
      }
      return {
        ...appended,
        changed: false,
        visitorMessageId: appended.messageIds[0] ?? null,
      };
    },
    async () => {
      const messages: MessageDraft[] = [];
      if (greeting !== null) {
        messages.push({
          author: "system",
          event: { kind: "greeting", body: greeting },
        });
      }
      messages.push(message);
      const visitorIndex = messages.length - 1;
      if (state === "waiting" && handoffReason) {
        messages.push({
          author: "system",
          event: { kind: "handoff", reason: handoffReason },
        });
      }
      const created = await createConversation(workspaceId, visitorId, {
        state,
        handoffReason,
        messages,
        contact,
      });
      return {
        ...created,
        changed: true,
        visitorMessageId: created.messageIds[visitorIndex] ?? null,
      };
    },
  );
}

/**
 * The visitor asks for a person: `ai` becomes `waiting` (visitor_requested).
 * Already waiting or human is a no-op; with no open conversation, one starts waiting.
 */
export async function requestHumanForVisitor(
  workspaceId: string,
  visitorId: string,
  input: { greeting: string },
): Promise<VisitorWrite> {
  const handoff: MessageDraft = {
    author: "system",
    event: { kind: "handoff", reason: "visitor_requested" },
  };
  return withOpenConversation<VisitorWrite>(
    // A failed guard falls through to creating, which either succeeds (the
    // conversation just closed) or hits the open-conversation index and retries.
    async () => {
      const open = await findOpenConversation(workspaceId, visitorId);
      if (!open) return null;
      if (open.state !== "ai")
        return {
          conversationId: open.id,
          changed: false,
          messageIds: [],
          visitorMessageId: null,
        };
      const messageIds = await guardedTransition(workspaceId, open.id, {
        fromStates: ["ai"],
        set: { state: "waiting", handoffReason: "visitor_requested" },
        messages: [handoff],
      });
      return messageIds
        ? {
            conversationId: open.id,
            changed: true,
            messageIds,
            visitorMessageId: null,
          }
        : null;
    },
    async () => {
      const created = await createConversation(workspaceId, visitorId, {
        state: "waiting",
        handoffReason: "visitor_requested",
        messages: [
          {
            author: "system",
            event: { kind: "greeting", body: input.greeting },
          },
          handoff,
        ],
      });
      return { ...created, changed: true, visitorMessageId: null };
    },
  );
}

// ---------------------------------------------------------------------------
// Owner side

const LIST_LIMIT = 200;
const CONVERSATION_MESSAGES_LIMIT = 100;
const PREVIEW_AUTHORS: MessageAuthorValue[] = ["visitor", "agent", "member"];
/** The widget thread never receives internal comments, even in the raw payload. */
const VISITOR_THREAD_AUTHORS: MessageAuthorValue[] = [
  "visitor",
  "agent",
  "member",
  "system",
];

function conversationsWithSummary(workspaceId: string) {
  return getDb()
    .orm.public.Conversation.select(...conversationFields)
    .include("visitor", (visitor) => visitor.select(...visitorFields))
    .include("messages", (messages) =>
      messages
        .select("body")
        .where((m) => m.author.in(PREVIEW_AUTHORS))
        .orderBy([(m) => m.createdAt.desc(), (m) => m.id.desc()])
        .limit(1),
    )
    .where({ workspaceId });
}

type SummaryRow = ConversationRow & {
  visitor: Parameters<typeof toVisitorRecord>[0] | null;
  messages: readonly { body: string }[];
};

function toSummaryRecord(row: SummaryRow): ConversationSummaryRecord {
  if (!row.visitor) throw new Error(`Conversation ${row.id} has no visitor`);
  return {
    ...toConversationRecord(row),
    visitor: toVisitorRecord(row.visitor),
    unread: isUnread(row),
    preview: row.messages[0]?.body ?? null,
  };
}

export async function listConversations(
  workspaceId: string,
): Promise<ConversationSummaryRecord[]> {
  const rows = await conversationsWithSummary(workspaceId)
    .orderBy([(c) => c.lastMessageAt.desc(), (c) => c.id.desc()])
    .limit(LIST_LIMIT)
    .all();
  return rows.map(toSummaryRecord);
}

export async function getConversationSummary(
  workspaceId: string,
  conversationId: string,
): Promise<ConversationSummaryRecord | null> {
  const row = await conversationsWithSummary(workspaceId)
    .where({ id: conversationId })
    .first();
  return row ? toSummaryRecord(row) : null;
}

export async function hasConversation(
  workspaceId: string,
  conversationId: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.Conversation.select("id")
    .where({ id: conversationId, workspaceId })
    .first();
  return row !== null;
}

export async function getConversation(
  workspaceId: string,
  conversationId: string,
  before?: string,
): Promise<ConversationDetailRecord | null> {
  const row = await conversationsWithSummary(workspaceId)
    .where({ id: conversationId })
    .first();
  if (!row) return null;
  const db = getDb();
  const cursor = before
    ? await db.orm.public.Message.select("id", "createdAt")
        .where({ workspaceId, conversationId, id: before })
        .first()
    : null;
  if (before && !cursor) return null;
  const messages = await db.orm.public.Message.select(...messageFields)
    .include("member", (member) =>
      member.select("id", "name", "avatarUrl", "avatarKey"),
    )
    .include("delivery", (delivery) => delivery.select("status", "error"))
    .where((m) =>
      and(
        m.workspaceId.eq(workspaceId),
        m.conversationId.eq(conversationId),
        ...(cursor
          ? [
              or(
                m.createdAt.lt(cursor.createdAt),
                and(m.createdAt.eq(cursor.createdAt), m.id.lt(cursor.id)),
              ),
            ]
          : []),
      ),
    )
    .orderBy([(m) => m.createdAt.desc(), (m) => m.id.desc()])
    .limit(CONVERSATION_MESSAGES_LIMIT + 1)
    .all();
  const page = messages.slice(0, CONVERSATION_MESSAGES_LIMIT);
  return {
    ...toSummaryRecord(row),
    olderMessageCursor:
      messages.length > CONVERSATION_MESSAGES_LIMIT
        ? (page.at(-1)?.id ?? null)
        : null,
    messages: page.map(toMessageRecord).reverse(),
  };
}

/** The conversation's messages with these ids, in the order of `ids`. */
export async function getMessagesByIds(
  workspaceId: string,
  conversationId: string,
  ids: readonly string[],
): Promise<MessageRecord[]> {
  if (ids.length === 0) return [];
  const rows = await getDb()
    .orm.public.Message.select(...messageFields)
    .include("member", (member) =>
      member.select("id", "name", "avatarUrl", "avatarKey"),
    )
    .include("delivery", (delivery) => delivery.select("status", "error"))
    .where((m) =>
      and(
        m.workspaceId.eq(workspaceId),
        m.conversationId.eq(conversationId),
        m.id.in([...ids]),
      ),
    )
    .all();
  const byId = new Map(rows.map((row) => [row.id, toMessageRecord(row)]));
  return ids.flatMap((id) => {
    const message = byId.get(id);
    return message ? [message] : [];
  });
}

export type TransitionResult =
  /** `messageIds` are the inserted messages, in order. */
  | { ok: true; messageIds: string[] }
  /** `state` is `null` when the conversation isn't in this workspace. */
  | { ok: false; state: ConversationStateValue | null };

/**
 * One guarded update (`WHERE state IN fromStates`) plus its messages, in one
 * transaction. When the guard fails nothing is written.
 */
export async function transitionConversation(
  workspaceId: string,
  conversationId: string,
  input: {
    fromStates: readonly ConversationStateValue[];
    toState: ConversationStateValue;
    /** Required when moving to `waiting`. */
    handoffReason?: HandoffReasonValue;
    messages: readonly MessageDraft[];
  },
): Promise<TransitionResult> {
  if (input.toState === "waiting" && !input.handoffReason) {
    throw new Error("Moving to waiting needs a handoff reason");
  }
  const messageIds = await guardedTransition(workspaceId, conversationId, {
    fromStates: input.fromStates,
    set: {
      state: input.toState,
      ...(input.handoffReason ? { handoffReason: input.handoffReason } : {}),
    },
    messages: input.messages,
  });
  if (messageIds) return { ok: true, messageIds };
  const current = await getDb()
    .orm.public.Conversation.select("state")
    .where({ id: conversationId, workspaceId })
    .first();
  return { ok: false, state: current?.state ?? null };
}

/** Appends a message to an open conversation without changing its state. */
export async function appendConversationMessage(
  workspaceId: string,
  conversationId: string,
  messages: readonly MessageDraft[],
): Promise<string[] | null> {
  const db = getDb();
  const state = await db.orm.public.Conversation.select("state")
    .where({ workspaceId, id: conversationId })
    .first();
  if (
    !state ||
    !OPEN_STATES.includes(state.state as (typeof OPEN_STATES)[number])
  ) {
    return null;
  }
  return db.transaction(async (tx) => {
    const at = Temporal.Instant.from(
      (await tx.orm.public.Conversation.select("lastMessageAt")
        .where({ workspaceId, id: conversationId })
        .first())!.lastMessageAt.toString(),
    );
    const ids = await insertMessages(
      tx,
      workspaceId,
      conversationId,
      messages,
      at,
    );
    await tx.orm.public.Conversation.select("id")
      .where({ workspaceId, id: conversationId })
      .update({
        lastMessageAt: at.add({
          microseconds: Math.max(messages.length - 1, 0),
        }),
        updatedAt: at.add({ microseconds: Math.max(messages.length - 1, 0) }),
      });
    return ids;
  });
}

export async function markConversationRead(
  workspaceId: string,
  conversationId: string,
): Promise<boolean> {
  const db = getDb();
  const plan = db.raw.sql`
    UPDATE conversations
    SET owner_read_at = clock_timestamp(),
        updated_at = GREATEST(clock_timestamp(), updated_at + interval '1 microsecond')
    WHERE id = ${conversationId}::uuid AND workspace_id = ${workspaceId}::uuid
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Agent side

export async function setMessageClassification(
  workspaceId: string,
  messageId: string,
  input: { classification: MessageClassificationValue; declined: boolean },
): Promise<void> {
  await getDb()
    .orm.public.Message.select("id")
    .where({ id: messageId, workspaceId, author: "visitor" })
    .update({
      classification: input.classification,
      declined: input.declined,
    });
}

/** The conversation's latest visitor, agent and member messages, oldest first. */
export async function listConversationHistory(
  workspaceId: string,
  conversationId: string,
  limit: number,
): Promise<MessageRecord[]> {
  const rows = await getDb()
    .orm.public.Message.select(...messageFields)
    .include("member", (member) =>
      member.select("id", "name", "avatarUrl", "avatarKey"),
    )
    .include("delivery", (delivery) => delivery.select("status", "error"))
    .where((m) =>
      and(
        m.workspaceId.eq(workspaceId),
        m.conversationId.eq(conversationId),
        m.author.in(PREVIEW_AUTHORS),
      ),
    )
    .orderBy([(m) => m.createdAt.desc(), (m) => m.id.desc()])
    .limit(limit)
    .all();
  return rows.map(toMessageRecord).reverse();
}

// The agent may only act while the conversation is `ai` and its visitor message
// is still the conversation's newest message of any kind. Compared through
// `last_message_at` on the conversation row itself, so a concurrent message,
// take-over or hand-back that wins the row lock first makes the guarded UPDATE
// fail on its re-check.

/** Whether the agent's run for this visitor message may still reply. */
export async function isAgentTurnCurrent(
  workspaceId: string,
  conversationId: string,
  visitorMessageId: string,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    SELECT 1 AS ok FROM conversations c
    WHERE c.workspace_id = ${workspaceId}::uuid
      AND c.id = ${conversationId}::uuid
      AND c.state = 'ai'
      AND c.last_message_at = (
        SELECT v.created_at FROM messages v
        WHERE v.id = ${visitorMessageId}::uuid
          AND v.conversation_id = c.id
          AND v.author = 'visitor'
      )`
    .returnsRow({ ok: "pg/int4@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.length > 0;
}

export type AgentOutcome =
  | {
      kind: "reply";
      messageId: string;
      body: string;
      attachments?: StoredAttachment[];
    }
  | { kind: "handoff"; reason: HandoffReasonValue };

/**
 * Saves the agent's reply or handoff for `visitorMessageId`, but only while the
 * conversation is `ai` and that message is still its newest message.
 * Returns the inserted message ids, or `null` when the turn is obsolete.
 */
export async function applyAgentOutcome(
  workspaceId: string,
  conversationId: string,
  visitorMessageId: string,
  outcome: AgentOutcome,
): Promise<string[] | null> {
  const db = getDb();
  let state = "";
  let reason = "";
  let draft: MessageDraft;
  switch (outcome.kind) {
    case "reply":
      draft = {
        author: "agent",
        id: outcome.messageId,
        body: outcome.body,
        ...(outcome.attachments?.length
          ? { attachments: outcome.attachments }
          : {}),
      };
      break;
    case "handoff":
      state = "waiting";
      reason = outcome.reason;
      draft = {
        author: "system",
        event: { kind: "handoff", reason: outcome.reason },
      };
      break;
    default: {
      const unhandled: never = outcome;
      throw new Error(`Unhandled agent outcome: ${String(unhandled)}`);
    }
  }
  return db.transaction(async (tx) => {
    const plan = db.raw.sql`
      UPDATE conversations c
      SET state = COALESCE(NULLIF(${state}, ''), c.state),
          handoff_reason = COALESCE(NULLIF(${reason}, ''), c.handoff_reason),
          updated_at = GREATEST(clock_timestamp(), c.updated_at + interval '1 microsecond')
      WHERE c.workspace_id = ${workspaceId}::uuid
        AND c.id = ${conversationId}::uuid
        AND c.state = 'ai'
        AND c.last_message_at = (
          SELECT v.created_at FROM messages v
          WHERE v.id = ${visitorMessageId}::uuid
            AND v.conversation_id = c.id
            AND v.author = 'visitor'
        )
      RETURNING c.updated_at AS at`
      .returnsRow({ at: "pg/timestamptz-temporal@1" })
      .build();
    const [row] = await tx.query(plan);
    if (!row) return null;
    const at = Temporal.Instant.from(row.at.toString());
    const ids = await insertMessages(
      tx,
      workspaceId,
      conversationId,
      [draft],
      at,
    );
    await touchConversation(tx, workspaceId, conversationId, [draft], at);
    return ids;
  });
}

// ---------------------------------------------------------------------------
// Auto-close (D-5)

/**
 * Open conversations whose last message is older than `before`, across all
 * workspaces. Not workspace-scoped: the schedule trigger closes every
 * workspace's idle conversations, each through `closeIdleConversation`.
 */
export async function listIdleConversations(
  before: Instant,
  limit: number,
): Promise<{ workspaceId: string; conversationId: string }[]> {
  const rows = await getDb()
    .orm.public.Conversation.select("id", "workspaceId")
    .where((c) => and(c.state.in([...OPEN_STATES]), c.lastMessageAt.lt(before)))
    .orderBy([(c) => c.lastMessageAt.asc(), (c) => c.id.asc()])
    .limit(limit)
    .all();
  return rows.map((row) => ({
    workspaceId: row.workspaceId,
    conversationId: row.id,
  }));
}

/**
 * Closes the conversation with the inactivity notice, guarded on it still being
 * open and idle, so a message that just arrived keeps it open. `null` when the
 * guard fails.
 */
export async function closeIdleConversation(
  workspaceId: string,
  conversationId: string,
  before: Instant,
): Promise<string[] | null> {
  const db = getDb();
  const draft: MessageDraft = {
    author: "system",
    event: { kind: "closed", by: "inactivity" },
  };
  return db.transaction(async (tx) => {
    const plan = db.raw.sql`
      UPDATE conversations
      SET state = 'closed',
          closed_at = clock_timestamp(),
          updated_at = GREATEST(clock_timestamp(), updated_at + interval '1 microsecond')
      WHERE id = ${conversationId}::uuid
        AND workspace_id = ${workspaceId}::uuid
        AND state = ANY(string_to_array(${OPEN_STATES.join(",")}, ','))
        AND last_message_at < ${before.toString()}::timestamptz
      RETURNING updated_at AS at`
      .returnsRow({ at: "pg/timestamptz-temporal@1" })
      .build();
    const [row] = await tx.query(plan);
    if (!row) return null;
    const at = Temporal.Instant.from(row.at.toString());
    const ids = await insertMessages(
      tx,
      workspaceId,
      conversationId,
      [draft],
      at,
    );
    await touchConversation(tx, workspaceId, conversationId, [draft], at);
    return ids;
  });
}
