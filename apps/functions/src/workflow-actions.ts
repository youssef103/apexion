import { createHash, createHmac, randomUUID } from "node:crypto";
import { Temporal } from "temporal-polyfill";
import { generateText, Output } from "ai";
import * as z from "zod";
import {
  AGENT_MODELS,
  configSchemaForKind,
  leadCapturedPayloadSchema,
  resolveMergeTokens,
  WORKFLOW_APPOINTMENT_TRANSITION_PATH,
  notificationKeys,
  WORKFLOW_SEND_EMAIL_PATH,
  WORKFLOW_SEND_MESSAGE_PATH,
  workflowAppointmentTransitionResultSchema,
  workflowSendEmailResultSchema,
  type WorkflowExtensionActionKind,
  type MergeContact,
  type WorkflowExecutionContext,
  type WorkflowNode,
} from "@systemcraft/shared";
import { dndBlockingField } from "@systemcraft/shared/contact-dnd";
import {
  appendConversationMessage,
  findContactsForChannelAddress,
  findDuplicateBookingAppointment,
  getConversationSummary,
  getCalendarConnectionMeta,
  getOrCreateAppointmentConfig,
  listAppointmentTypes,
  listBlockingAppointments,
  reserveAppointment,
  createCompany,
  createContact,
  createNote,
  createOpportunity,
  createTag,
  createTask,
  deleteContact,
  getPrimaryPipelineId,
  getWorkspaceOwner,
  listAppointmentsBetween,
  listCompanies,
  listCustomFields,
  listCustomValues,
  listContacts,
  listTags,
  consumeRateLimit,
  createNotifications,
  listNotesByContact,
  listOpportunities,
  listPipelines,
  listTasks,
  linkConversationToContact,
  mergeContacts,
  OPEN_STATES,
  readActiveContactFull,
  readContactFull,
  requestHumanForVisitor,
  setContactCustomValues,
  setContactTags,
  transitionConversation,
  updateContact,
  updateOpportunity,
  type AppointmentRecord,
  type AppointmentTypeRecord,
  type CrmContactRecord,
  type CrmContactTypeValue,
  type CrmCustomFieldTypeValue,
  type CrmOpportunityRecord,
  type CrmOpportunityStatusValue,
} from "@systemcraft/db";
import { neon } from "./ai.ts";
import {
  bookingManageUrl,
  createBookingSelfServiceToken,
  explicitStart,
  hashBookingSelfServiceToken,
  nextAvailableStart,
  workflowSchedule,
} from "./booking-actions.ts";
import { errorMessage } from "./log.ts";
import {
  fetchUrl,
  FetchUrlError,
  type FetchUrlErrorCode,
} from "./fetch-url.ts";
import { AI_PROMPTS, promptRef } from "./ai-prompts.ts";
import { PermanentStepError } from "./step-errors.ts";
import { evaluateCustomCode } from "@systemcraft/shared";

/** Failures that may succeed on a later attempt; every other fetch error is permanent. */
const RETRYABLE_FETCH_ERRORS: ReadonlySet<FetchUrlErrorCode> = new Set([
  "timeout",
  "network",
  "dns_failure",
  "bad_status",
]);

export type ActionOutcome = {
  detail: string;
  context: WorkflowExecutionContext;
};

type WorkflowActionHandlerInput = {
  workspaceId: string;
  workflowId: string;
  nodeId: string;
  context: WorkflowExecutionContext;
  config: Record<string, unknown>;
  idempotencyKey: string;
  signal?: AbortSignal;
  done: (detail: string, next?: WorkflowExecutionContext) => ActionOutcome;
};

type WorkflowActionHandler = (
  input: WorkflowActionHandlerInput,
) => Promise<ActionOutcome>;

export const WORKFLOW_EXTENSION_ACTION_HANDLERS: Record<
  WorkflowExtensionActionKind,
  WorkflowActionHandler
> = {
  contactAddTag: async ({ workspaceId, context, config, done }) => {
    const names = stringList(config["tags"]);
    if (names.length === 0) return done("No tags selected");
    const contact = await enrolledContact(workspaceId, context);
    if (!contact) return done("Add tags skipped: no enrolled contact");
    const ids = await tagIdsForNames(workspaceId, names);
    await setContactTags(workspaceId, contact.id, [
      ...contact.tags.map((tag) => tag.id),
      ...ids,
    ]);
    return done(`Added tags: ${names.join(", ")}`, {
      ...context,
      contact: {
        ...context.contact,
        tags: [...contact.tags.map((tag) => tag.name), ...names],
      },
    });
  },
  sendEmail: (input) => sendWorkflowEmail(input),
  rateLimit: (input) => applyRateLimit(input),
  internalNotification: (input) => sendInternalNotification(input),
  sendSms: (input) => sendWorkflowMessage("sms", input),
  sendWhatsapp: (input) => sendWorkflowMessage("whatsapp", input),
};

/** `{{contact.email}}`-style tokens from the enrolled contact and run values. */
export function fillWorkflowTokens(
  template: string,
  context: WorkflowExecutionContext,
): string {
  return template.replace(
    /\{\{\s*(contact|values)\.([A-Za-z0-9_]+)\s*\}\}/g,
    (_match, scope: string, key: string) => {
      const source: Record<string, unknown> =
        scope === "contact" ? context.contact : context.values;
      const value = source[key];
      if (value === undefined || value === null) return "";
      return Array.isArray(value) ? value.join(", ") : String(value);
    },
  );
}

/** What the run itself knows about the contact, for a run with no CRM record yet. */
function runContact(context: WorkflowExecutionContext): MergeContact {
  const { contact } = context;
  const name =
    text(contact["name"] ?? contact["fullName"]) ||
    [text(contact["firstName"]), text(contact["lastName"])]
      .filter(Boolean)
      .join(" ");
  const email = text(contact["email"]);
  const phone = text(contact["phone"]);
  return {
    name,
    emails: email ? [{ value: email }] : [],
    phones: phone ? [{ value: phone }] : [],
  };
}

/**
 * Fills the text an action writes or sends, with the same merge fields as the
 * rest of the app (`{{contact.first_name | there}}`, custom fields, custom
 * values), from the enrolled contact's CRM record. What the run knows about the
 * contact (its trigger data) fills in what the record lacks, and the older
 * `{{contact.email}}` / `{{values.x}}` tokens still work after.
 */
async function workflowMerger(
  workspaceId: string,
  context: WorkflowExecutionContext,
  /** The texts about to be filled: with no `{{` in any, nothing is read. */
  ...templates: string[]
): Promise<(template: string, singleLine?: boolean) => string> {
  if (!templates.some((template) => template.includes("{{"))) {
    return (template) => template;
  }
  const [record, customFields, customValues] = await Promise.all([
    enrolledContact(workspaceId, context),
    listCustomFields(workspaceId),
    listCustomValues(workspaceId),
  ]);
  const known = runContact(context);
  const contact: MergeContact = record
    ? {
        ...record,
        emails: record.emails.length > 0 ? record.emails : (known.emails ?? []),
        phones: record.phones.length > 0 ? record.phones : (known.phones ?? []),
      }
    : known;
  return (template, singleLine = false) =>
    fillWorkflowTokens(
      resolveMergeTokens(template, {
        contact,
        customFields: customFields ?? [],
        customValues: customValues ?? [],
        onMissing: "fallback",
        singleLine,
      }),
      context,
    );
}

/**
 * Whether a messaging action honors Do Not Disturb. On unless turned off;
 * an action saved before the toggle existed respects DND too.
 */
function respectsDnd(config: Record<string, unknown>): boolean {
  return config["respectDnd"] !== false;
}

