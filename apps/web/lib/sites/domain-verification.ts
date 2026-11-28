import { promises as dns } from "node:dns";

export const TXT_PREFIX = "_systemcraft";

const VERIFICATION_LABEL = "systemcraft-site-verification=";

/**
 * Reduce a user-entered domain to a bare, lowercase hostname suitable for a
 * DNS lookup. Anything that is not a plausible public hostname becomes "".
 */
export function normalizeSiteDomain(domain: string): string {
  if (typeof domain !== "string") return "";

  let host = domain.toLowerCase().trim();
  if (!host) return "";

  host = host.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/\//, "");
  host = host.replace(/^\*\./, "");

  const pathStart = host.search(/[/?#]/);
  if (pathStart !== -1) host = host.slice(0, pathStart);

  if (host.startsWith("[")) {
    const close = host.indexOf("]");
    host = close === -1 ? "" : host.slice(1, close);
  } else {
    const colon = host.indexOf(":");
    if (colon !== -1) host = host.slice(0, colon);
  }

  host = host.replace(/\.$/, "");
  if (!host) return "";

  const labels = host.split(".");
  if (labels.length < 2 || labels[labels.length - 1].length < 2) return "";

  const labelPattern = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
  for (const label of labels) {
    if (label.length > 63 || !labelPattern.test(label)) return "";
  }

  return host;
}

export function verificationHost(domain: string): string {
  const host = normalizeSiteDomain(domain);
  return host ? `${TXT_PREFIX}.${host}` : "";
}

export function verificationValue(token: string): string {
  return `${VERIFICATION_LABEL}${token}`;
}

export function txtMatches(
  records: readonly string[][],
  token: string,
): boolean {
  const expected = verificationValue(token);
  return records.some((chunks) => chunks.join("") === expected);
}

export type TxtResolver = (host: string) => Promise<string[][]>;

export function createTxtResolver(resolveTxt?: TxtResolver): TxtResolver {
  const resolve = resolveTxt ?? ((host: string) => dns.resolveTxt(host));
  return async (host) => {
    try {
      return await resolve(host);
    } catch {
      return [];
    }
  };
}

export async function verifyDomainTxt(input: {
  domain: string;
  token: string;
  resolveTxt?: TxtResolver;
}): Promise<boolean> {
  const host = verificationHost(input.domain);
  if (!host) return false;

  const records = await createTxtResolver(input.resolveTxt)(host);
  return txtMatches(records, input.token);
}
