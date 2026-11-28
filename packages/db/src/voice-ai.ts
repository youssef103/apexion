import { and } from "@prisma/orm-postgres/orm-client";
import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

type Timestamp = { toString(): string };
type Settings = JsonValue;

// ---------------------------------------------------------------------------
// Config

export type VoiceAiConfigRecord = {
  id: string;
  workspaceId: string;
  agentName: string;
  voiceProvider: string;
  voiceId: string;
  voiceModel: string;
  model: string;
  languages: string[];
  timezone: string;
  prompt: string;
  welcomeMessage: string;
  whoSpeaksFirst: string;
  pauseBeforeSpeakingSeconds: number;
  knowledgeBaseId: string | null;
  actions: Settings;
  postCall: Settings;
  reporting: Settings;
  outbound: Settings;
  advanced: Settings;
  createdAt: string;
  updatedAt: string;
};

export type VoiceAiConfigInput = Omit<
  VoiceAiConfigRecord,
  "id" | "workspaceId" | "createdAt" | "updatedAt"
>;

const configFields = [
  "id",
  "workspaceId",
  "agentName",
  "voiceProvider",
  "voiceId",
  "voiceModel",
  "model",
  "languages",
  "timezone",
  "prompt",
  "welcomeMessage",
  "whoSpeaksFirst",
  "pauseBeforeSpeakingSeconds",
  "knowledgeBaseId",
  "actions",
  "postCall",
  "reporting",
  "outbound",
  "advanced",
  "createdAt",
  "updatedAt",
] as const;

