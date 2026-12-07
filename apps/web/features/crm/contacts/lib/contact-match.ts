type MatchableContact = {
  emails: readonly { value: string }[];
  phones: readonly { value: string }[];
};

const PHONE_MATCH_DIGITS = 9;
const PHONE_MIN_DIGITS = 7;

function emailKey(value: string): string {
  return value.trim().toLowerCase();
}

/** The last digits of a number, so a country code or formatting can't hide a match. */
function phoneKey(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  return digits.length >= PHONE_MIN_DIGITS
    ? digits.slice(-PHONE_MATCH_DIGITS)
    : null;
}

/**
 * Contacts that already carry the same email or phone as the given details.
 * Emails compare case-insensitively; phones compare on their last nine digits.
 */
export function findContactMatches<T extends MatchableContact>(
  contacts: readonly T[],
  input: { email: string | null; phone: string | null },
): T[] {
  const email = input.email ? emailKey(input.email) : null;
  const phone = input.phone ? phoneKey(input.phone) : null;
  return contacts.filter(
    (contact) =>
      (email !== null &&
        contact.emails.some((entry) => emailKey(entry.value) === email)) ||
      (phone !== null &&
        contact.phones.some((entry) => phoneKey(entry.value) === phone)),
  );
}
