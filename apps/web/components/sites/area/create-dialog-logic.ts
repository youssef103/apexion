export function canChangeCreateDialogOpen(
  createPending: boolean,
  nextOpen: boolean,
): boolean {
  return nextOpen || !createPending;
}