/** True when a contact with this email address has email DND on (or all channels). */
async function emailDndBlocks(
  workspaceId: string,
  address: string,
): Promise<boolean> {
  const ids = await findContactsForChannelAddress(
    workspaceId,
    "email",
    address,
  );
  for (const id of ids) {
    const contact = await readActiveContactFull(workspaceId, id);
    if (contact && dndBlockingField(contact, "email")) return true;
  }
  return false;
}

/** The conversation's channel when its linked contact has DND on for it, else null. */
async function conversationDndBlock(
  workspaceId: string,
  conversationId: string,
): Promise<string | null> {
  const summary = await getConversationSummary(workspaceId, conversationId);
  if (!summary?.crmContactId) return null;
  // A deleted contact's switches don't count, as in the Inbox.
  const contact = await readActiveContactFull(
    workspaceId,
    summary.crmContactId,
  );
  if (!contact) return null;
  return dndBlockingField(contact, summary.visitor.channel)
    ? summary.visitor.channel
    : null;
}

async function sendWorkflowEmail({
  workspaceId,
  context,
  config,
  idempotencyKey,
  signal,
  done,
}: WorkflowActionHandlerInput): Promise<ActionOutcome> {
  const merge = await workflowMerger(
    workspaceId,
    context,
    text(config["to"]) || "{{contact.email}}",
    text(config["subject"]),
    typeof config["body"] === "string" ? config["body"] : "",
  );
  const to = merge(text(config["to"]) || "{{contact.email}}", true).trim();
  const subject = merge(text(config["subject"]), true).trim();
  const body = merge(typeof config["body"] === "string" ? config["body"] : "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
    return done("Send email skipped: no valid recipient address on this run");
  }
  // The message is rich text, so "<p></p>" is as empty as "".
  const visibleBody = body
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .trim();
  if (!subject || !visibleBody) {
    return done("Send email skipped: the subject or message is empty");
  }
  if (respectsDnd(config) && (await emailDndBlocks(workspaceId, to))) {
    return done(
      "Send email skipped: the contact has Do Not Disturb on for email",
    );
  }
  const secret = process.env["FUNCTIONS_SECRET"];
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!secret || !origin) throw new Error("Workflow email is not configured");
  const raw = JSON.stringify({
    workspaceId,
    idempotencyKey,
    mailbox: text(config["mailbox"]),
    to,
    subject: subject.slice(0, 300),
    body: body.slice(0, 50_000),
    expiresAt: Date.now() + 55_000,
  });
  const response = await fetch(new URL(WORKFLOW_SEND_EMAIL_PATH, origin), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-systemcraft-signature": createHmac("sha256", secret)
        .update(`workflow-send-email:${raw}`)
        .digest("hex"),
    },
    body: raw,
    redirect: "error",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(30_000)])
      : AbortSignal.timeout(30_000),
  });
  if (!response.ok)
    throw new Error(`Send email was not accepted (${response.status})`);
  const result = workflowSendEmailResultSchema.parse(await response.json());
  if (result.status === "failed") throw new Error(result.detail);
  return done(result.detail);
}

/**
 * Sends a text through the workspace's SMS or WhatsApp channel. The web route
 * owns the provider call and allows one attempt per step.
 */
async function sendWorkflowMessage(
  channel: "sms" | "whatsapp",
  {
    workspaceId,
    context,
    config,
    idempotencyKey,
    signal,
    done,
  }: WorkflowActionHandlerInput,
): Promise<ActionOutcome> {
  const label = channel === "sms" ? "SMS" : "WhatsApp";
  const merge = await workflowMerger(
    workspaceId,
    context,
    text(config["to"]) || "{{contact.phone}}",
    text(config["message"]),
  );
  const to = merge(text(config["to"]) || "{{contact.phone}}", true).trim();
  const body = merge(text(config["message"])).trim();
  if (to.replace(/\D/g, "").length < 8) {
    return done(`Send ${label} skipped: no valid phone number on this run`);
  }
  if (!body) return done(`Send ${label} skipped: the message is empty`);
  if (respectsDnd(config)) {
    const ids = await findContactsForChannelAddress(workspaceId, channel, to);
    for (const id of ids) {
      const contact = await readActiveContactFull(workspaceId, id);
      if (contact && dndBlockingField(contact, channel)) {
        return done(
          `Send ${label} skipped: the contact has Do Not Disturb on for ${label}`,
        );
      }
    }
  }
  const secret = process.env["FUNCTIONS_SECRET"];
  const origin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!secret || !origin)
    throw new Error(`Workflow ${label} is not configured`);
  const raw = JSON.stringify({
    workspaceId,
    idempotencyKey,
    channel,
    to,
    body: body.slice(0, 1600),
    expiresAt: Date.now() + 55_000,
  });
  const response = await fetch(new URL(WORKFLOW_SEND_MESSAGE_PATH, origin), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-systemcraft-signature": createHmac("sha256", secret)
        .update(`workflow-send-message:${raw}`)
        .digest("hex"),
    },
    body: raw,
    redirect: "error",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(30_000)])
      : AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`Send ${label} was not accepted (${response.status})`);
  }
  const result = workflowSendEmailResultSchema.parse(await response.json());
  // The route allows one send attempt per step, so a retry could only report
  // "already attempted" and hide the real error: fail the step for good.
  if (result.status === "failed") throw new PermanentStepError(result.detail);
  return done(result.detail);
}

/**
 * Notifies the workspace's team. Written straight to the notification list
 * (not through the swallow-errors helper) so a failure shows on the step.
 */
async function sendInternalNotification({
  workspaceId,
  workflowId,
  context,
  config,
  done,
}: WorkflowActionHandlerInput): Promise<ActionOutcome> {
  const merge = await workflowMerger(
    workspaceId,
    context,
    text(config["title"]),
    text(config["message"]),
  );
  const title = merge(text(config["title"]), true).trim().slice(0, 120);
  const message = merge(text(config["message"])).trim().slice(0, 500);
  if (!title) return done("Internal notification skipped: the title is empty");
  if (!UUID.test(workflowId)) {
    return done("Internal notification skipped: no workflow to link to");
  }
  const records = await createNotifications(workspaceId, {
    type: "workflow_notification",
    ...notificationKeys("workflow_notification"),
    params: { title, message },
    entityType: "workflow",
    entityId: workflowId,
  });
  if (
    records.length > 0 &&
    process.env["REALTIME_URL"] &&
    process.env["REALTIME_PUBLISH_SECRET"]
  ) {
    const { publishWorkspaceEvent } = await import("./realtime.ts");
    await publishWorkspaceEvent(workspaceId, {
      type: "notification.created",
    }).catch(() => undefined);
  }
  return done(
    records.length > 0
      ? `Notified ${records.length} team member${records.length === 1 ? "" : "s"}`
      : "Internal notification skipped: no team member to notify",
  );
}

/**
 * Lets a set number of runs through per period. Over the limit, the run is
 * marked and `advance` ends it at this step. The counter is the shared
 * Postgres window, so every worker counts together.
 */
