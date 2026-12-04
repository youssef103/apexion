import assert from "node:assert/strict";
import test from "node:test";
import {
  CRM_COMPANY_NAME_MAX_LENGTH,
  CRM_CONTACT_NAME_MAX_LENGTH,
  CRM_CONTACT_SOURCE_MAX_LENGTH,
  CRM_DOMAIN_MAX_LENGTH,
  CRM_JOB_TITLE_MAX_LENGTH,
  CRM_NOTES_MAX_LENGTH,
  CRM_OPPORTUNITY_TITLE_MAX_LENGTH,
  CRM_PHONE_MAX_LENGTH,
  CRM_POSTAL_CODE_MAX_LENGTH,
  CRM_STAGE_NAME_MAX_LENGTH,
  CRM_WEBSITE_MAX_LENGTH,
  crmCompanySchema,
  crmContactSchema,
  crmOpportunitySchema,
  crmSettingsSchema,
  crmStageSchema,
  mergeCrmContactsInputSchema,
  saveCrmCompanySchema,
  saveCrmContactSchema,
  saveCrmOpportunitySchema,
  saveCrmSettingsSchema,
} from "./crm.ts";

const UUID = "5f0b3c1e-9a4d-4e2f-8b6c-1a2b3c4d5e6f";
const OTHER_UUID = "1a2b3c4d-5e6f-4a9b-8c7d-2b3c4d5e6f7a";

const VALID_STAGE = { id: UUID, name: "Qualified", position: 0 };

const VALID_COMPANY = {
  id: UUID,
  name: "Acme Inc",
  website: null,
  notes: null,
  domain: null,
  phone: null,
  email: null,
  street: null,
  city: null,
  state: null,
  country: null,
  postalCode: null,
  createdAt: "2026-11-14T00:00:00.000Z",
  updatedAt: "2026-11-14T00:00:00.000Z",
};

const THIRD_UUID = "9b8a7c6d-5e4f-4a3b-8c1d-0e9f8a7b6c5d";

const VALID_CONTACT = {
  id: UUID,
  companyId: OTHER_UUID,
  companyName: "Acme Inc",
  ownerId: null,
  name: "Robin Example",
  jobTitle: null,
  dateOfBirth: null,
  source: null,
  avatarKey: null,
  type: null,
  timeZone: null,
  emails: [],
  phones: [],
  tags: [],
  customValues: [],
  dnd: false,
  dndEmail: false,
  dndSms: false,
  dndCalls: false,
  dndInbound: false,
  createdAt: "2026-11-14T00:00:00.000Z",
  updatedAt: "2026-11-14T00:00:00.000Z",
};

const FULL_CONTACT = {
  ...VALID_CONTACT,
  avatarKey: "workspaces/w/avatars/contact.png",
  type: "customer",
  timeZone: "Europe/Berlin",
  dateOfBirth: "1990-05-14",
  source: "Website",
  emails: [
    { id: UUID, value: "robin@example.com", position: 0 },
    { id: OTHER_UUID, value: "robin@example.org", position: 1 },
  ],
  phones: [{ id: UUID, value: "+49 30 123456", position: 0 }],
  tags: [
    {
      id: THIRD_UUID,
      name: "VIP",
      color: "red",
      createdAt: "2026-11-14T00:00:00.000Z",
      updatedAt: "2026-11-14T00:00:00.000Z",
    },
  ],
  customValues: [{ fieldId: THIRD_UUID, value: "42" }],
  dnd: true,
  dndEmail: true,
  dndSms: true,
  dndCalls: true,
  dndInbound: true,
};

const VALID_OPPORTUNITY = {
  id: UUID,
  title: "Acme roll-out",
  companyId: OTHER_UUID,
  companyName: "Acme",
  primaryContactId: null,
  primaryContactName: null,
  ownerId: UUID,
  stageId: OTHER_UUID,
  stageName: "Qualified",
  stagePosition: 1,
  status: "open",
  amount: null,
  expectedCloseDate: null,
  notes: null,
  conversationId: null,
  pipelineId: null,
  primaryEmail: null,
  primaryPhone: null,
  businessName: null,
  source: null,
  lostReason: null,
  probability: null,
  tagIds: [],
  contactIds: [],
  followerIds: [],
  customValues: [],
  createdAt: "2026-11-14T00:00:00.000Z",
  updatedAt: "2026-11-14T00:00:00.000Z",
};