type ConfigRow = {
  id: string;
  workspaceId: string;
  agentName: string;
  voiceProvider: string;
  voiceId: string;
  voiceModel: string;
  model: string;
  languages: readonly string[];
  timezone: string;
  prompt: string;
  welcomeMessage: string;
  whoSpeaksFirst: string;
  pauseBeforeSpeakingSeconds: number;
  knowledgeBaseId: string | null;
  actions: unknown;
  postCall: unknown;
  reporting: unknown;
  outbound: unknown;
  advanced: unknown;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

function toConfigRecord(row: ConfigRow): VoiceAiConfigRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    agentName: row.agentName,
    voiceProvider: row.voiceProvider,
    voiceId: row.voiceId,
    voiceModel: row.voiceModel,
    model: row.model,
    languages: [...row.languages],
    timezone: row.timezone,
    prompt: row.prompt,
    welcomeMessage: row.welcomeMessage,
    whoSpeaksFirst: row.whoSpeaksFirst,
    pauseBeforeSpeakingSeconds: row.pauseBeforeSpeakingSeconds,
    knowledgeBaseId: row.knowledgeBaseId,
    actions: row.actions as Settings,
    postCall: row.postCall as Settings,
    reporting: row.reporting as Settings,
    outbound: row.outbound as Settings,
    advanced: row.advanced as Settings,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function configPayload(input: VoiceAiConfigInput) {
  return {
    agentName: input.agentName,
    voiceProvider: input.voiceProvider,
    voiceId: input.voiceId,
    voiceModel: input.voiceModel,
    model: input.model,
    languages: [...input.languages],
    timezone: input.timezone,
    prompt: input.prompt,
    welcomeMessage: input.welcomeMessage,
    whoSpeaksFirst: input.whoSpeaksFirst,
    pauseBeforeSpeakingSeconds: input.pauseBeforeSpeakingSeconds,
    knowledgeBaseId: input.knowledgeBaseId,
    actions: input.actions,
    postCall: input.postCall,
    reporting: input.reporting,
    outbound: input.outbound,
    advanced: input.advanced,
  };
}

/** `null` when the workspace has never saved Voice AI settings. */
export async function getVoiceAiConfig(
  workspaceId: string,
): Promise<VoiceAiConfigRecord | null> {
  const row = await getDb()
    .orm.public.VoiceAiConfig.select(...configFields)
    .where({ workspaceId })
    .first();
  return row ? toConfigRecord(row) : null;
}

/** Full replacement. A concurrent first insert re-reads instead of overwriting. */
export async function upsertVoiceAiConfig(
  workspaceId: string,
  input: VoiceAiConfigInput,
): Promise<VoiceAiConfigRecord | null> {
  const existing = await getVoiceAiConfig(workspaceId);
  const payload = configPayload(input);
  if (existing) {
    const row = await getDb()
      .orm.public.VoiceAiConfig.select(...configFields)
      .where({ workspaceId })
      .update(payload);
    return row ? toConfigRecord(row) : null;
  }
  try {
    const row = await getDb()
      .orm.public.VoiceAiConfig.select(...configFields)
      .create({ workspaceId, ...payload });
    return toConfigRecord(row);
  } catch (error) {
    if (!isUniqueViolation(error, "voice_ai_configs_workspace_id_key")) {
      throw error;
    }
    const row = await getDb()
      .orm.public.VoiceAiConfig.select(...configFields)
      .where({ workspaceId })
      .update(payload);
    return row ? toConfigRecord(row) : null;
  }
}

// ---------------------------------------------------------------------------
// Calls

export type VoiceCallRecord = {
  id: string;
  workspaceId: string;
  providerCallId: string;
  tokenHash: string | null;
  conversationId: string | null;
  direction: string;
  mode: string;
  status: string;
  fromNumber: string;
  toNumber: string;
  primaryLanguage: string;
  voiceId: string;
  model: string;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number | null;
  recordingUrl: string | null;
  transcript: string[];
  summary: string | null;
  translatedTranscript: string[];
  error: string | null;
  createdAt: string;
};

/**
 * One provider webhook event. `providerCallId` is the stable key: every retry
 * for the same provider call updates the row instead of inserting another.
 */
export type VoiceCallSave = {
  providerCallId: string;
  tokenHash?: string | null;
  direction: "inbound" | "outbound";
  mode: "web" | "phone";
  status: "ringing" | "active" | "completed" | "failed";
  fromNumber: string;
  toNumber: string;
  primaryLanguage: string;
  voiceId: string;
  model: string;
  transcript: string[];
  endedAt?: Date;
  error?: string;
  summary?: string | null;
  translatedTranscript?: string[];
  conversationId?: string | null;
  durationSeconds?: number | null;
  recordingUrl?: string | null;
};

export type VoiceCallScope = {
  limit?: number;
  status?: string;
  direction?: string;
  mode?: string;
};

export type VoiceCallUpdate = {
  status?: string;
  endedAt?: Temporal.Instant;
  durationSeconds?: number | null;
  transcript?: string[];
  /** Appends to the stored transcript instead of replacing it. */
  appendTranscript?: string[];
  summary?: string | null;
  translatedTranscript?: string[];
  recordingUrl?: string | null;
  error?: string | null;
  /** Compare-and-swap: the update applies only while status is one of these. */
  expectedStatuses?: readonly string[];
};

const callFields = [
  "id",
  "workspaceId",
  "providerCallId",
  "tokenHash",
  "conversationId",
  "direction",
  "mode",
  "status",
  "fromNumber",
  "toNumber",
  "primaryLanguage",
  "voiceId",
  "model",
  "startedAt",
  "endedAt",
  "durationSeconds",
  "recordingUrl",
  "transcript",
  "summary",
  "translatedTranscript",
  "error",
  "createdAt",
] as const;

type CallRow = {
  id: string;
  workspaceId: string;
  providerCallId: string;
  tokenHash: string | null;
  conversationId: string | null;
  direction: string;
  mode: string;
  status: string;
  fromNumber: string;
  toNumber: string;
  primaryLanguage: string;
  voiceId: string;
  model: string;
  startedAt: Timestamp;
  endedAt: Timestamp | null;
  durationSeconds: number | null;
  recordingUrl: string | null;
  transcript: readonly string[];
  summary: string | null;
  translatedTranscript: readonly string[];
  error: string | null;
  createdAt: Timestamp;
};

function toCallRecord(row: CallRow): VoiceCallRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    providerCallId: row.providerCallId,
    tokenHash: row.tokenHash,
    conversationId: row.conversationId,
    direction: row.direction,
    mode: row.mode,
    status: row.status,
    fromNumber: row.fromNumber,
    toNumber: row.toNumber,
    primaryLanguage: row.primaryLanguage,
    voiceId: row.voiceId,
    model: row.model,
    startedAt: row.startedAt.toString(),
    endedAt: row.endedAt ? row.endedAt.toString() : null,
    durationSeconds: row.durationSeconds,
    recordingUrl: row.recordingUrl,
    transcript: [...row.transcript],
    summary: row.summary,
    translatedTranscript: [...row.translatedTranscript],
    error: row.error,
    createdAt: row.createdAt.toString(),
  };
}