async function applyRateLimit({
  workspaceId,
  workflowId,
  nodeId,
  context,
  config,
  done,
}: WorkflowActionHandlerInput): Promise<ActionOutcome> {
  const limit = Math.min(
    100_000,
    Math.max(1, Math.floor(number(config["limit"])) || 10),
  );
  const hours = Math.min(
    720,
    Math.max(1, Math.floor(number(config["perHours"])) || 24),
  );
  const perContact = text(config["scope"]).startsWith("Each");
  const who = perContact
    ? text(
        [
          context.values["contactId"],
          context.contact["id"],
          context.contact["email"],
        ].find((value) => typeof value === "string" && value.length > 0),
      )
    : "";
  const next = (limited: boolean): WorkflowExecutionContext => ({
    ...context,
    values: { ...context.values, rateLimited: limited },
  });
  // Counting a contactless run per contact would pool every such run into
  // one shared counter; let it through and say why instead.
  if (perContact && !who) {
    return done(
      "Rate limit not applied: this run has no contact to count",
      next(false),
    );
  }
  const decision = await consumeRateLimit({
    // Scoped to the workflow: a duplicated or imported workflow keeps its
    // node ids, and must not share a counter with the original.
    key: `workflow-rate:${workspaceId}:${workflowId}:${nodeId}:${who}`,
    limit,
    windowMs: hours * 60 * 60 * 1000,
  });
  if (decision === "unavailable") {
    return done(
      "Rate limit not enforced: the limiter is unavailable",
      next(false),
    );
  }
  if (decision.allowed) return done("Within the rate limit", next(false));
  return done(
    `Rate limit reached (${limit} per ${hours} hour${hours === 1 ? "" : "s"}); this run ends here`,
    next(true),
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Hidden tag on created rows so a replayed step never duplicates a write. */
function marker(idempotencyKey: string): string {
  return `[workflow:${createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 32)}]`;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function number(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).filter((item) => item.length > 0);
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

const CONTACT_TYPES: readonly CrmContactTypeValue[] = [
  "lead",
  "customer",
  "prospect",
  "partner",
  "vendor",
];

/** The trigger payload is untrusted JSON; only its validated shape is used. */
function leadFromTrigger(context: WorkflowExecutionContext) {
  return leadCapturedPayloadSchema.safeParse(context.trigger.data);
}

function contactIdFromContext(
  context: WorkflowExecutionContext,
): string | null {
  return (
    [context.values["contactId"], context.contact["id"]].find(
      (value): value is string => typeof value === "string" && UUID.test(value),
    ) ?? null
  );
}

type ParsedFieldValue =
  { ok: true; value: string } | { ok: false; error: string };

/** Validates a workflow value against the field's real type before writing it. */
function parseCustomFieldValue(
  raw: string,
  type: CrmCustomFieldTypeValue,
  options: readonly string[] | null,
): ParsedFieldValue {
  if (type === "number") {
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value)) {
      return { ok: false, error: `${raw || "empty"} isn't a number` };
    }
    return { ok: true, value: String(value) };
  }
  if (type === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) {
      return {
        ok: false,
        error: `${raw || "empty"} isn't a date (YYYY-MM-DD)`,
      };
    }
    return { ok: true, value: raw };
  }
  if (type === "select") {
    const match = (options ?? []).find(
      (option) => option.toLowerCase() === raw.toLowerCase(),
    );
    if (!match) {
      return {
        ok: false,
        error: `${raw || "empty"} isn't one of the field's options`,
      };
    }
    return { ok: true, value: match };
  }
  if (raw.length > 1000) {
    return { ok: false, error: "the value is longer than 1000 characters" };
  }
  return { ok: true, value: raw };
}

/** The contact key from an enroll job is a contact id for contact triggers. */
export async function resolveContactKey(
  workspaceId: string,
  key: string,
): Promise<string | null> {
  if (!UUID.test(key)) return null;
  return (await readContactFull(workspaceId, key))?.id ?? null;
}

/** Resolves the enrolled contact without trusting client-supplied names alone. */
async function enrolledContact(
  workspaceId: string,
  context: WorkflowExecutionContext,
): Promise<CrmContactRecord | null> {
  const id = [context.values["contactId"], context.contact["id"]].find(
    (value): value is string => typeof value === "string" && UUID.test(value),
  );
  if (id) return await readContactFull(workspaceId, id);
  const name = text(context.contact["name"] ?? context.contact["fullName"]);
  if (!name) return null;
  const contacts = await listContacts(workspaceId);
  return (
    contacts.find(
      (contact) => contact.name.toLowerCase() === name.toLowerCase(),
    ) ?? null
  );
}

function withContactId(
  context: WorkflowExecutionContext,
  contactId: string,
): WorkflowExecutionContext {
  return {
    ...context,
    values: { ...context.values, contactId },
  };
}

async function tagIdsForNames(
  workspaceId: string,
  names: string[],
): Promise<string[]> {
  if (names.length === 0) return [];
  const tags = await listTags(workspaceId);
  const ids: string[] = [];
  for (const name of [...new Set(names)]) {
    const existing = tags.find(
      (tag) => tag.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) {
      ids.push(existing.id);
      continue;
    }
    const created = await createTag(workspaceId, { name });
    tags.push(created);
    ids.push(created.id);
  }
  return ids;
}

async function findOpportunityForContact(
  workspaceId: string,
  contact: CrmContactRecord | null,
): Promise<CrmOpportunityRecord | null> {
  const items = await listOpportunities(workspaceId);
  if (contact) {
    const linked = items.find((item) => item.primaryContactId === contact.id);
    if (linked) return linked;
  }
  return items[0] ?? null;
}

async function findAppointment(
  workspaceId: string,
  context: WorkflowExecutionContext,
  contact: CrmContactRecord | null,
): Promise<AppointmentRecord | null> {
  const explicit = [
    context.values["appointmentId"],
    context.trigger.data["appointmentId"],
  ].find(
    (value): value is string => typeof value === "string" && UUID.test(value),
  );
  if (explicit) {
    const now = Temporal.Now.instant();
    const year = { seconds: 365 * 86_400 };
    const found = (
      await listAppointmentsBetween(
        workspaceId,
        now.subtract(year),
        now.add(year),
      )
    ).find((item) => item.id === explicit);
    if (found) return found;
  }
  const email = text(
    contact?.emails[0]?.value ?? context.contact["email"],
  ).toLowerCase();
  const name = text(contact?.name ?? context.contact["fullName"]).toLowerCase();
  if (!email && !name) return null;
  const now = Temporal.Now.instant();
  const year = { seconds: 365 * 86_400 };
  const appointments = await listAppointmentsBetween(
    workspaceId,
    now.subtract(year),
    now.add(year),
  );
  return (
    appointments.find(
      (item) =>
        (Boolean(email) && item.visitorEmail.toLowerCase() === email) ||
        (Boolean(name) && item.visitorName.toLowerCase() === name),
    ) ?? null
  );
}

type BookingSetup = {
  type: AppointmentTypeRecord;
  start: Temporal.Instant;
};

type BookingSetupResult = BookingSetup | { error: string };

function bookingError(value: BookingSetupResult): value is { error: string } {
  return "error" in value;
}