test("accepts a stage and rejects bad names or positions", () => {
  assert.deepEqual(crmStageSchema.parse(VALID_STAGE), VALID_STAGE);
  for (const name of ["", "   ", "a".repeat(CRM_STAGE_NAME_MAX_LENGTH + 1)]) {
    assert.equal(
      crmStageSchema.safeParse({ ...VALID_STAGE, name }).success,
      false,
      name,
    );
  }
  for (const position of [-1, 0.5, "first"]) {
    assert.equal(
      crmStageSchema.safeParse({ ...VALID_STAGE, position }).success,
      false,
      String(position),
    );
  }
});

test("accepts settings with the USD default and rejects bad currency codes", () => {
  assert.deepEqual(crmSettingsSchema.parse({ stages: [] }), {
    currency: "USD",
    stages: [],
    riskHighSlips: 2,
    riskHighDays: 14,
    riskMediumSlips: 1,
    riskMediumDays: 7,
  });
  assert.deepEqual(
    crmSettingsSchema.parse({ currency: "EUR", stages: [VALID_STAGE] }),
    {
      currency: "EUR",
      stages: [
        {
          ...VALID_STAGE,
          probability: 0,
          showInFunnelChart: true,
          showInStageDistribution: true,
        },
      ],
      riskHighSlips: 2,
      riskHighDays: 14,
      riskMediumSlips: 1,
      riskMediumDays: 7,
    },
  );
  for (const currency of ["usd", "US", "USDD", "US ", "€uro"]) {
    assert.equal(
      crmSettingsSchema.safeParse({ currency, stages: [] }).success,
      false,
      currency,
    );
  }
});

test("validates the settings update's stages-array shape", () => {
  assert.deepEqual(saveCrmSettingsSchema.parse({}), {});
  assert.deepEqual(saveCrmSettingsSchema.parse({ currency: "EUR" }), {
    currency: "EUR",
  });
  assert.deepEqual(
    saveCrmSettingsSchema.parse({ stages: [{ name: "New", position: 0 }] }),
    { stages: [{ name: "New", position: 0 }] },
  );
  assert.equal(
    saveCrmSettingsSchema.safeParse({
      stages: [{ id: "nope", name: "New", position: 0 }],
    }).success,
    false,
    "a non-uuid stage id",
  );
  assert.equal(
    saveCrmSettingsSchema.safeParse({
      stages: [{ name: "New", position: -1 }],
    }).success,
    false,
    "a negative position",
  );
  assert.equal(
    saveCrmSettingsSchema.safeParse({ currency: "usd" }).success,
    false,
  );
});

test("accepts a company and rejects bad details", () => {
  assert.deepEqual(crmCompanySchema.parse(VALID_COMPANY), VALID_COMPANY);
  assert.equal(
    crmCompanySchema.safeParse({
      ...VALID_COMPANY,
      website: "https://acme.example",
      notes: "Met at the fair.",
    }).success,
    true,
  );
  for (const name of ["", "   ", "a".repeat(CRM_COMPANY_NAME_MAX_LENGTH + 1)]) {
    assert.equal(
      crmCompanySchema.safeParse({ ...VALID_COMPANY, name }).success,
      false,
      name,
    );
  }
  for (const field of [
    { website: "a".repeat(CRM_WEBSITE_MAX_LENGTH + 1) },
    { notes: "a".repeat(CRM_NOTES_MAX_LENGTH + 1) },
    { id: "nope" },
  ]) {
    assert.equal(
      crmCompanySchema.safeParse({ ...VALID_COMPANY, ...field }).success,
      false,
      JSON.stringify(field),
    );
  }
});

test("the company save input carries only the editable fields", () => {
  assert.deepEqual(saveCrmCompanySchema.parse({ name: "Acme Inc" }), {
    name: "Acme Inc",
  });
  assert.deepEqual(
    saveCrmCompanySchema.parse({ name: "Acme Inc", id: UUID }),
    { name: "Acme Inc" },
    "the save input ignores an id",
  );
});

test("accepts a contact and rejects bad details", () => {
  assert.deepEqual(crmContactSchema.parse(VALID_CONTACT), VALID_CONTACT);
  for (const input of [
    { emails: [{ value: "not-an-email" }] },
    { name: "" },
    { name: "   " },
    { name: "a".repeat(CRM_CONTACT_NAME_MAX_LENGTH + 1) },
    { phones: [{ value: "a".repeat(CRM_PHONE_MAX_LENGTH + 1) }] },
    { jobTitle: "a".repeat(CRM_JOB_TITLE_MAX_LENGTH + 1) },
    { companyId: "nope" },
    { id: "nope" },
  ]) {
    assert.equal(
      crmContactSchema.safeParse({ ...VALID_CONTACT, ...input }).success,
      false,
      JSON.stringify(input),
    );
  }
});

