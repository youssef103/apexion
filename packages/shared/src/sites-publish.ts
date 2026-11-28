/**
 * Pure publish fence. The handler compares the version it read with the one
 * the caller expects; the database repeats the check under a transaction and
 * a revision compare-and-swap before writing any snapshot.
 */
export function canPublishVersion(
  currentVersion: number,
  expectedVersion: number,
): boolean {
  return (
    Number.isInteger(currentVersion) &&
    Number.isInteger(expectedVersion) &&
    currentVersion === expectedVersion
  );
}