/** Resolves the configured type and a real slot from the workspace's own rules. */
async function prepareBooking(
  workspaceId: string,
  config: Record<string, unknown>,
): Promise<BookingSetupResult> {
  const typeRef = text(config["type"]);
  const active = (await listAppointmentTypes(workspaceId)).filter(
    (type) => type.archivedAt === null,
  );
  const type =
    typeRef && typeRef !== "any" && typeRef !== "Any type"
      ? (active.find((item) => item.id === typeRef) ?? null)
      : (active[0] ?? null);
  if (!type) return { error: "no active appointment type in this workspace" };

  const settings = await getOrCreateAppointmentConfig(workspaceId);
  const schedule = workflowSchedule(settings.schedule);
  if (!schedule) return { error: "the booking schedule isn't configured" };

  const date = text(config["date"]);
  const time = text(config["time"]);
  if (
    text(config["when"]).toLowerCase().startsWith("specific") &&
    date &&
    time
  ) {
    const start = explicitStart({ date, time, timezone: schedule.timezone });
    if (!start)
      return { error: "the configured date/time isn't a valid local time" };
    const local = start.toZonedDateTimeISO(schedule.timezone);
    const inHours = schedule.intervals.some((interval) => {
      if (interval.day !== local.dayOfWeek % 7) return false;
      const [hours, minutes] = [local.hour, local.minute];
      const at = hours * 60 + minutes;
      const openAt =
        Number(interval.open.slice(0, 2)) * 60 + Number(interval.open.slice(3));
      const closeAt =
        Number(interval.close.slice(0, 2)) * 60 +
        Number(interval.close.slice(3));
      return at >= openAt && at + type.durationMinutes <= closeAt;
    });
    if (!inHours) {
      return { error: "the configured date/time is outside the booking hours" };
    }
    const now = Temporal.Now.instant();
    const seconds = start.epochMilliseconds - now.epochMilliseconds;
    if (seconds < settings.minNoticeMinutes * 60_000) {
      return { error: "the configured date/time is inside the minimum notice" };
    }
    if (seconds > settings.horizonDays * 86_400_000) {
      return {
        error: "the configured date/time is outside the booking window",
      };
    }
    return { type, start };
  }

  const now = Temporal.Now.instant();
  const horizonEnd = now.add({ seconds: 90 * 86_400 });
  const busy = (
    await listBlockingAppointments(workspaceId, now, horizonEnd)
  ).map((item) => ({
    start: Temporal.Instant.from(item.startAt),
    end: Temporal.Instant.from(item.endAt),
  }));
  const start = nextAvailableStart({
    schedule,
    durationMinutes: type.durationMinutes,
    horizonDays: settings.horizonDays,
    minNoticeMinutes: settings.minNoticeMinutes,
    now,
    busy,
  });
  if (!start) return { error: "no available slot in the booking window" };
  return { type, start };
}

function manageLinkFor(
  workspaceId: string,
  appointment: AppointmentRecord,
): string {
  const token = createBookingSelfServiceToken({
    appointmentId: appointment.id,
    workspaceId,
    issuedAt: appointment.createdAt,
  });
  return bookingManageUrl(token);
}

/** Reuses a row written by an earlier run of the same workflow step. */
async function findWorkflowAppointment(
  workspaceId: string,
  tag: string,
): Promise<AppointmentRecord | null> {
  const now = Temporal.Now.instant();
  const rows = await listAppointmentsBetween(
    workspaceId,
    now.subtract({ seconds: 86_400 }),
    now.add({ seconds: 365 * 86_400 }),
  );
  return rows.find((item) => item.notes?.includes(tag)) ?? null;
}

async function generate(
  prompt: string,
  system: string,
  model?: string,
  signal?: AbortSignal,
): Promise<string> {
  const id = model && !/\s/.test(model) ? model : AGENT_MODELS.answer.id;
  const result = await generateText({
    model: neon()(id),
    system,
    prompt,
    maxOutputTokens: 2_000,
    providerOptions: { openai: { reasoningEffort: "none" } },
    ...(signal ? { abortSignal: signal } : {}),
  });
  return result.text.trim();
}

