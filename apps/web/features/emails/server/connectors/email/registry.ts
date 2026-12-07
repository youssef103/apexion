import "server-only";
import {
  CREDENTIAL_KIND,
  resolveConnectorAuth,
} from "@/lib/marketing/connectors/registry";
import { fakeEmailConnector } from "@/lib/marketing/connectors/fake";
import { createBrevoConnector } from "./brevo";
import { createCustomerIoConnector } from "./customerio";
import { createLoopsConnector } from "./loops";
import { createMailchimpConnector } from "./mailchimp";
import type { EmailConnectorFactory, EmailProviderId } from "./types";

const FACTORIES: Record<EmailProviderId, EmailConnectorFactory> = {
  loops: createLoopsConnector,
  brevo: createBrevoConnector,
  customerio: createCustomerIoConnector,
  mailchimp: createMailchimpConnector,
};

/** Returns the fake whenever no readable credential is stored. */
export async function getEmailConnector(
  workspaceId: string,
  provider: EmailProviderId,
) {
  const auth = await resolveConnectorAuth(
    workspaceId,
    provider,
    CREDENTIAL_KIND.email,
  );
  if (!auth) return fakeEmailConnector;
  return FACTORIES[provider](auth);
}
