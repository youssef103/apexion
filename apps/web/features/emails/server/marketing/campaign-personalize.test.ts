import assert from "node:assert/strict";
import test, { mock } from "node:test";

let contactsOn = true;
let reads = 0;
mock.module("@systemcraft/db", {
  namedExports: {
    findContactsForChannelAddress: async (
      _workspaceId: string,
      _channel: string,
      address: string,
    ) => (address === "dana@example.com" ? ["contact-dana"] : []),
    getWorkspaceFeatures: async () => ({ contacts: contactsOn }),
    listCustomFields: async () => [],
    listCustomValues: async () => [{ key: "brand", value: "Acme" }],
    readActiveContactFull: async (_workspaceId: string, id: string) => {
      reads += 1;
      return id === "contact-dana"
        ? {
            id,
            name: "Dana Lee",
            emails: [{ value: "dana@example.com" }],
            phones: [],
            tags: [],
            customValues: [],
          }
        : null;
    },
  },
});

const { personalizeCampaignContent } =
  await import("./campaign-personalize.ts");

const content = {
  subject: "Hi {{contact.first_name | there}}",
  html: "<p>{{contact.first_name | there}} from {{custom_values.brand}}</p>",
  text: "{{contact.first_name | there}}",
};

test("fills each recipient's own fields, found by id or by email", async () => {
  const byId = await personalizeCampaignContent(
    "ws-1",
    { contactId: "contact-dana", email: "x@example.com" },
    content,
  );
  assert.equal(byId.subject, "Hi Dana");
  assert.equal(byId.html, "<p>Dana from Acme</p>");
  const byEmail = await personalizeCampaignContent(
    "ws-1",
    { contactId: null, email: "dana@example.com" },
    content,
  );
  assert.equal(byEmail.text, "Dana");
});

test("a recipient with no contact gets the fallbacks", async () => {
  const result = await personalizeCampaignContent(
    "ws-2",
    { contactId: null, email: "nobody@example.com" },
    content,
  );
  assert.equal(result.subject, "Hi there");
});

test("content without tokens is returned as is and reads nothing", async () => {
  const before = reads;
  const plain = { subject: "Hi", html: "<p>Hi</p>", text: "Hi" };
  const result = await personalizeCampaignContent(
    "ws-3",
    { contactId: "contact-dana", email: "dana@example.com" },
    plain,
  );
  assert.equal(result, plain);
  assert.equal(reads, before);
});

test("with the contacts area off, contact fields fall back", async () => {
  contactsOn = false;
  const result = await personalizeCampaignContent(
    "ws-4",
    { contactId: "contact-dana", email: "dana@example.com" },
    content,
  );
  assert.equal(result.subject, "Hi there");
  contactsOn = true;
});
