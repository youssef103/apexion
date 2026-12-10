// ---------------------------------------------------------------------------
// Money helpers shared by the affiliate and ad-growth modules.

/**
 * Parses a Postgres numeric/bigint sum returned as text. Sums are cast to text
 * in SQL (`sum(x)::text`) because `::int` overflows past 2^31 and the int8
 * codec's JS type is not guaranteed to be a number. Throws instead of silently
 * losing precision, since this feeds ledger balances.
 */
export function parseMinorSum(value: string | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const text = value.trim();
  if (!/^-?\d+$/.test(text)) {
    // numeric sums may come back as "12.0000"; only whole minor units are valid
    if (/^-?\d+\.0+$/.test(text)) return parseMinorSum(text.split(".")[0]);
    throw new RangeError(`Not a whole minor-unit amount: ${text}`);
  }
  const big = BigInt(text);
  if (
    big > BigInt(Number.MAX_SAFE_INTEGER) ||
    big < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw new RangeError(`Amount exceeds safe integer range: ${text}`);
  }
  return Number(big);
}

/** Decimal digits of a currency's minor unit (JPY 0, USD 2, KWD 3). */
export function currencyMinorDigits(currency: string): number {
  try {
    const digits = new Intl.NumberFormat("en", {
      style: "currency",
      currency: currency.toUpperCase(),
    }).resolvedOptions().maximumFractionDigits;
    return typeof digits === "number" ? digits : 2;
  } catch {
    return 2;
  }
}

/** Provider stats report spend in major units (e.g. 12.34); convert to minor units of `currency`. */
export function spendToMinorFor(spend: number, currency: string): number {
  if (!Number.isFinite(spend)) return 0;
  return Math.round(spend * 10 ** currencyMinorDigits(currency));
}
