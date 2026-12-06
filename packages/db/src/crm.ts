import { and } from "@prisma/orm-postgres/orm-client";
import type { Numeric } from "@prisma/orm-postgres/target/codec-types";
import { Temporal } from "temporal-polyfill";
import { getDb, type Tx } from "./client";
import {
  CompanyInUseError,
  CompanyNotFoundError,
  ContactNotFoundError,
  ConversationNotFoundError,
  CustomFieldNotFoundError,
  isForeignKeyViolation,
  isUniqueViolation,
  MemberNotFoundError,
  StageInUseError,
  StageNotFoundError,
  TagNotFoundError,
} from "./errors";
import { asVarchar, asVarcharOrNull } from "./varchar";
import {
  auditEditedSummary,
  changedInputKeys,
  recordAuditEvent,
  type CrmAuditEventInput,
} from "./audit";
import { listTagsByContact, type CrmTagRecord } from "./tags";
import {
  listCustomValuesByContact,
  type CrmContactCustomValueEntry,
} from "./custom-fields";
import {
  ensureDefaultPipeline,
  getPrimaryPipelineId,
  PipelineNotFoundError,
  type CrmStageConfigRecord,
} from "./opportunities";

export type CrmOpportunityStatusValue = "open" | "won" | "lost" | "abandon";

type Instant = Temporal.Instant;

export type CrmContactTypeValue =
  "lead" | "customer" | "prospect" | "partner" | "vendor";

// ---------------------------------------------------------------------------
// Records

export type CrmCompanyRecord = {
  id: string;
  workspaceId: string;
  name: string;
  website: string | null;
  notes: string | null;
  domain: string | null;
  phone: string | null;
  email: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  createdAt: string;
  updatedAt: string;
};

/** One ordered entry of a contact's emails or phones. */
export type CrmContactValueEntry = {
  id: string;
  value: string;
  position: number;
};