/** The workspace's calls, newest first, with optional status/direction filters. */
export async function listVoiceCalls(
  workspaceId: string,
  scope: VoiceCallScope = {},
): Promise<VoiceCallRecord[]> {
  const rows = await getDb()
    .orm.public.VoiceCall.select(...callFields)
    .where((call) => {
      const conditions = [call.workspaceId.eq(workspaceId)];
      if (scope.status) conditions.push(call.status.eq(scope.status));
      if (scope.direction) conditions.push(call.direction.eq(scope.direction));
      if (scope.mode) conditions.push(call.mode.eq(scope.mode));
      return and(...conditions);
    })
    .orderBy((call) => call.createdAt.desc())
    .limit(scope.limit ?? 100)
    .all();
  return rows.map(toCallRecord);
}

/** `null` when the call doesn't exist or belongs to another workspace. */
export async function getVoiceCall(
  workspaceId: string,
  callId: string,
): Promise<VoiceCallRecord | null> {
  const row = await getDb()
    .orm.public.VoiceCall.select(...callFields)
    .where({ id: callId, workspaceId })
    .first();
  return row ? toCallRecord(row) : null;
}

function endedAtInstant(endedAt: Date): Temporal.Instant {
  return Temporal.Instant.from(endedAt.toISOString());
}

/**
 * Applies one provider webhook event. Repeated events for the same
 * `(workspaceId, providerCallId)` update the existing row, so a retry never
 * creates a duplicate call.
 */
export async function saveVoiceCall(
  workspaceId: string,
  input: VoiceCallSave,
): Promise<VoiceCallRecord> {
  const patch = {
    ...(input.tokenHash !== undefined ? { tokenHash: input.tokenHash } : {}),
    direction: input.direction,
    mode: input.mode,
    status: input.status,
    fromNumber: input.fromNumber,
    toNumber: input.toNumber,
    primaryLanguage: input.primaryLanguage,
    voiceId: input.voiceId,
    model: input.model,
    transcript: [...input.transcript],
    ...(input.endedAt !== undefined
      ? { endedAt: endedAtInstant(input.endedAt) }
      : {}),
    ...(input.error !== undefined ? { error: input.error } : {}),
    ...(input.summary !== undefined ? { summary: input.summary } : {}),
    ...(input.translatedTranscript !== undefined
      ? { translatedTranscript: [...input.translatedTranscript] }
      : {}),
    ...(input.conversationId !== undefined
      ? { conversationId: input.conversationId }
      : {}),
    ...(input.durationSeconds !== undefined
      ? { durationSeconds: input.durationSeconds }
      : {}),
    ...(input.recordingUrl !== undefined
      ? { recordingUrl: input.recordingUrl }
      : {}),
  };
  const db = getDb();
  const existing = await db.orm.public.VoiceCall.select(
    "id",
    "status",
    "transcript",
  )
    .where({ workspaceId, providerCallId: input.providerCallId })
    .first();
  if (existing) {
    const terminal =
      existing.status === "completed" || existing.status === "failed";
    const guarded = {
      ...patch,
      ...(terminal ? { status: existing.status } : {}),
      ...(input.transcript.length === 0
        ? { transcript: [...existing.transcript] }
        : {}),
    };
    const row = await db.orm.public.VoiceCall.select(...callFields)
      .where({ id: existing.id, workspaceId })
      .update(guarded);
    if (!row) throw new Error("The voice call row is gone.");
    return toCallRecord(row);
  }
  try {
    const row = await db.orm.public.VoiceCall.select(...callFields).create({
      workspaceId,
      providerCallId: input.providerCallId,
      tokenHash: input.tokenHash ?? null,
      conversationId: input.conversationId ?? null,
      direction: input.direction,
      mode: input.mode,
      status: input.status,
      fromNumber: input.fromNumber,
      toNumber: input.toNumber,
      primaryLanguage: input.primaryLanguage,
      voiceId: input.voiceId,
      model: input.model,
      startedAt: Temporal.Now.instant(),
      endedAt: input.endedAt ? endedAtInstant(input.endedAt) : null,
      durationSeconds: input.durationSeconds ?? null,
      recordingUrl: input.recordingUrl ?? null,
      transcript: [...input.transcript],
      summary: input.summary ?? null,
      translatedTranscript: [...(input.translatedTranscript ?? [])],
      error: input.error ?? null,
    });
    return toCallRecord(row);
  } catch (error) {
    if (
      !isUniqueViolation(error, {
        prefix: "voice_calls_workspace_id_provider_call_id_key",
      })
    ) {
      throw error;
    }
    const row = await db.orm.public.VoiceCall.select(...callFields)
      .where({ workspaceId, providerCallId: input.providerCallId })
      .update(patch);
    if (!row) throw new Error("The voice call row is gone.");
    return toCallRecord(row);
  }
}