test("accepts a full contact with arrays, type, time zone and dnd", () => {
  assert.deepEqual(crmContactSchema.parse(FULL_CONTACT), FULL_CONTACT);
});

test("accepts a contact with no company", () => {
  const standalone = {
    ...VALID_CONTACT,
    companyId: null,
    companyName: null,
  };
  assert.deepEqual(crmContactSchema.parse(standalone), standalone);
  for (const bad of [{ companyId: "" }, { companyName: undefined }]) {
    assert.equal(
      crmContactSchema.safeParse({ ...VALID_CONTACT, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("rejects a bad contact type", () => {
  for (const type of ["boss", "Lead", ""]) {
    assert.equal(
      crmContactSchema.safeParse({ ...VALID_CONTACT, type }).success,
      false,
      type,
    );
  }
  assert.equal(
    crmContactSchema.safeParse({ ...VALID_CONTACT, type: null }).success,
    true,
    "an existing contact has no type",
  );
});

test("rejects a fake time zone", () => {
  for (const timeZone of ["Mars/Olympus", "not-a-zone", ""]) {
    assert.equal(
      crmContactSchema.safeParse({ ...VALID_CONTACT, timeZone }).success,
      false,
      timeZone,
    );
  }
});

test("validates the contact's email and phone entries", () => {
  assert.equal(
    crmContactSchema.safeParse({
      ...VALID_CONTACT,
      emails: [{ id: "nope", value: "robin@example.com", position: 0 }],
    }).success,
    false,
    "a non-uuid entry id",
  );
  assert.equal(
    crmContactSchema.safeParse({
      ...VALID_CONTACT,
      emails: [{ id: UUID, value: "not-an-email", position: 0 }],
    }).success,
    false,
    "a non-email value",
  );
  assert.equal(
    crmContactSchema.safeParse({
      ...VALID_CONTACT,
      emails: [{ id: UUID, value: "robin@example.com", position: -1 }],
    }).success,
    false,
    "a negative position",
  );
  assert.equal(
    crmContactSchema.safeParse({
      ...VALID_CONTACT,
      phones: [
        { id: UUID, value: "a".repeat(CRM_PHONE_MAX_LENGTH + 1), position: 0 },
      ],
    }).success,
    false,
    "an over-long phone value",
  );
  assert.equal(
    crmContactSchema.safeParse({
      ...VALID_CONTACT,
      phones: [{ id: UUID, value: "+49 30 123456", position: 0 }],
    }).success,
    true,
    "a free-form phone value",
  );
});

test("the contact save input references its company and takes no id or owner", () => {
  const input = {
    companyId: OTHER_UUID,
    name: "Robin Example",
  };
  assert.deepEqual(saveCrmContactSchema.parse(input), input);
  assert.deepEqual(
    saveCrmContactSchema.parse({ companyId: null, name: "Robin Example" }),
    { companyId: null, name: "Robin Example" },
    "a null company id saves a contact without a company",
  );
  assert.deepEqual(
    saveCrmContactSchema.parse({ name: "Robin Example" }),
    { name: "Robin Example" },
    "the save input may omit the company id",
  );
  assert.equal(
    saveCrmContactSchema.safeParse({ companyId: "nope", name: "Robin Example" })
      .success,
    false,
    "a non-uuid company id is still rejected",
  );
  assert.deepEqual(
    saveCrmContactSchema.parse({ ...input, id: UUID, ownerId: UUID }),
    input,
    "the save input ignores ids and owners",
  );
  assert.deepEqual(
    saveCrmContactSchema.parse({ ...input, avatarKey: "some-key" }),
    { ...input, avatarKey: "some-key" },
    "the save input carries the upload flow's avatar key",
  );
  assert.deepEqual(
    saveCrmContactSchema.parse({ ...input, avatarKey: null }),
    { ...input, avatarKey: null },
    "a null avatar key clears the contact image",
  );
});

test("the contact save input's arrays carry values only, in order", () => {
  const minimal = { companyId: OTHER_UUID, name: "Robin Example" };
  assert.deepEqual(saveCrmContactSchema.parse(minimal), minimal);
  assert.deepEqual(
    saveCrmContactSchema.parse({
      ...minimal,
      emails: [{ value: "robin@example.com" }],
      phones: [{ value: "+49 30 123456" }],
    }),
    {
      ...minimal,
      emails: [{ value: "robin@example.com" }],
      phones: [{ value: "+49 30 123456" }],
    },
  );
  assert.deepEqual(
    saveCrmContactSchema.parse({
      ...minimal,
      emails: [{ id: UUID, value: "robin@example.com", position: 3 }],
    }),
    { ...minimal, emails: [{ value: "robin@example.com" }] },
    "the save input strips entry ids and positions",
  );
  assert.deepEqual(
    saveCrmContactSchema.parse({ ...minimal, emails: [], phones: [] }),
    { ...minimal, emails: [], phones: [] },
    "an empty list is the complete clear-all set",
  );
  for (const bad of [
    { emails: [{ value: "not-an-email" }] },
    { phones: [{ value: "a".repeat(CRM_PHONE_MAX_LENGTH + 1) }] },
    { type: "boss" },
    { timeZone: "Mars/Olympus" },
  ]) {
    assert.equal(
      saveCrmContactSchema.safeParse({ ...minimal, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("the contact save input's optional fields accept clearing values", () => {
  const input = {
    companyId: OTHER_UUID,
    name: "Robin Example",
    type: "lead",
    timeZone: "Europe/Berlin",
    dnd: true,
    dndEmail: true,
    dndSms: true,
    dndCalls: true,
    dndInbound: true,
  };
  assert.deepEqual(saveCrmContactSchema.parse(input), input);
  assert.deepEqual(
    saveCrmContactSchema.parse({ ...input, type: null, timeZone: null }),
    { ...input, type: null, timeZone: null },
    "null clears type and time zone",
  );
});

test("accepts an opportunity and rejects bad details", () => {
  assert.deepEqual(
    crmOpportunitySchema.parse(VALID_OPPORTUNITY),
    VALID_OPPORTUNITY,
  );
  assert.equal(
    crmOpportunitySchema.safeParse({
      ...VALID_OPPORTUNITY,
      status: "won",
      amount: 1250.5,
      expectedCloseDate: "2026-12-01",
      primaryContactId: OTHER_UUID,
      conversationId: OTHER_UUID,
    }).success,
    true,
  );
  for (const input of [
    { title: "" },
    { title: "   " },
    { title: "a".repeat(CRM_OPPORTUNITY_TITLE_MAX_LENGTH + 1) },
    { amount: -1 },
    { status: "pending" },
    { expectedCloseDate: "2026-12-1" },
    { expectedCloseDate: "01-12-2026" },
    { expectedCloseDate: "2026-13-01" },
    { companyId: "nope" },
    { stageId: "nope" },
  ]) {
    assert.equal(
      crmOpportunitySchema.safeParse({ ...VALID_OPPORTUNITY, ...input })
        .success,
      false,
      JSON.stringify(input),
    );
  }
});

test("rejects calendar days that don't exist as close dates", () => {
  for (const expectedCloseDate of ["2026-02-31", "2026-04-31", "2026-02-29"]) {
    assert.equal(
      crmOpportunitySchema.safeParse({
        ...VALID_OPPORTUNITY,
        expectedCloseDate,
      }).success,
      false,
      expectedCloseDate,
    );
  }
  assert.equal(
    crmOpportunitySchema.safeParse({
      ...VALID_OPPORTUNITY,
      expectedCloseDate: "2028-02-29",
    }).success,
    true,
  );
});

test("the opportunity save input defaults to open and takes no id or owner", () => {
  const input = {
    title: "Acme roll-out",
    companyId: OTHER_UUID,
    stageId: UUID,
  };
  assert.deepEqual(saveCrmOpportunitySchema.parse(input), {
    ...input,
    status: "open",
  });
  assert.deepEqual(
    saveCrmOpportunitySchema.parse({ ...input, id: UUID, ownerId: UUID }),
    { ...input, status: "open" },
    "the save input ignores ids and owners",
  );
  for (const bad of [
    { ...input, status: "pending" },
    { ...input, amount: -5 },
    { ...input, expectedCloseDate: "tomorrow" },
  ]) {
    assert.equal(
      saveCrmOpportunitySchema.safeParse(bad).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("the opportunity save input accepts no company", () => {
  const parsed = saveCrmOpportunitySchema.parse({
    title: "Unassigned deal",
    companyId: null,
    stageId: UUID,
  });
  assert.equal(parsed.companyId, null);
});

test("a contact carries a birthday and a source", () => {
  assert.equal(
    crmContactSchema.safeParse({
      ...VALID_CONTACT,
      dateOfBirth: "1990-05-14",
      source: "Website",
    }).success,
    true,
  );
  for (const bad of [
    { dateOfBirth: "1990-5-14" },
    { dateOfBirth: "14-05-1990" },
    { dateOfBirth: "2026-02-31" },
    { dateOfBirth: "tomorrow" },
    { source: "a".repeat(CRM_CONTACT_SOURCE_MAX_LENGTH + 1) },
  ]) {
    assert.equal(
      crmContactSchema.safeParse({ ...VALID_CONTACT, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("the contact save validates the birthday and clears an empty source", () => {
  const input = {
    companyId: OTHER_UUID,
    name: "Robin Example",
    dateOfBirth: "1990-05-14",
  };
  assert.deepEqual(saveCrmContactSchema.parse(input), input);
  assert.deepEqual(
    saveCrmContactSchema.parse({ ...input, source: "  " }),
    { ...input, source: null },
    "an empty source clears the value",
  );
  assert.equal(
    saveCrmContactSchema.safeParse({ ...input, dateOfBirth: "tomorrow" })
      .success,
    false,
    "a fake birthday",
  );
  assert.deepEqual(
    saveCrmContactSchema.parse({ ...input, notes: "old text" }),
    input,
    "contact notes have moved to the notes table; the save ignores them",
  );
});

test("a company carries its address and contact details", () => {
  const full = {
    ...VALID_COMPANY,
    domain: "acme.example",
    phone: "+49 30 123456",
    email: "info@acme.example",
    street: "Main Street 1",
    city: "Berlin",
    state: "Berlin",
    country: "Germany",
    postalCode: "10115",
  };
  assert.deepEqual(crmCompanySchema.parse(full), full);
  for (const bad of [
    { domain: "a".repeat(CRM_DOMAIN_MAX_LENGTH + 1) },
    { phone: "a".repeat(CRM_PHONE_MAX_LENGTH + 1) },
    { email: "not-an-email" },
    { street: "a".repeat(201) },
    { city: "a".repeat(101) },
    { postalCode: "a".repeat(CRM_POSTAL_CODE_MAX_LENGTH + 1) },
  ]) {
    assert.equal(
      crmCompanySchema.safeParse({ ...full, ...bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
});

test("the company save clears its address fields with empty strings", () => {
  const input = {
    name: "Acme Inc",
    domain: "acme.example",
    phone: "+49 30 123456",
    email: "info@acme.example",
    city: "Berlin",
  };
  assert.deepEqual(saveCrmCompanySchema.parse(input), input);
  assert.deepEqual(
    saveCrmCompanySchema.parse({
      ...input,
      domain: "",
      phone: "  ",
      email: "",
      city: "",
    }),
    {
      ...input,
      domain: null,
      phone: null,
      email: null,
      city: null,
    },
    "an empty string clears the value",
  );
  assert.equal(
    saveCrmCompanySchema.safeParse({ ...input, email: "nope" }).success,
    false,
    "a bad email",
  );
});

test("the merge input picks sides for contested fields", () => {
  const input = {
    survivorId: UUID,
    loserId: OTHER_UUID,
    picks: { name: "loser", emails: "survivor" },
  };
  assert.deepEqual(mergeCrmContactsInputSchema.parse(input), input);
  assert.deepEqual(
    mergeCrmContactsInputSchema.parse({
      survivorId: UUID,
      loserId: OTHER_UUID,
      picks: {},
    }),
    { survivorId: UUID, loserId: OTHER_UUID, picks: {} },
    "no picks means every field keeps the survivor's value",
  );
  for (const bad of [
    { survivorId: UUID, loserId: UUID, picks: {} },
    { survivorId: "nope", loserId: OTHER_UUID, picks: {} },
    { survivorId: UUID, loserId: OTHER_UUID, picks: { name: "both" } },
    { survivorId: UUID, loserId: OTHER_UUID, picks: { name: null } },
  ]) {
    assert.equal(
      mergeCrmContactsInputSchema.safeParse(bad as unknown).success,
      false,
      JSON.stringify(bad),
    );
  }
});