export type CrmContactRecord = {
  id: string;
  workspaceId: string;
  companyId: string | null;
  companyName: string | null;
  ownerId: string | null;
  name: string;
  jobTitle: string | null;
  avatarKey: string | null;
  type: CrmContactTypeValue | null;
  timeZone: string | null;
  /** A calendar instant as `YYYY-MM-DD`; only the date part is meaningful. */
  dateOfBirth: string | null;
  source: string | null;
  /** Ordered by position; the first entry is the primary one. */
  emails: CrmContactValueEntry[];
  phones: CrmContactValueEntry[];
  tags: CrmTagRecord[];
  customValues: CrmContactCustomValueEntry[];
  dnd: boolean;
  dndEmail: boolean;
  dndSms: boolean;
  dndCalls: boolean;
  dndInbound: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CrmOpportunityRecord = {
  id: string;
  workspaceId: string;
  pipelineId: string | null;
  companyId: string | null;
  companyName: string | null;
  primaryContactId: string | null;
  primaryContactName: string | null;
  ownerId: string | null;
  stageId: string;
  stageName: string;
  stagePosition: number;
  status: CrmOpportunityStatusValue;
  title: string;
  amount: number | null;
  probability: number | null;
  primaryEmail: string | null;
  primaryPhone: string | null;
  businessName: string | null;
  /** A calendar date as `YYYY-MM-DD`, no time or zone. */
  expectedCloseDate: string | null;
  source: string | null;
  lostReason: string | null;
  notes: string | null;
  conversationId: string | null;
  tagIds: string[];
  contactIds: string[];
  followerIds: string[];
  customValues: { fieldId: string; value: string | null }[];
  createdAt: string;
  updatedAt: string;
};

export type CrmStageRecord = CrmStageConfigRecord;

export type CrmSettingsRecord = {
  currency: string;
  riskHighSlips: number;
  riskHighDays: number;
  riskMediumSlips: number;
  riskMediumDays: number;
  /** The primary pipeline's stages, ordered by position. */
  stages: CrmStageRecord[];
};

// ---------------------------------------------------------------------------
// Inputs

export type CrmCompanySave = {
  name: string;
  website?: string | null;
  notes?: string | null;
  domain?: string | null;
  phone?: string | null;
  email?: string | null;
  street?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
};

export type CrmCompanyUpdate = {
  name?: string;
  website?: string | null;
  notes?: string | null;
  domain?: string | null;
  phone?: string | null;
  email?: string | null;
  street?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
};

/** One incoming email or phone value; ids and positions are server-owned. */
export type CrmContactValueInput = { value: string };

export type CrmContactSave = {
  companyId: string | null;
  name: string;
  jobTitle?: string | null;
  avatarKey?: string | null;
  type?: CrmContactTypeValue | null;
  timeZone?: string | null;
  dateOfBirth?: Instant | null;
  source?: string | null;
  /** When given, the complete ordered set; a missing key leaves the rows. */
  emails?: readonly CrmContactValueInput[];
  phones?: readonly CrmContactValueInput[];
  dnd?: boolean;
  dndEmail?: boolean;
  dndSms?: boolean;
  dndCalls?: boolean;
  dndInbound?: boolean;
  ownerId?: string | null;
};

export type CrmContactUpdate = {
  companyId?: string | null;
  name?: string;
  jobTitle?: string | null;
  avatarKey?: string | null;
  type?: CrmContactTypeValue | null;
  timeZone?: string | null;
  dateOfBirth?: Instant | null;
  source?: string | null;
  emails?: readonly CrmContactValueInput[];
  phones?: readonly CrmContactValueInput[];
  dnd?: boolean;
  dndEmail?: boolean;
  dndSms?: boolean;
  dndCalls?: boolean;
  dndInbound?: boolean;
  ownerId?: string | null;
};

export type CrmOpportunityAssociationInput = {
  tagIds?: readonly string[];
  contactIds?: readonly string[];
  followerIds?: readonly string[];
  customValues?: readonly { fieldId: string; value: string | null }[];
};

export type CrmOpportunitySave = CrmOpportunityAssociationInput & {
  companyId: string | null;
  stageId: string;
  title: string;
  status?: CrmOpportunityStatusValue;
  amount?: number | null;
  expectedCloseDate?: string | null;
  primaryContactId?: string | null;
  ownerId?: string | null;
  pipelineId?: string | null;
  probability?: number | null;
  primaryEmail?: string | null;
  primaryPhone?: string | null;
  businessName?: string | null;
  source?: string | null;
  lostReason?: string | null;
  notes?: string | null;
  conversationId?: string | null;
};

export type CrmOpportunityUpdate = CrmOpportunityAssociationInput & {
  companyId?: string | null;
  stageId?: string;
  title?: string;
  status?: CrmOpportunityStatusValue;
  amount?: number | null;
  expectedCloseDate?: string | null;
  primaryContactId?: string | null;
  pipelineId?: string | null;
  probability?: number | null;
  primaryEmail?: string | null;
  primaryPhone?: string | null;
  businessName?: string | null;
  source?: string | null;
  lostReason?: string | null;
  notes?: string | null;
  conversationId?: string | null;
};

export type CrmStageInput = {
  /** The id of a stage to edit; a new stage has none. */
  id?: string;
  name: string;
  probability?: number;
  showInFunnelChart?: boolean;
  showInStageDistribution?: boolean;
};

export type CrmSettingsUpdate = {
  currency?: string;
  stages?: readonly CrmStageInput[];
  riskHighSlips?: number;
  riskHighDays?: number;
  riskMediumSlips?: number;
  riskMediumDays?: number;
};

/**
 * The audit event for one of this module's record writes. `entityType` is
 * `company`, `contact`, or `opportunity`; the label is the record's name or
 * title snapshot.
 */
type AuditMeta =
  { actorId: string | null; actorName?: string | null } | undefined;

function auditInput(
  entityType: "company" | "contact" | "opportunity",
  entityId: string,
  entityLabel: string,
  action: "created" | "edited" | "deleted" | "restored",
  audit: AuditMeta,
  summary?: string | null,
): CrmAuditEventInput {
  return {
    entityType,
    entityId,
    entityLabel,
    action,
    summary: summary ?? null,
    ...(audit?.actorId ? { actorId: audit.actorId } : {}),
    ...(!audit?.actorId && audit?.actorName
      ? { actorName: audit.actorName }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Row mappers

function asAmount(value: number): Numeric<12, 2> {
  return String(value) as Numeric<12, 2>;
}

const companyFields = [
  "id",
  "workspaceId",
  "name",
  "website",
  "notes",
  "domain",
  "phone",
  "email",
  "street",
  "city",
  "state",
  "postalCode",
  "country",
  "createdAt",
  "updatedAt",
] as const;

type CompanyRow = {
  id: string;
  workspaceId: string;
  name: string;
  website: string | null;
  notes: string | null;
  domain: string | null;
  phone: string | null;
  email: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toCompanyRecord(row: CompanyRow): CrmCompanyRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    website: row.website,
    notes: row.notes,
    domain: row.domain,
    phone: row.phone,
    email: row.email,
    street: row.street,
    city: row.city,
    state: row.state,
    postalCode: row.postalCode,
    country: row.country,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

const contactFields = [
  "id",
  "workspaceId",
  "companyId",
  "ownerId",
  "name",
  "jobTitle",
  "avatarKey",
  "type",
  "timeZone",
  "dateOfBirth",
  "source",
  "dnd",
  "dndEmail",
  "dndSms",
  "dndCalls",
  "dndInbound",
  "createdAt",
  "updatedAt",
] as const;

type ContactValueEntryRow = {
  id: string;
  value: string;
  position: number;
};

type ContactRow = {
  id: string;
  workspaceId: string;
  companyId: string | null;
  ownerId: string | null;
  name: string;
  jobTitle: string | null;
  avatarKey: string | null;
  type: CrmContactTypeValue | null;
  timeZone: string | null;
  dateOfBirth: { toString(): string } | null;
  source: string | null;
  dnd: boolean;
  dndEmail: boolean;
  dndSms: boolean;
  dndCalls: boolean;
  dndInbound: boolean;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
  company: { name: string } | null;
  emails: readonly ContactValueEntryRow[];
  phones: readonly ContactValueEntryRow[];
  tags: CrmTagRecord[];
  customValues: CrmContactCustomValueEntry[];
};

function toContactRecord(row: ContactRow): CrmContactRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    companyId: row.companyId,
    companyName: row.company?.name ?? null,
    ownerId: row.ownerId,
    name: row.name,
    jobTitle: row.jobTitle,
    avatarKey: row.avatarKey,
    type: row.type,
    timeZone: row.timeZone,
    dateOfBirth: row.dateOfBirth
      ? row.dateOfBirth.toString().slice(0, 10)
      : null,
    source: row.source,
    emails: row.emails.map((entry) => ({
      id: entry.id,
      value: entry.value,
      position: entry.position,
    })),
    phones: row.phones.map((entry) => ({
      id: entry.id,
      value: entry.value,
      position: entry.position,
    })),
    tags: row.tags,
    customValues: row.customValues,
    dnd: row.dnd,
    dndEmail: row.dndEmail,
    dndSms: row.dndSms,
    dndCalls: row.dndCalls,
    dndInbound: row.dndInbound,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

const opportunityFields = [
  "id",
  "workspaceId",
  "pipelineId",
  "companyId",
  "primaryContactId",
  "ownerId",
  "stageId",
  "status",
  "title",
  "amount",
  "probability",
  "primaryEmail",
  "primaryPhone",
  "businessName",
  "expectedCloseDate",
  "source",
  "lostReason",
  "notes",
  "conversationId",
  "createdAt",
  "updatedAt",
] as const;

type OpportunityRow = {
  id: string;
  workspaceId: string;
  pipelineId: string | null;
  companyId: string | null;
  primaryContactId: string | null;
  ownerId: string | null;
  stageId: string;
  status: CrmOpportunityStatusValue;
  title: string;
  amount: string | null;
  probability: number | null;
  primaryEmail: string | null;
  primaryPhone: string | null;
  businessName: string | null;
  expectedCloseDate: string | null;
  source: string | null;
  lostReason: string | null;
  notes: string | null;
  conversationId: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
  company: { name: string } | null;
  primaryContact: { name: string } | null;
  stage: { name: string; position: number } | null;
  tags: readonly { tagId: string }[];
  contacts: readonly { contactId: string; position: number }[];
  followers: readonly { memberId: string }[];
  customValues: readonly { fieldId: string; value: string | null }[];
};

function toOpportunityRecord(row: OpportunityRow): CrmOpportunityRecord {
  if (!row.stage) throw new Error("The opportunity's stage row is gone.");
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    pipelineId: row.pipelineId,
    companyId: row.companyId,
     companyName: row.company?.name ?? null,
    primaryContactId: row.primaryContactId,
    primaryContactName: row.primaryContact?.name ?? null,
    ownerId: row.ownerId,
    stageId: row.stageId,
    stageName: row.stage.name,
    stagePosition: row.stage.position,
    status: row.status,
    title: row.title,
    amount: row.amount === null ? null : Number(row.amount),
    probability: row.probability,
    primaryEmail: row.primaryEmail,
    primaryPhone: row.primaryPhone,
    businessName: row.businessName,
    expectedCloseDate: row.expectedCloseDate,
    source: row.source,
    lostReason: row.lostReason,
    notes: row.notes,
    conversationId: row.conversationId,
    tagIds: row.tags.map((tag) => tag.tagId),
    contactIds: [...row.contacts]
      .sort((a, b) => a.position - b.position)
      .map((contact) => contact.contactId),
    followerIds: row.followers.map((follower) => follower.memberId),
    customValues: row.customValues.map((value) => ({
      fieldId: value.fieldId,
      value: value.value,
    })),
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

type StageRow = {
  id: string;
  name: string;
  position: number;
  probability: number;
  showInFunnelChart: boolean;
  showInStageDistribution: boolean;
};

function toStageRecord(row: StageRow): CrmStageRecord {
  return {
    id: row.id,
    name: row.name,
    position: row.position,
    probability: row.probability,
    showInFunnelChart: row.showInFunnelChart,
    showInStageDistribution: row.showInStageDistribution,
  };
}

type StageColumns = readonly [
  "id",
  "name",
  "position",
  "probability",
  "showInFunnelChart",
  "showInStageDistribution",
];

const stageColumns: StageColumns = [
  "id",
  "name",
  "position",
  "probability",
  "showInFunnelChart",
  "showInStageDistribution",
];

// ---------------------------------------------------------------------------
// Related-row checks

// A foreign key alone only checks that the referenced row exists, so a row
// from another workspace would satisfy it. Every write with a related id
// validates each id against the caller's workspace inside the write's own
// transaction, which closes the gap for direct callers of this module and
// makes the check atomic with the write.

type RelatedChecks = {
  companyId?: string | null;
  contactId?: string | null;
  stageId?: string;
  conversationId?: string | null;
  pipelineId?: string | null;
  ownerId?: string | null;
  tagIds?: readonly string[];
  contactIds?: readonly string[];
  followerIds?: readonly string[];
  customFieldIds?: readonly string[];
};

async function assertAllIdsExist(
  ids: readonly string[],
  load: (unique: readonly string[]) => Promise<readonly { id: string }[]>,
  onMissing: () => Error,
): Promise<void> {
  if (ids.length === 0) return;
  const unique = [...new Set(ids)];
  const rows = await load(unique);
  if (rows.length !== unique.length) throw onMissing();
}

async function assertRelatedRows(
  tx: Tx,
  workspaceId: string,
  checks: RelatedChecks,
): Promise<void> {
  // A null company id clears the relation; only a real id has to belong here.
  if (checks.companyId !== undefined && checks.companyId !== null) {
    const company = await tx.orm.public.CrmCompany.select("id")
      .where({ id: checks.companyId, workspaceId })
      .first();
    if (!company) throw new CompanyNotFoundError();
  }
  if (checks.stageId !== undefined) {
    const stage = await tx.orm.public.CrmStage.select("id")
      .where({ id: checks.stageId, workspaceId })
      .first();
    if (!stage) throw new StageNotFoundError();
  }
  // A present null clears the relation; only a real id has to belong here.
  if (checks.contactId) {
    const contact = await tx.orm.public.CrmContact.select("id")
      .where({ id: checks.contactId, workspaceId, deletedAt: null })
      .first();
    if (!contact) throw new ContactNotFoundError();
  }
  if (checks.conversationId) {
    const conversation = await tx.orm.public.Conversation.select("id")
      .where({ id: checks.conversationId, workspaceId })
      .first();
    if (!conversation) throw new ConversationNotFoundError();
  }
  if (checks.pipelineId) {
    const pipeline = await tx.orm.public.CrmPipeline.select("id")
      .where({ id: checks.pipelineId, workspaceId })
      .first();
    if (!pipeline) throw new PipelineNotFoundError();
  }
  if (checks.ownerId) {
    const owner = await tx.orm.public.Member.select("id")
      .where({ id: checks.ownerId, workspaceId })
      .first();
    if (!owner) throw new MemberNotFoundError();
  }
  await assertAllIdsExist(
    checks.tagIds ?? [],
    async (ids) =>
      tx.orm.public.CrmTag.select("id")
        .where((tag) =>
          and(tag.workspaceId.eq(workspaceId), tag.id.in([...ids])),
        )
        .all(),
    () => new TagNotFoundError(),
  );
  await assertAllIdsExist(
    checks.contactIds ?? [],
    async (ids) =>
      tx.orm.public.CrmContact.select("id")
        .where((contact) =>
          and(
            contact.workspaceId.eq(workspaceId),
            contact.id.in([...ids]),
            contact.deletedAt.isNull(),
          ),
        )
        .all(),
    () => new ContactNotFoundError(),
  );
  await assertAllIdsExist(
    checks.followerIds ?? [],
    async (ids) =>
      tx.orm.public.Member.select("id")
        .where((member) =>
          and(member.workspaceId.eq(workspaceId), member.id.in([...ids])),
        )
        .all(),
    () => new MemberNotFoundError(),
  );
  await assertAllIdsExist(
    checks.customFieldIds ?? [],
    async (ids) =>
      tx.orm.public.CrmCustomField.select("id")
        .where((field) =>
          and(field.workspaceId.eq(workspaceId), field.id.in([...ids])),
        )
        .all(),
    () => new CustomFieldNotFoundError(),
  );
}

// ---------------------------------------------------------------------------
// Companies

/** Every company of the workspace, oldest first. */
export async function listCompanies(
  workspaceId: string,
): Promise<CrmCompanyRecord[]> {
  const rows = await getDb()
    .orm.public.CrmCompany.select(...companyFields)
    .where({ workspaceId })
    .orderBy((c) => c.createdAt.asc())
    .all();
  return rows.map(toCompanyRecord);
}

export async function createCompany(
  workspaceId: string,
  input: CrmCompanySave,
  audit?: { actorId: string | null; actorName?: string | null },
): Promise<CrmCompanyRecord> {
  return getDb().transaction(async (tx) => {
    const row = await tx.orm.public.CrmCompany.select(...companyFields).create({
      workspaceId,
      name: asVarchar<120>(input.name),
      ...(input.website !== undefined
        ? { website: asVarcharOrNull<2048>(input.website) }
        : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.domain !== undefined
        ? { domain: asVarcharOrNull<255>(input.domain) }
        : {}),
      ...(input.phone !== undefined
        ? { phone: asVarcharOrNull<40>(input.phone) }
        : {}),
      ...(input.email !== undefined
        ? { email: asVarcharOrNull<320>(input.email) }
        : {}),
      ...(input.street !== undefined
        ? { street: asVarcharOrNull<200>(input.street) }
        : {}),
      ...(input.city !== undefined
        ? { city: asVarcharOrNull<100>(input.city) }
        : {}),
      ...(input.state !== undefined
        ? { state: asVarcharOrNull<100>(input.state) }
        : {}),
      ...(input.postalCode !== undefined
        ? { postalCode: asVarcharOrNull<20>(input.postalCode) }
        : {}),
      ...(input.country !== undefined
        ? { country: asVarcharOrNull<100>(input.country) }
        : {}),
    });
    if (audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput("company", row.id, row.name, "created", audit),
      );
    }
    return toCompanyRecord(row);
  });
}

export async function updateCompany(
  workspaceId: string,
  id: string,
  input: CrmCompanyUpdate,
  audit?: { actorId: string | null; actorName?: string | null },
): Promise<CrmCompanyRecord | null> {
  const changed = changedInputKeys(input);
  return getDb().transaction(async (tx) => {
    const row = await tx.orm.public.CrmCompany.select(...companyFields)
      .where({ id, workspaceId })
      .update({
        ...(input.name !== undefined
          ? { name: asVarchar<120>(input.name) }
          : {}),
        ...(input.website !== undefined
          ? { website: asVarcharOrNull<2048>(input.website) }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.domain !== undefined
          ? { domain: asVarcharOrNull<255>(input.domain) }
          : {}),
        ...(input.phone !== undefined
          ? { phone: asVarcharOrNull<40>(input.phone) }
          : {}),
        ...(input.email !== undefined
          ? { email: asVarcharOrNull<320>(input.email) }
          : {}),
        ...(input.street !== undefined
          ? { street: asVarcharOrNull<200>(input.street) }
          : {}),
        ...(input.city !== undefined
          ? { city: asVarcharOrNull<100>(input.city) }
          : {}),
        ...(input.state !== undefined
          ? { state: asVarcharOrNull<100>(input.state) }
          : {}),
        ...(input.postalCode !== undefined
          ? { postalCode: asVarcharOrNull<20>(input.postalCode) }
          : {}),
        ...(input.country !== undefined
          ? { country: asVarcharOrNull<100>(input.country) }
          : {}),
      });
    if (!row) return null;
    if (audit && changed.length > 0) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(
          "company",
          id,
          row.name,
          "edited",
          audit,
          auditEditedSummary(changed),
        ),
      );
    }
    return toCompanyRecord(row);
  });
}

/**
 * Deletes the company. Contacts lose their company id (the FK is SetNull);
 * `CompanyInUseError` while opportunities still point at it (their Restrict
 * foreign key is the guard, so a concurrent reference cannot slip past a
 * pre-check).
 */
export async function deleteCompany(
  workspaceId: string,
  id: string,
  audit?: { actorId: string | null; actorName?: string | null },
): Promise<CrmCompanyRecord | null> {
  try {
    return await getDb().transaction(async (tx) => {
      const row = await tx.orm.public.CrmCompany.select(...companyFields)
        .where({ id, workspaceId })
        .first();
      if (!row) return null;
      const deleted = await tx.orm.public.CrmCompany.select("id")
        .where({ id, workspaceId })
        .delete();
      if (!deleted) return null;
      if (audit) {
        await recordAuditEvent(
          tx,
          workspaceId,
          auditInput("company", id, row.name, "deleted", audit),
        );
      }
      return toCompanyRecord(row);
    });
  } catch (error) {
    if (isForeignKeyViolation(error)) throw new CompanyInUseError();
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Contacts

/**
 * Every contact of the workspace with its company's name, oldest first.
 * The company join is a name snapshot read, not a tenant check: the company
 * row always belongs to the same workspace (the foreign keys are
 * workspace-scoped through the parent rows).
 */
export async function listContacts(
  workspaceId: string,
): Promise<CrmContactRecord[]> {
  const rows = await getDb()
    .orm.public.CrmContact.select(...contactFields)
    .include("company", (company) => company.select("name"))
    .include("emails", (emails) =>
      emails.select("id", "value", "position").orderBy((e) => e.position.asc()),
    )
    .include("phones", (phones) =>
      phones.select("id", "value", "position").orderBy((p) => p.position.asc()),
    )
    .where({ workspaceId, deletedAt: null })
    .orderBy((c) => c.createdAt.asc())
    .all();
  const [tagsByContact, valuesByContact] = await Promise.all([
    listTagsByContact(
      workspaceId,
      rows.map((row) => row.id),
    ),
    listCustomValuesByContact(rows.map((row) => row.id)),
  ]);
  return rows.map((row) =>
    toContactRecord({
      ...row,
      tags: tagsByContact.get(row.id) ?? [],
      customValues: valuesByContact.get(row.id) ?? [],
    }),
  );
}

/**
 * One contact with its joins, or `null` when it isn't in this workspace.
 * Exported for the merge flow, which re-reads the survivor after its
 * transaction.
 */
async function readContactFullRecord(
  workspaceId: string,
  id: string,
  activeOnly: boolean,
): Promise<CrmContactRecord | null> {
  const row = await getDb()
    .orm.public.CrmContact.select(...contactFields)
    .include("company", (company) => company.select("name"))
    .include("emails", (emails) =>
      emails.select("id", "value", "position").orderBy((e) => e.position.asc()),
    )
    .include("phones", (phones) =>
      phones.select("id", "value", "position").orderBy((p) => p.position.asc()),
    )
    .where(activeOnly ? { id, workspaceId, deletedAt: null } : { id, workspaceId })
    .first();
  if (!row) return null;
  const [tags, customValues] = await Promise.all([
    listTagsByContact(workspaceId, [id]),
    listCustomValuesByContact([id]),
  ]);
  return toContactRecord({
    ...row,
    tags: tags.get(id) ?? [],
    customValues: customValues.get(id) ?? [],
  });
}

export function readContactFull(
  workspaceId: string,
  id: string,
): Promise<CrmContactRecord | null> {
  return readContactFullRecord(workspaceId, id, false);
}

export async function readActiveContactFull(
  workspaceId: string,
  id: string,
): Promise<CrmContactRecord | null> {
  return readContactFullRecord(workspaceId, id, true);
}

export async function createContact(
  workspaceId: string,
  input: CrmContactSave,
  audit?: { actorId: string | null; actorName?: string | null },
): Promise<CrmContactRecord> {
  const db = getDb();
  const createdId = await db.transaction(async (tx) => {
    await assertRelatedRows(tx, workspaceId, { companyId: input.companyId });
    const created = await tx.orm.public.CrmContact.select("id").create({
      workspaceId,
      companyId: input.companyId,
      name: asVarchar<120>(input.name),
      ...(input.jobTitle !== undefined
        ? { jobTitle: asVarcharOrNull<120>(input.jobTitle) }
        : {}),
      ...(input.avatarKey !== undefined ? { avatarKey: input.avatarKey } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.timeZone !== undefined
        ? { timeZone: asVarcharOrNull<64>(input.timeZone) }
        : {}),
      ...(input.dateOfBirth !== undefined
        ? { dateOfBirth: input.dateOfBirth }
        : {}),
      ...(input.source !== undefined
        ? { source: asVarcharOrNull<60>(input.source) }
        : {}),
      ...(input.dnd !== undefined ? { dnd: input.dnd } : {}),
      ...(input.dndEmail !== undefined ? { dndEmail: input.dndEmail } : {}),
      ...(input.dndSms !== undefined ? { dndSms: input.dndSms } : {}),
      ...(input.dndCalls !== undefined ? { dndCalls: input.dndCalls } : {}),
      ...(input.dndInbound !== undefined
        ? { dndInbound: input.dndInbound }
        : {}),
      ...(input.ownerId !== undefined ? { ownerId: input.ownerId } : {}),
    });
    if (input.emails !== undefined) {
      await rewriteContactEmails(tx, created.id, input.emails);
    }
    if (input.phones !== undefined) {
      await rewriteContactPhones(tx, created.id, input.phones);
    }
    if (audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput("contact", created.id, input.name, "created", audit),
      );
    }
    return created.id;
  });
  const row = await readContactFull(workspaceId, createdId);
  if (!row) throw new Error("The contact row is gone.");
  return row;
}

export async function updateContact(
  workspaceId: string,
  id: string,
  input: CrmContactUpdate,
  audit?: { actorId: string | null; actorName?: string | null },
): Promise<CrmContactRecord | null> {
  const db = getDb();
  const changed = changedInputKeys(input);
  const updated = await db.transaction(async (tx) => {
    await assertRelatedRows(tx, workspaceId, { companyId: input.companyId });
    const row = await tx.orm.public.CrmContact.select("id", "name")
      .where({ id, workspaceId })
      .update({
        ...(input.companyId !== undefined
          ? { companyId: input.companyId }
          : {}),
        ...(input.name !== undefined
          ? { name: asVarchar<120>(input.name) }
          : {}),
        ...(input.jobTitle !== undefined
          ? { jobTitle: asVarcharOrNull<120>(input.jobTitle) }
          : {}),
        ...(input.avatarKey !== undefined
          ? { avatarKey: input.avatarKey }
          : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.timeZone !== undefined
          ? { timeZone: asVarcharOrNull<64>(input.timeZone) }
          : {}),
        ...(input.dateOfBirth !== undefined
          ? { dateOfBirth: input.dateOfBirth }
          : {}),
        ...(input.source !== undefined
          ? { source: asVarcharOrNull<60>(input.source) }
          : {}),
        ...(input.dnd !== undefined ? { dnd: input.dnd } : {}),
        ...(input.dndEmail !== undefined ? { dndEmail: input.dndEmail } : {}),
        ...(input.dndSms !== undefined ? { dndSms: input.dndSms } : {}),
        ...(input.dndCalls !== undefined ? { dndCalls: input.dndCalls } : {}),
        ...(input.dndInbound !== undefined
          ? { dndInbound: input.dndInbound }
          : {}),
        ...(input.ownerId !== undefined ? { ownerId: input.ownerId } : {}),
      });
    if (!row) return null;
    if (input.emails !== undefined) {
      await rewriteContactEmails(tx, id, input.emails);
    }
    if (input.phones !== undefined) {
      await rewriteContactPhones(tx, id, input.phones);
    }
    if (audit && changed.length > 0) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(
          "contact",
          id,
          row.name,
          "edited",
          audit,
          auditEditedSummary(changed),
        ),
      );
    }
    return row;
  });
  if (!updated) return null;
  const fresh = await readContactFull(workspaceId, id);
  if (!fresh) throw new Error("The contact row is gone.");
  return fresh;
}

export async function deleteContact(
  workspaceId: string,
  id: string,
  audit?: { actorId: string | null; actorName?: string | null },
): Promise<CrmContactRecord | null> {
  // Soft delete: the row and its joined data stay put behind a tombstone so
  // a bulk delete can be undone; every list path filters the tombstone out.
  // The merge flow removes its loser row directly instead.
  const row = await readContactFull(workspaceId, id);
  if (!row) return null;
  await getDb().transaction(async (tx) => {
    const label = await tx.orm.public.CrmContact.select("name")
      .where({ id, workspaceId })
      .first();
    const deleted = await tx.orm.public.CrmContact.select("id")
      .where({ id, workspaceId })
      .update({ deletedAt: Temporal.Instant.from(new Date().toISOString()) });
    if (!deleted) return null;
    if (label && audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput("contact", id, label.name, "deleted", audit),
      );
    }
    return deleted;
  });
  return row;
}

/** Clears a delete tombstone. `null` when the contact is absent. */
export async function restoreContact(
  workspaceId: string,
  id: string,
  audit?: { actorId: string | null; actorName?: string | null },
): Promise<CrmContactRecord | null> {
  const row = await readContactFull(workspaceId, id);
  if (!row) return null;
  await getDb().transaction(async (tx) => {
    const label = await tx.orm.public.CrmContact.select("name")
      .where({ id, workspaceId })
      .first();
    const restored = await tx.orm.public.CrmContact.select("id")
      .where({ id, workspaceId })
      .update({ deletedAt: null });
    if (!restored) return null;
    if (label && audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput("contact", id, label.name, "restored", audit),
      );
    }
    return restored;
  });
  return row;
}