/**
 * Updates a call with a status compare-and-swap. `null` means the call is
 * gone, belongs to another workspace, or lost a concurrent write.
 */
export async function completeVoiceCall(
  workspaceId: string,
  callId: string,
  patch: VoiceCallUpdate,
): Promise<VoiceCallRecord | null> {
  const db = getDb();
  let transcript: string[] | undefined;
  if (patch.appendTranscript?.length) {
    const current = await db.orm.public.VoiceCall.select("transcript")
      .where({ id: callId, workspaceId })
      .first();
    transcript = [...(current?.transcript ?? []), ...patch.appendTranscript];
  }
  const expected = patch.expectedStatuses ?? [
    "ringing",
    "active",
    "completed",
    "failed",
  ];
  const row = await db.orm.public.VoiceCall.select(...callFields)
    .where((call) =>
      and(
        call.id.eq(callId),
        call.workspaceId.eq(workspaceId),
        call.status.in([...expected]),
      ),
    )
    .update({
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.endedAt !== undefined ? { endedAt: patch.endedAt } : {}),
      ...(patch.durationSeconds !== undefined
        ? { durationSeconds: patch.durationSeconds }
        : {}),
      ...(transcript !== undefined
        ? { transcript }
        : patch.transcript !== undefined
          ? { transcript: [...patch.transcript] }
          : {}),
      ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
      ...(patch.translatedTranscript !== undefined
        ? { translatedTranscript: [...patch.translatedTranscript] }
        : {}),
      ...(patch.recordingUrl !== undefined
        ? { recordingUrl: patch.recordingUrl }
        : {}),
      ...(patch.error !== undefined ? { error: patch.error } : {}),
    });
  return row ? toCallRecord(row) : null;
}

// ---------------------------------------------------------------------------
// Phone numbers

export type VoicePhoneNumberRecord = {
  id: string;
  workspaceId: string;
  provider: string;
  number: string;
  friendlyName: string;
  active: boolean;
  provisionKey: string | null;
  createdAt: string;
};

const phoneNumberFields = [
  "id",
  "workspaceId",
  "provider",
  "number",
  "friendlyName",
  "active",
  "provisionKey",
  "createdAt",
] as const;

type PhoneNumberRow = {
  id: string;
  workspaceId: string;
  provider: string;
  number: string;
  friendlyName: string;
  active: boolean;
  provisionKey: string | null;
  createdAt: Timestamp;
};