/** Applies one action. Replay is gated by the recorded step result in workflows.ts. */
export async function applyWorkflowAction(
  workspaceId: string,
  node: WorkflowNode,
  context: WorkflowExecutionContext,
  runId: string,
  idempotencyKey: string,
  signal?: AbortSignal,
  workflowId = "",
): Promise<ActionOutcome> {
  void runId;
  const config = configSchemaForKind(node.kind).parse(node.config);
  const done = (
    detail: string,
    next: WorkflowExecutionContext = context,
  ): ActionOutcome => ({
    detail,
    context: next,
  });

  const handler =
    WORKFLOW_EXTENSION_ACTION_HANDLERS[
      node.kind as WorkflowExtensionActionKind
    ];
  if (handler) {
    return handler({
      workspaceId,
      workflowId,
      nodeId: node.id,
      context,
      config,
      idempotencyKey,
      signal,
      done,
    });
  }

  switch (node.kind) {
    case "contactRemoveTag": {
      const names = stringList(config["tags"]);
      const contact = await enrolledContact(workspaceId, context);
      if (!contact) return done("Remove tags skipped: no enrolled contact");
      const lowered = new Set(names.map((name) => name.toLowerCase()));
      const next = contact.tags.filter(
        (tag) => !lowered.has(tag.name.toLowerCase()),
      );
      await setContactTags(
        workspaceId,
        contact.id,
        next.map((tag) => tag.id),
      );
      return done(`Removed tags: ${names.join(", ")}`, {
        ...context,
        contact: { ...context.contact, tags: next.map((tag) => tag.name) },
      });
    }
    case "webhook":
    case "customWebhook": {
      const url = text(config["url"]);
      let requestUrl: URL;
      try {
        requestUrl = new URL(url);
      } catch {
        return done("Webhook skipped: no valid URL");
      }
      if (
        (requestUrl.protocol !== "http:" && requestUrl.protocol !== "https:") ||
        requestUrl.username ||
        requestUrl.password
      )
        return done("Webhook skipped: no valid URL");
      const methodValue = text(config["method"]).toUpperCase();
      const methods = [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "HEAD",
        "OPTIONS",
      ] as const;
      const method =
        methods.find((candidate) => candidate === methodValue) ?? "POST";
      const queryParams = config["queryParams"];
      if (Array.isArray(queryParams)) {
        for (const item of queryParams) {
          if (!item || typeof item !== "object") continue;
          const row = item as Record<string, unknown>;
          const key = text(row["key"]);
          if (key) requestUrl.searchParams.append(key, text(row["value"]));
        }
      }
      const configuredHeaders = config["headers"];
      const headers: Record<string, string> = {};
      if (Array.isArray(configuredHeaders)) {
        for (const item of configuredHeaders) {
          if (!item || typeof item !== "object") continue;
          const row = item as Record<string, unknown>;
          const key = text(row["key"]);
          if (key) headers[key] = text(row["value"]);
        }
      }
      const body = typeof config["body"] === "string" ? config["body"] : "";
      if (
        (body || method === "POST") &&
        !Object.keys(headers).some(
          (key) => key.toLowerCase() === "content-type",
        )
      ) {
        headers["Content-Type"] = "application/json";
      }
      // Retries reuse the same Idempotency-Key, so the receiver can dedupe.
      headers["Idempotency-Key"] = idempotencyKey;
      try {
        const response = await fetchUrl(requestUrl.toString(), {
          method,
          ...(method === "GET" || method === "HEAD"
            ? {}
            : {
                body:
                  body ||
                  (method === "POST"
                    ? JSON.stringify({ contact: context.contact })
                    : ""),
              }),
          headers,
          maxBytes: 16_384,
          timeoutMs: 10_000,
          signal,
        });
        const responseText = new TextDecoder().decode(response.bytes);
        let responseBody: unknown = responseText;
        try {
          responseBody = JSON.parse(responseText);
        } catch {
          // Non-JSON responses remain available as text.
        }
        return done(`Webhook returned ${response.status}`, {
          ...context,
          values: {
            ...context.values,
            webhookResponse: {
              status: response.status,
              contentType: response.contentType,
              ...(response.headers ? { headers: response.headers } : {}),
              body: responseBody,
            },
          },
        });
      } catch (error) {
        if (
          error instanceof FetchUrlError &&
          !RETRYABLE_FETCH_ERRORS.has(error.code)
        ) {
          throw new PermanentStepError(`Webhook refused: ${error.message}`);
        }
        throw error;
      }
    }
    case "ifElse":
      return done("Condition evaluated");
    case "wait":
      return done("Wait scheduled");
    case "contactCreate": {
      const name = text(config["name"]);
      if (!name) return done("Create contact requires a name");
      const source = marker(idempotencyKey);
      const contacts = await listContacts(workspaceId);
      const existing = contacts.find((contact) => contact.source === source);
      if (existing) {
        return done(
          `Contact ${name} already created (idempotent replay)`,
          withContactId(context, existing.id),
        );
      }
      const enrolled = await enrolledContact(workspaceId, context);
      const created = await createContact(workspaceId, {
        name,
        companyId: enrolled?.companyId ?? null,
        source,
        ...(text(config["email"])
          ? { emails: [{ value: text(config["email"]) }] }
          : {}),
        ...(text(config["phone"])
          ? { phones: [{ value: text(config["phone"]) }] }
          : {}),
      });
      return done(
        `Created contact ${name}`,
        withContactId(context, created.id),
      );
    }
    case "leadContactCreate": {
      const parsed = leadFromTrigger(context);
      if (!parsed.success) {
        return done("Create contact from lead skipped: invalid lead details");
      }
      const lead = parsed.data;
      const source = marker(idempotencyKey);
      const conversationId = lead.conversationId;
      const contacts = await listContacts(workspaceId);
      const replayed = contacts.find((contact) => contact.source === source);
      if (replayed) {
        if (conversationId) {
          await linkConversationToContact(
            workspaceId,
            conversationId,
            replayed.id,
          );
        }
        return done(
          `Contact ${replayed.name} already created (idempotent replay)`,
          withContactId(context, replayed.id),
        );
      }
      const byEmail = contacts.find((contact) =>
        contact.emails.some(
          (email) => email.value.toLowerCase() === lead.email.toLowerCase(),
        ),
      );
      if (byEmail) {
        if (conversationId) {
          await linkConversationToContact(
            workspaceId,
            conversationId,
            byEmail.id,
          );
        }
        return done(
          `Contact ${byEmail.name} already exists for ${lead.email}`,
          withContactId(context, byEmail.id),
        );
      }
      const configuredType = text(config["contactType"]).toLowerCase();
      const type =
        CONTACT_TYPES.find((item) => item === configuredType) ?? "lead";
      const created = await createContact(workspaceId, {
        companyId: null,
        name: lead.name,
        source,
        type,
        emails: [{ value: lead.email }],
        ...(lead.phone ? { phones: [{ value: lead.phone }] } : {}),
      });
      const tag = marker(`${idempotencyKey}:source`);
      const visitorId = text(context.trigger.data["visitorId"]);
      const rawConversationId = text(context.trigger.data["conversationId"]);
      if (conversationId) {
        await linkConversationToContact(
          workspaceId,
          conversationId,
          created.id,
        );
      }
      await createNote(workspaceId, {
        title: "Lead source",
        body: [
          visitorId ? `Visitor: ${visitorId}` : "",
          rawConversationId ? `Conversation: ${rawConversationId}` : "",
          tag,
        ]
          .filter(Boolean)
          .join("\n"),
        contactIds: [created.id],
      });
      const names = stringList(config["tags"]);
      if (names.length > 0) {
        const ids = await tagIdsForNames(workspaceId, names);
        if (ids.length > 0) await setContactTags(workspaceId, created.id, ids);
      }
      return done(
        `Created contact ${created.name} from lead`,
        withContactId(context, created.id),
      );
    }
    case "leadCompanyCreate": {
      const parsed = leadFromTrigger(context);
      if (!parsed.success) {
        return done("Create company from lead skipped: invalid lead details");
      }
      const companyName = parsed.data.company?.trim();
      if (!companyName) {
        return done("Create company from lead skipped: no company in the lead");
      }
      const contactId = contactIdFromContext(context);
      if (!contactId) {
        return done("Create company from lead skipped: no contact to link");
      }
      const contact = await readContactFull(workspaceId, contactId);
      if (!contact) {
        return done("Create company from lead skipped: contact not found");
      }
      const companies = await listCompanies(workspaceId);
      const company =
        companies.find(
          (item) => item.name.toLowerCase() === companyName.toLowerCase(),
        ) ??
        (await createCompany(workspaceId, {
          name: companyName,
          ...(parsed.data.email ? { email: parsed.data.email } : {}),
        }));
      if (contact.companyId === company.id) {
        return done(`Contact already linked to ${company.name}`, context);
      }
      await updateContact(workspaceId, contact.id, { companyId: company.id });
      return done(`Linked ${contact.name} to ${company.name}`, {
        ...context,
        values: {
          ...context.values,
          contactId: contact.id,
          companyId: company.id,
        },
      });
    }
    case "contactFind": {
      const value = text(config["value"]).toLowerCase();
      if (!value) return done("Find contact requires a value");
      const filter = text(
        config["filter"] ?? config["name"] ?? "Name",
      ).toLowerCase();
      const contacts = await listContacts(workspaceId);
      const found =
        contacts.find((contact) => {
          if (filter === "email")
            return contact.emails.some((item) =>
              item.value.toLowerCase().includes(value),
            );
          if (filter === "phone")
            return contact.phones.some((item) =>
              item.value.toLowerCase().includes(value),
            );
          return contact.name.toLowerCase().includes(value);
        }) ?? null;
      return done(
        found ? `Found contact ${found.name}` : `No contact matching ${value}`,
        {
          ...context,
          values: { ...context.values, contactId: found?.id ?? "" },
        },
      );
    }
    case "contactUpdateField": {
      const contact = await enrolledContact(workspaceId, context);
      if (!contact) return done("Update contact skipped: no enrolled contact");
      const field = text(config["field"]).toLowerCase();
      const value = text(config["value"]);
      const patch: Parameters<typeof updateContact>[2] = {};
      if (field === "email") patch.emails = value ? [{ value }] : [];
      else if (field === "phone") patch.phones = value ? [{ value }] : [];
      else if (field === "company") {
        const companies = await listCompanies(workspaceId);
        const company = companies.find(
          (item) => item.name.toLowerCase() === value.toLowerCase(),
        );
        if (!company)
          return done(`Update contact skipped: no company named ${value}`);
        patch.companyId = company.id;
      } else {
        return done(`Update contact skipped: unsupported field ${field}`);
      }
      await updateContact(workspaceId, contact.id, patch);
      return done(
        `Set ${field} on ${contact.name}`,
        withContactId(context, contact.id),
      );
    }
    case "updateCustomValue": {
      const contact = await enrolledContact(workspaceId, context);
      if (!contact)
        return done("Set custom value skipped: no enrolled contact");
      const fieldRef = text(config["field"] ?? config["name"]);
      if (
        !fieldRef ||
        fieldRef.toLowerCase() === "custom value" ||
        fieldRef === "value"
      ) {
        return done(
          "Set custom value skipped: choose a field in the step settings",
        );
      }
      const raw = text(config["value"]);

      if (fieldRef.startsWith("standard:")) {
        const fieldName = fieldRef.slice("standard:".length);
        const patch: Parameters<typeof updateContact>[2] = {};
        if (fieldName === "email") {
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw)) {
            return done("Set custom value skipped: invalid email address");
          }
          patch.emails = [{ value: raw }];
        } else if (fieldName === "phone") {
          if (!/^\+?[0-9][0-9 ()/.-]{3,19}$/.test(raw)) {
            return done("Set custom value skipped: invalid phone number");
          }
          patch.phones = [{ value: raw }];
        } else if (fieldName === "company") {
          const companies = await listCompanies(workspaceId);
          const company = companies.find(
            (item) => item.name.toLowerCase() === raw.toLowerCase(),
          );
          if (!company)
            return done(`Set custom value skipped: no company named ${raw}`);
          patch.companyId = company.id;
        } else if (fieldName === "name") {
          if (!raw)
            return done("Set custom value skipped: name can't be empty");
          patch.name = raw;
        } else {
          return done(
            `Set custom value skipped: unsupported standard field ${fieldName}`,
          );
        }
        await updateContact(workspaceId, contact.id, patch);
        return done(
          `Set ${fieldName} on ${contact.name}`,
          withContactId(context, contact.id),
        );
      }

      const fields = await listCustomFields(workspaceId);
      const field =
        fields.find((item) => item.id === fieldRef) ??
        fields.find(
          (item) =>
            item.slug === fieldRef ||
            item.name.toLowerCase() === fieldRef.toLowerCase(),
        );
      if (!field) {
        return done(
          `Set custom value skipped: field ${fieldRef} not found in this workspace`,
        );
      }
      if (field.archivedAt) {
        return done(`Set custom value skipped: ${field.name} is archived`);
      }
      const parsed = parseCustomFieldValue(raw, field.type, field.options);
      if (!parsed.ok) {
        return done(
          `Set custom value skipped: ${field.name} — ${parsed.error}`,
        );
      }
      await setContactCustomValues(workspaceId, contact.id, [
        { fieldId: field.id, value: parsed.value },
      ]);
      return done(`Set ${field.name} to ${parsed.value}`, {
        ...context,
        values: {
          ...context.values,
          [field.slug]: parsed.value,
          contactId: contact.id,
        },
      });
    }
    case "contactAssignUser": {
      const contact = await enrolledContact(workspaceId, context);
      if (!contact) return done("Assign contact skipped: no enrolled contact");
      const owner = await getWorkspaceOwner(workspaceId);
      if (!owner) return done("Assign contact skipped: workspace has no owner");
      await updateContact(workspaceId, contact.id, { ownerId: owner.id });
      return done(
        `Assigned ${contact.name} to ${owner.name}`,
        withContactId(context, contact.id),
      );
    }
    case "contactAddNote":
    case "bookingNote": {
      const contact = await enrolledContact(workspaceId, context);
      if (!contact) return done("Add note skipped: no enrolled contact");
      const tag = marker(idempotencyKey);
      const existing = await listNotesByContact(workspaceId, contact.id);
      if (existing.some((note) => (note.body ?? "").includes(tag))) {
        return done(
          "Note already added (idempotent replay)",
          withContactId(context, contact.id),
        );
      }
      const merge = await workflowMerger(
        workspaceId,
        context,
        text(config["title"]),
        text(config["body"] ?? config["note"]),
      );
      const title = merge(text(config["title"]), true);
      const body = merge(text(config["body"] ?? config["note"]));
      await createNote(workspaceId, {
        ...(title ? { title } : {}),
        body: `${body}${body ? "\n\n" : ""}${tag}`,
        contactIds: [contact.id],
      });
      return done(
        `Added note ${title || body}`,
        withContactId(context, contact.id),
      );
    }
    case "contactAddTask": {
      const contact = await enrolledContact(workspaceId, context);
      if (!contact) return done("Add task skipped: no enrolled contact");
      const tag = marker(idempotencyKey);
      const existing = await listTasks(workspaceId, { view: "all" });
      if (existing.some((task) => (task.description ?? "").includes(tag))) {
        return done(
          "Task already added (idempotent replay)",
          withContactId(context, contact.id),
        );
      }
      const title = (
        await workflowMerger(workspaceId, context, text(config["title"]))
      )(text(config["title"]), true);
      if (!title) return done("Add task skipped: no title");
      const amount = number(config["dueIn"]);
      const unit = text(config["unit"]) === "hours" ? "hours" : "days";
      const dueAt =
        amount > 0
          ? Temporal.Now.instant().add({
              seconds: amount * (unit === "hours" ? 3_600 : 86_400),
            })
          : null;
      await createTask(workspaceId, {
        title,
        description: tag,
        ...(dueAt ? { dueAt } : {}),
        contactIds: [contact.id],
      });
      return done(
        `Added task ${title}${dueAt ? ` due in ${String(amount)} ${unit}` : ""}`,
        withContactId(context, contact.id),
      );
    }
    case "contactDelete": {
      const contact = await enrolledContact(workspaceId, context);
      if (!contact) return done("Delete contact skipped: already gone");
      await deleteContact(workspaceId, contact.id);
      return done(`Deleted contact ${contact.name}`, {
        ...context,
        values: { ...context.values, contactId: "" },
      });
    }
    case "contactMerge": {
      const sourceName = text(config["source"]).toLowerCase();
      const targetName = text(config["target"]).toLowerCase();
      if (!sourceName || !targetName || sourceName === targetName) {
        return done("Merge contacts skipped: need two different contacts");
      }
      const contacts = await listContacts(workspaceId);
      const source = contacts.find(
        (item) => item.name.toLowerCase() === sourceName,
      );
      const target = contacts.find(
        (item) => item.name.toLowerCase() === targetName,
      );
      if (!source || !target)
        return done("Merge contacts skipped: contact not found");
      await mergeContacts(workspaceId, target.id, source.id, {});
      return done(
        `Merged ${source.name} into ${target.name}`,
        withContactId(context, target.id),
      );
    }
    case "opportunityCreate": {
      const title = text(config["title"]);
      if (!title) return done("Create opportunity skipped: no title");
      const source = marker(idempotencyKey);
      const existing = (await listOpportunities(workspaceId)).find(
        (item) => item.source === source,
      );
      if (existing)
        return done(
          `Opportunity ${title} already created (idempotent replay)`,
          context,
        );
      const contact = await enrolledContact(workspaceId, context);
      const companies = await listCompanies(workspaceId);
      const company = contact?.companyId
        ? companies.find((item) => item.id === contact.companyId)
        : companies[0];
      if (!company)
        return done("Create opportunity skipped: workspace has no company");
      const pipelines = await listPipelines(workspaceId);
      const pipelineId =
        (await getPrimaryPipelineId(workspaceId)) ?? pipelines[0]?.id;
      const pipeline = pipelines.find((item) => item.id === pipelineId);
      const stage = pipeline?.stages
        .slice()
        .sort((a, b) => a.position - b.position)[0];
      if (!stage) return done("Create opportunity skipped: no pipeline stage");
      const created = await createOpportunity(workspaceId, {
        companyId: company.id,
        stageId: stage.id,
        title,
        source,
        ...(text(config["pipeline"]) &&
        text(config["pipeline"]) !== "Default pipeline"
          ? { businessName: text(config["pipeline"]) }
          : {}),
        ...(number(config["amount"]) > 0
          ? { amount: number(config["amount"]) }
          : {}),
        ...(contact ? { primaryContactId: contact.id } : {}),
      });
      return done(`Created opportunity ${created.title}`, {
        ...context,
        values: { ...context.values, opportunityId: created.id },
      });
    }
    case "opportunityUpdate": {
      const opportunity = await findOpportunityForContact(
        workspaceId,
        await enrolledContact(workspaceId, context),
      );
      if (!opportunity)
        return done("Update opportunity skipped: no opportunity");
      const field = text(config["field"]).toLowerCase();
      const value = text(config["value"]);
      const patch: Parameters<typeof updateOpportunity>[2] = {};
      if (field === "name") patch.title = value;
      else if (field === "amount")
        patch.amount = Number.isFinite(Number(value)) ? Number(value) : 0;
      else if (field === "stage") {
        const pipelines = await listPipelines(workspaceId);
        const stage = pipelines
          .flatMap((item) => item.stages)
          .find((item) => item.name.toLowerCase() === value.toLowerCase());
        if (!stage)
          return done(`Update opportunity skipped: no stage named ${value}`);
        patch.stageId = stage.id;
      } else
        return done(`Update opportunity skipped: unsupported field ${field}`);
      await updateOpportunity(workspaceId, opportunity.id, patch);
      return done(`Updated ${field} on ${opportunity.title}`, {
        ...context,
        values: { ...context.values, opportunityId: opportunity.id },
      });
    }
    case "opportunityStatus": {
      const opportunity = await findOpportunityForContact(
        workspaceId,
        await enrolledContact(workspaceId, context),
      );
      if (!opportunity)
        return done("Opportunity status skipped: no opportunity");
      const mapping: Record<string, CrmOpportunityStatusValue> = {
        open: "open",
        won: "won",
        lost: "lost",
      };
      const status = mapping[text(config["status"]).toLowerCase()];
      if (!status) return done("Opportunity status skipped: unknown status");
      await updateOpportunity(workspaceId, opportunity.id, { status });
      return done(`Set ${opportunity.title} to ${status}`, {
        ...context,
        values: { ...context.values, opportunityId: opportunity.id },
      });
    }
    case "router":
      return done(`Routed to ${text(config["branch"]) || "Branch"}`);
    case "split":
      return done(`Split into ${String(number(config["paths"]) || 2)} paths`);
    case "goTo":
      return done(`Jumped to ${text(config["target"]) || "step"}`);
    case "customCode": {
      // The result is stored at values.customResult for later steps to read.
      const expression = text(config["code"]);
      const output = "customResult";
      if (!expression) return done("Custom code skipped: no code");
      let value: unknown;
      try {
        value = evaluateCustomCode(expression, {
          values: context.values,
          contact: context.contact,
          data: context.trigger.data,
        });
      } catch (error) {
        throw new PermanentStepError(
          `Custom code failed: ${errorMessage(error)}`,
        );
      }
      return done("Computed customResult", {
        ...context,
        values: { ...context.values, [output]: value ?? null },
      });
    }
    case "drip":
      return done("Drip sequence recorded (execution deferred)");
    case "formatDate":
    case "formatNumber":
    case "formatText":
    case "formatMath": {
      const field = text(config["field"] ?? "value");
      const format = text(config["format"] ?? config["expression"]);
      return done(`Formatted ${field} as ${format}`, {
        ...context,
        values: { ...context.values, [field]: format },
      });
    }
    case "appointmentUpdateStatus": {
      const appointment = await findAppointment(
        workspaceId,
        context,
        await enrolledContact(workspaceId, context),
      );
      if (!appointment)
        return done("Appointment status skipped: no matching appointment");
      const status = text(config["status"]).toLowerCase();
      if (!["pending", "confirmed", "cancelled"].includes(status)) {
        return done("Appointment status skipped: unknown status");
      }
      if (
        appointment.status === status &&
        (status !== "confirmed" || !appointment.pendingOperation)
      ) {
        return done(`Appointment is already ${status}`);
      }
      if (status === "pending")
        return done(
          "Appointment status skipped: cannot return an appointment to pending",
        );
      const secret = process.env["FUNCTIONS_SECRET"];
      if (!secret)
        throw new Error("Workflow booking lifecycle is not configured");
      const claims = `${workspaceId}.${appointment.id}.${status}.${Date.now() + 55_000}`;
      const signature = createHmac("sha256", secret)
        .update(`workflow-appointment:${claims}`)
        .digest("hex");
      const url = new URL(
        `/api/v1${WORKFLOW_APPOINTMENT_TRANSITION_PATH}`,
        bookingManageUrl("validation"),
      );
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          capability: `${claims}.${signature}`,
          ...(status === "confirmed" &&
          appointment.notes?.includes("[workflow:")
            ? {
                legacyToken: createBookingSelfServiceToken({
                  appointmentId: appointment.id,
                  workspaceId,
                  issuedAt: appointment.createdAt,
                }),
              }
            : {}),
        }),
        redirect: "error",
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
          : AbortSignal.timeout(20_000),
      });
      if (!response.ok)
        throw new Error(
          `Appointment transition was not applied (${response.status})`,
        );
      const result = workflowAppointmentTransitionResultSchema.parse(
        await response.json(),
      );
      if (result.status !== status)
        throw new Error("Appointment transition is still pending");
      const suffix =
        result.remoteEventRemoved === false
          ? "; the Google event may remain"
          : "";
      return done(`Set appointment ${appointment.id} to ${status}${suffix}`, {
        ...context,
        values: { ...context.values, appointmentId: appointment.id },
      });
    }
    case "bookingLink": {
      const setup = await prepareBooking(workspaceId, config);
      if (bookingError(setup))
        return done(`Booking link skipped: ${setup.error}`);
      const tag = marker(idempotencyKey);
      const existing = await findWorkflowAppointment(workspaceId, tag);
      const outputKey = text(config["outputVariable"]) || "bookingLink";
      if (existing) {
        const url = manageLinkFor(workspaceId, existing);
        return done("Booking link reused (idempotent replay)", {
          ...context,
          values: {
            ...context.values,
            [outputKey]: url,
            bookingLink: url,
            appointmentId: existing.id,
          },
        });
      }
      const appointmentId = randomUUID();
      const createdAt = Temporal.Now.instant();
      const token = createBookingSelfServiceToken({
        appointmentId,
        workspaceId,
        issuedAt: createdAt.toString(),
      });
      const appointment = await reserveAppointment({
        id: appointmentId,
        workspaceId,
        conversationId: null,
        typeId: setup.type.id,
        typeTitle: setup.type.title,
        typeDurationMinutes: setup.type.durationMinutes,
        visitorName: "Workflow booking link",
        visitorEmail: "",
        notes: tag,
        meetingType: setup.type.meetingType,
        location: setup.type.location,
        startAt: setup.start,
        endAt: setup.start.add({ seconds: setup.type.durationMinutes * 60 }),
        selfServiceTokenHash: hashBookingSelfServiceToken(token),
        createdAt,
      });
      if (!appointment) return done("Booking link skipped: the slot was taken");
      const url = bookingManageUrl(token);
      return done(`Created booking link for ${setup.type.title}`, {
        ...context,
        values: {
          ...context.values,
          [outputKey]: url,
          bookingLink: url,
          appointmentId: appointment.id,
        },
      });
    }
    case "aiSummarize": {
      const output = text(config["output"]) || "summary";
      const summary = await generate(
        text(config["prompt"]) ||
          "Summarize the contact's situation in two sentences.",
        `Summarize this workflow contact in plain sentence case. Contact: ${JSON.stringify(context.contact)}`,
        text(config["model"]),
        signal,
      );
      return done("Generated summary", {
        ...context,
        values: { ...context.values, [output]: summary },
      });
    }
    case "aiIntent": {
      const intents = stringList(config["intents"]);
      const schema = z.object({
        intent: z.string(),
        confidence: z.number().min(0).max(1),
      });
      const result = await generateText({
        model: neon()(AGENT_MODELS.answer.id),
        system: AI_PROMPTS["intent.classify"].system(intents),
        prompt:
          text(context.trigger.data["messageBody"]) ||
          JSON.stringify(context.contact),
        output: Output.object({ schema }),
        maxOutputTokens: 500,
        providerOptions: { openai: { reasoningEffort: "none" } },
        ...(signal ? { abortSignal: signal } : {}),
      });
      return done(
        `Classified intent ${result.output.intent} (${promptRef("intent.classify")})`,
        {
          ...context,
          values: {
            ...context.values,
            intent: result.output.intent,
            intentConfidence: result.output.confidence,
          },
        },
      );
    }
    case "aiTranslate": {
      const source =
        text(context.trigger.data["messageBody"]) ||
        text(context.values["message"]);
      if (!source) return done("Translate skipped: no text to translate");
      const to = text(config["to"]) || "English";
      const translation = await generate(
        `Translate to ${to}: ${source}`,
        AI_PROMPTS.translate.system,
        undefined,
        signal,
      );
      return done(`Translated to ${to} (${promptRef("translate")})`, {
        ...context,
        values: { ...context.values, translation },
      });
    }
    case "aiExtract": {
      const fields = stringList(config["schema"]);
      if (fields.length === 0)
        return done("Extract skipped: no fields configured");
      const shape: Record<string, z.ZodTypeAny> = {};
      for (const field of fields) shape[field] = z.string().optional();
      const result = await generateText({
        model: neon()(AGENT_MODELS.answer.id),
        system: AI_PROMPTS["extract.fields"].system,
        prompt:
          text(context.trigger.data["messageBody"]) ||
          JSON.stringify(context.contact),
        output: Output.object({ schema: z.object(shape) }),
        maxOutputTokens: 1_000,
        providerOptions: { openai: { reasoningEffort: "none" } },
        ...(signal ? { abortSignal: signal } : {}),
      });
      return done(
        `Extracted ${fields.join(", ")} (${promptRef("extract.fields")})`,
        {
          ...context,
          values: { ...context.values, ...result.output },
        },
      );
    }
    case "aiClaudeAction": {
      const reply = await generate(
        text(config["prompt"]) || JSON.stringify(context.contact),
        "Follow the instruction and return only the result.",
        text(config["model"]),
        signal,
      );
      return done("Ran AI action", {
        ...context,
        values: { ...context.values, aiResult: reply },
      });
    }
    case "aiMessage": {
      const dndConversationId = text(context.trigger.data["conversationId"]);
      if (dndConversationId && respectsDnd(config)) {
        const blocked = await conversationDndBlock(
          workspaceId,
          dndConversationId,
        );
        if (blocked) {
          return done(
            `AI message skipped: the contact has Do Not Disturb on for ${blocked}`,
          );
        }
      }
      const merge = await workflowMerger(
        workspaceId,
        context,
        text(config["prompt"]),
      );
      const reply = await generate(
        merge(text(config["prompt"])) ||
          text(context.trigger.data["messageBody"]) ||
          "Reply to the contact.",
        "Write a short, friendly reply in sentence case.",
        text(config["model"]),
        signal,
      );
      const conversationId = text(context.trigger.data["conversationId"]);
      if (conversationId) {
        const ids = await appendConversationMessage(
          workspaceId,
          conversationId,
          [{ author: "agent", body: reply }],
        );
        if (!ids) return done("AI message skipped: conversation is closed");
      }
      return done("Sent AI message", {
        ...context,
        values: { ...context.values, aiMessage: reply },
      });
    }
    case "conversationContinue": {
      const template = text(config["message"]);
      if (!template) return done("Continue conversation skipped: no message");
      const conversationId = text(context.trigger.data["conversationId"]);
      if (!conversationId)
        return done("Continue conversation skipped: no conversation");
      if (respectsDnd(config)) {
        const blocked = await conversationDndBlock(workspaceId, conversationId);
        if (blocked) {
          return done(
            `Continue conversation skipped: the contact has Do Not Disturb on for ${blocked}`,
          );
        }
      }
      const message = (await workflowMerger(workspaceId, context, template))(
        template,
      );
      const ids = await appendConversationMessage(workspaceId, conversationId, [
        { author: "agent", body: message },
      ]);
      return done(
        ids
          ? "Continued conversation"
          : "Continue conversation skipped: conversation is closed",
      );
    }
    case "conversationEnd": {
      const conversationId = text(context.trigger.data["conversationId"]);
      if (!conversationId)
        return done("End conversation skipped: no conversation");
      const result = await transitionConversation(workspaceId, conversationId, {
        fromStates: [...OPEN_STATES],
        toState: "closed",
        messages: [],
      });
      return done(
        result.ok
          ? "Closed conversation"
          : "End conversation skipped: not open",
      );
    }
    case "transferBot": {
      const visitorId = text(context.contact["visitorId"]);
      if (!visitorId) return done("Transfer skipped: no visitor on this run");
      const result = await requestHumanForVisitor(workspaceId, visitorId, {
        greeting: "A teammate will take over from here.",
      });
      return done(
        result.changed
          ? "Transferred to a teammate"
          : "Transfer skipped: conversation not in AI state",
      );
    }
    case "bookAppointment": {
      const setup = await prepareBooking(workspaceId, config);
      if (bookingError(setup))
        return done(`Book appointment skipped: ${setup.error}`);

      const source = text(config["nameSource"]).toLowerCase() || "contact";
      let name = "";
      let email = "";
      if (source.startsWith("lead")) {
        const lead = leadFromTrigger(context);
        if (lead.success) {
          name = lead.data.name;
          email = lead.data.email;
        }
      } else if (source.startsWith("custom")) {
        name = text(config["contactName"]);
        email = text(config["contactEmail"]);
      } else {
        name = text(context.contact["name"] ?? context.contact["fullName"]);
        email = text(context.contact["email"]);
      }
      if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return done(
          "Book appointment skipped: no valid contact name and email on this run",
        );
      }
      const confirm = config["confirm"] === true;
      if (confirm && !(await getCalendarConnectionMeta(workspaceId))) {
        return done(
          "Book appointment failed: connect Google Calendar before confirming appointments",
        );
      }

      const tag = marker(idempotencyKey);
      const existing = await findWorkflowAppointment(workspaceId, tag);
      const outputKey = text(config["outputVariable"]) || "bookingLink";
      if (existing) {
        const url = manageLinkFor(workspaceId, existing);
        return done("Appointment already booked (idempotent replay)", {
          ...context,
          values: {
            ...context.values,
            [outputKey]: url,
            appointmentId: existing.id,
          },
        });
      }
      const requestedConversation = text(
        context.trigger.data["conversationId"],
      );
      const conversationId = UUID.test(requestedConversation)
        ? requestedConversation
        : null;
      const duplicate = conversationId
        ? await findDuplicateBookingAppointment(
            workspaceId,
            conversationId,
            setup.type.id,
            setup.start,
            name,
            email,
          )
        : null;
      if (duplicate) {
        const url = manageLinkFor(workspaceId, duplicate);
        return done(`Appointment already exists for ${name}`, {
          ...context,
          values: {
            ...context.values,
            [outputKey]: url,
            appointmentId: duplicate.id,
          },
        });
      }

      const appointmentId = randomUUID();
      const createdAt = Temporal.Now.instant();
      const token = createBookingSelfServiceToken({
        appointmentId,
        workspaceId,
        issuedAt: createdAt.toString(),
      });
      const appointment = await reserveAppointment({
        id: appointmentId,
        workspaceId,
        conversationId,
        typeId: setup.type.id,
        typeTitle: setup.type.title,
        typeDurationMinutes: setup.type.durationMinutes,
        visitorName: name,
        visitorEmail: email,
        notes: tag,
        meetingType: setup.type.meetingType,
        location: setup.type.location,
        startAt: setup.start,
        endAt: setup.start.add({ seconds: setup.type.durationMinutes * 60 }),
        selfServiceTokenHash: hashBookingSelfServiceToken(token),
        createdAt,
      });
      if (!appointment)
        return done("Book appointment skipped: the slot was taken");
      const url = bookingManageUrl(token);
      return done(
        confirm
          ? `Reserved ${setup.type.title} for ${name}; awaiting Google Calendar confirmation`
          : `Booked ${setup.type.title} for ${name} (pending)`,
        {
          ...context,
          values: {
            ...context.values,
            [outputKey]: url,
            appointmentId: appointment.id,
          },
        },
      );
    }
    default:
      return done(`${node.name} is planned for a later release`);
  }
}