/**
 * Rewrites one contact's ordered email or phone entries. The incoming list is
 * the complete ordered set: kept entries are repositioned, missing ones are
 * created at the tail positions, and removed ones are deleted. Two passes so
 * the (contact_id, position) unique key never sees two rows claiming one
 * position mid-write, the same way the stage rewrite does it. Shared with the
 * merge flow.
 */
export async function rewriteContactEmails(
  tx: Tx,
  contactId: string,
  values: readonly CrmContactValueInput[],
): Promise<void> {
  const existing = await tx.orm.public.CrmContactEmail.select("id", "position")
    .where({ contactId })
    .orderBy((e) => e.position.asc())
    .all();
  const keptCount = Math.min(existing.length, values.length);
  // Pass 1: move the kept entries out of the way (negative positions) so the
  // deletions and creations can never collide with their final positions.
  for (const [index, entry] of existing.slice(0, keptCount).entries()) {
    await tx.orm.public.CrmContactEmail.select("id")
      .where({ id: entry.id })
      .update({ position: -(index + 1) });
  }
  // Pass 2: delete the removed entries.
  for (const entry of existing.slice(values.length)) {
    await tx.orm.public.CrmContactEmail.select("id")
      .where({ id: entry.id })
      .delete();
  }
  // Pass 3: hand out the final positions, creating the new tail entries.
  for (const [index, value] of values.entries()) {
    const kept = index < keptCount ? existing[index] : null;
    if (kept) {
      await tx.orm.public.CrmContactEmail.select("id")
        .where({ id: kept.id })
        .update({ value: asVarchar<320>(value.value), position: index });
    } else {
      await tx.orm.public.CrmContactEmail.select("id").create({
        contactId,
        value: asVarchar<320>(value.value),
        position: index,
      });
    }
  }
}

