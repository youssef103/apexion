/** The workspace's currency, formatted the same on server and client. */
export function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(
    amount,
  );
}