function toPhoneNumberRecord(row: PhoneNumberRow): VoicePhoneNumberRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    provider: row.provider,
    number: row.number,
    friendlyName: row.friendlyName,
    active: row.active,
    provisionKey: row.provisionKey,
    createdAt: row.createdAt.toString(),
  };
}

/**
 * Routes an inbound call's `To` number to its workspace. Global by design: the
 * caller has no workspace yet. `null` when the number is unknown or inactive.
 */
export async function getVoicePhoneNumberByNumber(number: string): Promise<{
  workspaceId: string;
  id: string;
  number: string;
  active: boolean;
} | null> {
  const row = await getDb()
    .orm.public.VoicePhoneNumber.select("id", "workspaceId", "number", "active")
    .where({ number, active: true })
    .first();
  return row
    ? {
        workspaceId: row.workspaceId,
        id: row.id,
        number: row.number,
        active: row.active,
      }
    : null;
}

/** Numbers owned by the workspace, oldest first. */
export async function listVoicePhoneNumbers(
  workspaceId: string,
): Promise<VoicePhoneNumberRecord[]> {
  const rows = await getDb()
    .orm.public.VoicePhoneNumber.select(...phoneNumberFields)
    .where({ workspaceId })
    .orderBy((number) => number.createdAt.asc())
    .all();
  return rows.map(toPhoneNumberRecord);
}

/**
 * Records a bought number. A concurrent retry for the same number converges
 * on the (workspace_id, number) key by returning the already-saved row.
 */
export async function saveVoicePhoneNumber(
  workspaceId: string,
  input: {
    provider: string;
    number: string;
    friendlyName: string;
    active?: boolean;
    provisionKey?: string;
  },
): Promise<VoicePhoneNumberRecord> {
  const payload = {
    provider: input.provider,
    number: input.number,
    friendlyName: input.friendlyName,
    active: input.active ?? true,
    provisionKey: input.provisionKey ?? null,
  };
  try {
    const row = await getDb()
      .orm.public.VoicePhoneNumber.select(...phoneNumberFields)
      .create({ workspaceId, ...payload });
    return toPhoneNumberRecord(row);
  } catch (error) {
    if (
      isUniqueViolation(error, {
        prefix: "voice_phone_numbers_provision_key_key",
      })
    ) {
      throw error;
    }
    if (
      !isUniqueViolation(error, {
        prefix: "voice_phone_numbers_workspace_id_number_key",
      })
    ) {
      throw error;
    }
    const row = await getDb()
      .orm.public.VoicePhoneNumber.select(...phoneNumberFields)
      .where({ workspaceId, number: input.number })
      .first();
    if (!row) throw new Error("The voice phone number row is gone.");
    return toPhoneNumberRecord(row);
  }
}

/** Finds a call by its provider id inside one workspace, for webhook dedupe. */
export async function getVoiceCallByProviderId(
  workspaceId: string,
  providerCallId: string,
): Promise<VoiceCallRecord | null> {
  const row = await getDb()
    .orm.public.VoiceCall.select(...callFields)
    .where({ workspaceId, providerCallId })
    .first();
  return row ? toCallRecord(row) : null;
}

/**
 * Settles a durable purchase claim. The conditional update means only the
 * request that owns the claim can replace the placeholder with a real number.
 */
export async function settleVoicePhoneNumber(
  workspaceId: string,
  provisionKey: string,
  input: { number: string; friendlyName: string },
): Promise<VoicePhoneNumberRecord | null> {
  const row = await getDb()
    .orm.public.VoicePhoneNumber.select(...phoneNumberFields)
    .where({ workspaceId, provisionKey, active: false })
    .update({
      number: input.number,
      friendlyName: input.friendlyName,
      active: true,
      provisionKey: null,
    });
  return row ? toPhoneNumberRecord(row) : null;
}

/** Removes a failed claim so a retry can start from a clean state. */
export async function deleteVoicePhoneNumberClaim(
  workspaceId: string,
  provisionKey: string,
): Promise<void> {
  await getDb()
    .orm.public.VoicePhoneNumber.select("id")
    .where({ workspaceId, provisionKey, active: false })
    .delete();
}