export async function rewriteContactPhones(
  tx: Tx,
  contactId: string,
  values: readonly CrmContactValueInput[],
): Promise<void> {
  const existing = await tx.orm.public.CrmContactPhone.select("id", "position")
    .where({ contactId })
    .orderBy((p) => p.position.asc())
    .all();
  const keptCount = Math.min(existing.length, values.length);
  for (const [index, entry] of existing.slice(0, keptCount).entries()) {
    await tx.orm.public.CrmContactPhone.select("id")
      .where({ id: entry.id })
      .update({ position: -(index + 1) });
  }
  for (const entry of existing.slice(values.length)) {
    await tx.orm.public.CrmContactPhone.select("id")
      .where({ id: entry.id })
      .delete();
  }
  for (const [index, value] of values.entries()) {
    const kept = index < keptCount ? existing[index] : null;
    if (kept) {
      await tx.orm.public.CrmContactPhone.select("id")
        .where({ id: kept.id })
        .update({ value: asVarchar<40>(value.value), position: index });
    } else {
      await tx.orm.public.CrmContactPhone.select("id").create({
        contactId,
        value: asVarchar<40>(value.value),
        position: index,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Opportunities

/**
 * Every opportunity of the workspace with its company name, primary contact
 * name, and stage, oldest first.
 */
export async function listOpportunities(
  workspaceId: string,
): Promise<CrmOpportunityRecord[]> {
  const rows = await getDb()
    .orm.public.CrmOpportunity.select(...opportunityFields)
    .include("company", (company) => company.select("name"))
    .include("primaryContact", (contact) => contact.select("name"))
    .include("stage", (stage) => stage.select("name", "position"))
    .include("tags", (tags) => tags.select("tagId"))
    .include("contacts", (contacts) =>
      contacts.select("contactId", "position").orderBy((c) => c.position.asc()),
    )
    .include("followers", (followers) => followers.select("memberId"))
    .include("customValues", (values) => values.select("fieldId", "value"))
    .where({ workspaceId })
    .orderBy((o) => o.createdAt.asc())
    .all();
  return rows.map(toOpportunityRecord);
}

export async function listDashboardOpportunities(
  workspaceId: string,
  createdSince: Instant,
  createdBefore: Instant,
) {
  const rows = await getDb()
    .orm.public.CrmOpportunity.select("status", "amount", "source", "createdAt")
    .include("stage", (stage) => stage.select("name"))
    .where((opportunity) =>
      and(
        opportunity.workspaceId.eq(workspaceId),
        opportunity.createdAt.gte(createdSince),
        opportunity.createdAt.lt(createdBefore),
      ),
    )
    .orderBy((opportunity) => opportunity.createdAt.asc())
    .all();
  return rows.map((row) => {
    if (!row.stage) throw new Error("The opportunity's stage row is gone.");
    return {
      status: row.status,
      stageName: row.stage.name,
      amount: row.amount === null ? null : Number(row.amount),
      source: row.source,
      createdAt: row.createdAt.toString(),
    };
  });
}

async function readOpportunity(
  workspaceId: string,
  id: string,
): Promise<OpportunityRow | null> {
  return getDb()
    .orm.public.CrmOpportunity.select(...opportunityFields)
    .include("company", (company) => company.select("name"))
    .include("primaryContact", (contact) => contact.select("name"))
    .include("stage", (stage) => stage.select("name", "position"))
    .include("tags", (tags) => tags.select("tagId"))
    .include("contacts", (contacts) =>
      contacts.select("contactId", "position").orderBy((c) => c.position.asc()),
    )
    .include("followers", (followers) => followers.select("memberId"))
    .include("customValues", (values) => values.select("fieldId", "value"))
    .where({ id, workspaceId })
    .first();
}

/**
 * Rewrites the opportunity's association rows. Each given list is the complete
 * set; a missing key leaves that association untouched. Deleting all of a
 * kind before inserting avoids the ordered-position unique key colliding
 * mid-write.
 */
async function rewriteOpportunityAssociations(
  tx: Tx,
  workspaceId: string,
  opportunityId: string,
  input: CrmOpportunityAssociationInput,
): Promise<void> {
  if (input.tagIds !== undefined) {
    await tx.orm.public.CrmOpportunityTag.select("tagId")
      .where({ opportunityId })
      .delete();
    for (const tagId of input.tagIds) {
      await tx.orm.public.CrmOpportunityTag.select("tagId").create({
        opportunityId,
        tagId,
      });
    }
  }
  if (input.contactIds !== undefined) {
    await tx.orm.public.CrmOpportunityContact.select("contactId")
      .where({ opportunityId })
      .delete();
    for (const [position, contactId] of input.contactIds.entries()) {
      await tx.orm.public.CrmOpportunityContact.select("contactId").create({
        opportunityId,
        contactId,
        position,
      });
    }
  }
  if (input.followerIds !== undefined) {
    await tx.orm.public.CrmOpportunityFollower.select("memberId")
      .where({ opportunityId })
      .delete();
    for (const memberId of input.followerIds) {
      await tx.orm.public.CrmOpportunityFollower.select("memberId").create({
        opportunityId,
        memberId,
      });
    }
  }
  if (input.customValues !== undefined) {
    await tx.orm.public.CrmOpportunityCustomValue.select("id")
      .where({ opportunityId })
      .delete();
    for (const value of input.customValues) {
      await tx.orm.public.CrmOpportunityCustomValue.select("id").create({
        workspaceId,
        opportunityId,
        fieldId: value.fieldId,
        value: asVarcharOrNull<1000>(value.value),
      });
    }
  }
}

function opportunityScalarFields(
  input: CrmOpportunitySave | CrmOpportunityUpdate,
) {
  return {
    ...(input.companyId !== undefined ? { companyId: input.companyId } : {}),
    ...(input.stageId !== undefined ? { stageId: input.stageId } : {}),
    ...(input.pipelineId !== undefined ? { pipelineId: input.pipelineId } : {}),
    ...(input.title !== undefined
      ? { title: asVarchar<140>(input.title) }
      : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.amount !== undefined
      ? { amount: input.amount === null ? null : asAmount(input.amount) }
      : {}),
    ...(input.probability !== undefined
      ? { probability: input.probability }
      : {}),
    ...(input.primaryEmail !== undefined
      ? { primaryEmail: asVarcharOrNull<320>(input.primaryEmail) }
      : {}),
    ...(input.primaryPhone !== undefined
      ? { primaryPhone: asVarcharOrNull<50>(input.primaryPhone) }
      : {}),
    ...(input.businessName !== undefined
      ? { businessName: asVarcharOrNull<160>(input.businessName) }
      : {}),
    ...(input.expectedCloseDate !== undefined
      ? { expectedCloseDate: input.expectedCloseDate }
      : {}),
    ...(input.source !== undefined
      ? { source: asVarcharOrNull<120>(input.source) }
      : {}),
    ...(input.lostReason !== undefined
      ? { lostReason: asVarcharOrNull<200>(input.lostReason) }
      : {}),
    ...(input.primaryContactId !== undefined
      ? { primaryContactId: input.primaryContactId }
      : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...(input.conversationId !== undefined
      ? { conversationId: input.conversationId }
      : {}),
  };
}

export async function createOpportunity(
  workspaceId: string,
  input: CrmOpportunitySave,
  audit?: { actorId: string | null; actorName?: string | null },
): Promise<CrmOpportunityRecord> {
  const db = getDb();
  const createdId = await db.transaction(async (tx) => {
    const stage = await tx.orm.public.CrmStage.select("id", "pipelineId")
      .where({ id: input.stageId, workspaceId })
      .first();
    if (!stage) throw new StageNotFoundError();
    const pipelineId =
      input.pipelineId !== undefined ? input.pipelineId : stage.pipelineId;
    await assertRelatedRows(tx, workspaceId, {
      companyId: input.companyId,
      stageId: input.stageId,
      contactId: input.primaryContactId,
      conversationId: input.conversationId,
      pipelineId,
      ownerId: input.ownerId,
      tagIds: input.tagIds,
      contactIds: input.contactIds,
      followerIds: input.followerIds,
      customFieldIds: input.customValues?.map((value) => value.fieldId),
    });
    const created = await tx.orm.public.CrmOpportunity.select("id").create({
      workspaceId,
      ...(pipelineId !== null ? { pipelineId } : {}),
      ...opportunityScalarFields(input),
      title: asVarchar<140>(input.title),
      ...(input.ownerId !== undefined ? { ownerId: input.ownerId } : {}),
    });
    await rewriteOpportunityAssociations(tx, workspaceId, created.id, input);
    if (audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput("opportunity", created.id, input.title, "created", audit),
      );
    }
    return created.id;
  });
  const row = await readOpportunity(workspaceId, createdId);
  if (!row) throw new Error("The opportunity row is gone.");
  return toOpportunityRecord(row);
}

/** One update covers stage moves, status changes, associations, and field edits. */
export async function updateOpportunity(
  workspaceId: string,
  id: string,
  input: CrmOpportunityUpdate,
  audit?: { actorId: string | null; actorName?: string | null },
): Promise<CrmOpportunityRecord | null> {
  const db = getDb();
  const changed = changedInputKeys(input);
  const updated = await db.transaction(async (tx) => {
    await assertRelatedRows(tx, workspaceId, {
      companyId: input.companyId,
      stageId: input.stageId,
      contactId: input.primaryContactId,
      conversationId: input.conversationId,
      pipelineId: input.pipelineId,
      tagIds: input.tagIds,
      contactIds: input.contactIds,
      followerIds: input.followerIds,
      customFieldIds: input.customValues?.map((value) => value.fieldId),
    });
    const stage =
      input.stageId === undefined
        ? null
        : await tx.orm.public.CrmStage.select("pipelineId")
            .where({ id: input.stageId, workspaceId })
            .first();
    if (input.stageId !== undefined && !stage) throw new StageNotFoundError();
    const scalarInput = stage
      ? { ...input, pipelineId: stage.pipelineId }
      : input;
    const row = await tx.orm.public.CrmOpportunity.select("id", "title")
      .where({ id, workspaceId })
      .update(opportunityScalarFields(scalarInput));
    if (!row) return null;
    await rewriteOpportunityAssociations(tx, workspaceId, id, input);
    if (audit && changed.length > 0) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput(
          "opportunity",
          id,
          row.title,
          "edited",
          audit,
          auditEditedSummary(changed),
        ),
      );
    }
    return row;
  });
  if (!updated) return null;
  const fresh = await readOpportunity(workspaceId, id);
  if (!fresh) throw new Error("The opportunity row is gone.");
  return toOpportunityRecord(fresh);
}

export async function deleteOpportunity(
  workspaceId: string,
  id: string,
  audit?: { actorId: string | null; actorName?: string | null },
): Promise<CrmOpportunityRecord | null> {
  const row = await readOpportunity(workspaceId, id);
  if (!row) return null;
  const deleted = await getDb().transaction(async (tx) => {
    const label = await tx.orm.public.CrmOpportunity.select("title")
      .where({ id, workspaceId })
      .first();
    const deleted = await tx.orm.public.CrmOpportunity.select("id")
      .where({ id, workspaceId })
      .delete();
    if (!deleted) return null;
    if (label && audit) {
      await recordAuditEvent(
        tx,
        workspaceId,
        auditInput("opportunity", id, label.title, "deleted", audit),
      );
    }
    return deleted;
  });
  return deleted ? toOpportunityRecord(row) : null;
}

// ---------------------------------------------------------------------------
// Settings (the lazy bootstrap)

const DEFAULT_STAGES: readonly {
  name: string;
  position: number;
  probability: number;
}[] = [
  { name: "New", position: 0, probability: 10 },
  { name: "Qualified", position: 1, probability: 25 },
  { name: "Proposal", position: 2, probability: 50 },
  { name: "Negotiation", position: 3, probability: 75 },
];

async function readSettings(
  workspaceId: string,
  pipelineId?: string,
): Promise<CrmSettingsRecord | null> {
  const row = await getDb()
    .orm.public.CrmSettings.select(
      "currency",
      "riskHighSlips",
      "riskHighDays",
      "riskMediumSlips",
      "riskMediumDays",
    )
    .where({ workspaceId })
    .first();
  if (!row) return null;
  const targetPipelineId =
    pipelineId ?? (await getPrimaryPipelineId(workspaceId));
  const stages = targetPipelineId
    ? await getDb()
        .orm.public.CrmStage.select(...stageColumns)
        .where((stage) =>
          and(
            stage.workspaceId.eq(workspaceId),
            stage.pipelineId.eq(targetPipelineId),
          ),
        )
        .orderBy((s) => s.position.asc())
        .all()
    : [];
  return {
    currency: row.currency,
    riskHighSlips: row.riskHighSlips,
    riskHighDays: row.riskHighDays,
    riskMediumSlips: row.riskMediumSlips,
    riskMediumDays: row.riskMediumDays,
    stages: stages.map(toStageRecord),
  };
}

/**
 * The workspace's CRM settings and the primary pipeline's stages, creating
 * both with defaults when missing: currency "USD", a "Sales Pipeline", and the
 * four default stages (New, Qualified, Proposal, Negotiation). Concurrent first
 * access converges on the settings row's and pipeline position's unique keys;
 * default stages are only inserted while the primary pipeline has none.
 */
export async function getCrmSettings(
  workspaceId: string,
): Promise<CrmSettingsRecord> {
  const existing = await readSettings(workspaceId);
  if (existing && existing.stages.length > 0) return existing;
  await getDb().transaction(async (tx) => {
    if (!existing) {
      try {
        await tx.orm.public.CrmSettings.select("id").create({
          workspaceId,
          currency: asVarchar<3>("USD"),
        });
      } catch (error) {
        if (!isUniqueViolation(error, "crm_settings_workspace_id_key")) {
          throw error;
        }
      }
    }
    const pipelineId = await ensureDefaultPipeline(workspaceId, tx);
    const hasStages = await tx.orm.public.CrmStage.select("id")
      .where((stage) =>
        and(stage.workspaceId.eq(workspaceId), stage.pipelineId.eq(pipelineId)),
      )
      .first();
    if (!hasStages) {
      try {
        for (const stage of DEFAULT_STAGES) {
          await tx.orm.public.CrmStage.select("id").create({
            workspaceId,
            pipelineId,
            name: asVarchar<60>(stage.name),
            position: stage.position,
            probability: stage.probability,
          });
        }
      } catch (error) {
        if (
          !isUniqueViolation(error, {
            prefix: "crm_stages_pipeline_id_position_key",
          })
        ) {
          throw error;
        }
      }
    }
  });
  const result = await readSettings(workspaceId);
  if (!result) throw new Error("The CRM settings row is gone.");
  return result;
}

/**
 * Saves the settings. When `stages` is given, the primary pipeline's full
 * ordered stage list is rewritten in one transaction: kept stages are edited,
 * missing ones are created at the tail positions, and removed ones are deleted.
 * `StageInUseError` when a removed stage still has opportunities.
 */
export async function updateCrmSettings(
  workspaceId: string,
  update: CrmSettingsUpdate,
): Promise<CrmSettingsRecord> {
  await getCrmSettings(workspaceId);
  const pipelineId = await getPrimaryPipelineId(workspaceId);
  if (!pipelineId) throw new Error("The workspace has no pipeline.");
  await getDb().transaction(async (tx) => {
    const row = await tx.orm.public.CrmSettings.select("id")
      .where({ workspaceId })
      .update({
        ...(update.currency !== undefined
          ? { currency: asVarchar<3>(update.currency) }
          : {}),
        ...(update.riskHighSlips !== undefined
          ? { riskHighSlips: update.riskHighSlips }
          : {}),
        ...(update.riskHighDays !== undefined
          ? { riskHighDays: update.riskHighDays }
          : {}),
        ...(update.riskMediumSlips !== undefined
          ? { riskMediumSlips: update.riskMediumSlips }
          : {}),
        ...(update.riskMediumDays !== undefined
          ? { riskMediumDays: update.riskMediumDays }
          : {}),
      });
    if (!row) throw new Error("The CRM settings row is gone.");
    if (update.stages !== undefined) {
      await rewriteStages(tx, workspaceId, pipelineId, update.stages);
    }
  });
  const result = await readSettings(workspaceId, pipelineId);
  if (!result) throw new Error("The CRM settings row is gone.");
  return result;
}

async function rewriteStages(
  tx: Tx,
  workspaceId: string,
  pipelineId: string,
  stages: readonly CrmStageInput[],
): Promise<void> {
  const existing = await tx.orm.public.CrmStage.select(...stageColumns)
    .where((stage) =>
      and(stage.workspaceId.eq(workspaceId), stage.pipelineId.eq(pipelineId)),
    )
    .orderBy((s) => s.position.asc())
    .all();
  const byId = new Map(existing.map((stage) => [stage.id, stage]));
  for (const stage of stages) {
    if (stage.id !== undefined && !byId.has(stage.id)) {
      throw new StageNotFoundError();
    }
  }
  const keptIds = new Set(
    stages.flatMap((stage) => (stage.id !== undefined ? [stage.id] : [])),
  );
  for (const stage of existing) {
    if (keptIds.has(stage.id)) continue;
    try {
      await tx.orm.public.CrmStage.select("id")
        .where({ id: stage.id, workspaceId })
        .delete();
    } catch (error) {
      if (isForeignKeyViolation(error)) throw new StageInUseError();
      throw error;
    }
  }
  const kept = stages.filter(
    (stage): stage is CrmStageInput & { id: string } => stage.id !== undefined,
  );
  // Two passes so the (pipeline_id, position) unique key never sees two rows
  // claiming one position mid-write: first move the kept stages out of the
  // way (negative positions), then hand out the final positions.
  for (const [index, stage] of kept.entries()) {
    await tx.orm.public.CrmStage.select("id")
      .where({ id: stage.id, workspaceId })
      .update({ position: -(index + 1) });
  }
  for (const [index, stage] of kept.entries()) {
    const previous = byId.get(stage.id);
    await tx.orm.public.CrmStage.select("id")
      .where({ id: stage.id, workspaceId })
      .update({
        name: asVarchar<60>(stage.name),
        position: index,
        probability: stage.probability ?? previous?.probability ?? 0,
        showInFunnelChart:
          stage.showInFunnelChart ?? previous?.showInFunnelChart ?? true,
        showInStageDistribution:
          stage.showInStageDistribution ??
          previous?.showInStageDistribution ??
          true,
      });
  }
  const created = stages.filter((stage) => stage.id === undefined);
  for (const [offset, stage] of created.entries()) {
    await tx.orm.public.CrmStage.select("id").create({
      workspaceId,
      pipelineId,
      name: asVarchar<60>(stage.name),
      position: kept.length + offset,
      probability: stage.probability ?? 0,
      showInFunnelChart: stage.showInFunnelChart ?? true,
      showInStageDistribution: stage.showInStageDistribution ?? true,
    });
  }
}
