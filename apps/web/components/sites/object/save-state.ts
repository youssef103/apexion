export type SavePhase = "idle" | "saving" | "error" | "conflict";

export type SaveIndicator =
  | "saving"
  | "conflict"
  | "error"
  | "unsaved"
  | "saved";

export function deriveSaveIndicator(input: {
  phase: SavePhase;
  dirty: boolean;
}): SaveIndicator {
  if (input.phase === "saving") return "saving";
  if (input.phase === "conflict") return "conflict";
  if (input.phase === "error") return "error";
  return input.dirty ? "unsaved" : "saved";
}

const CONFLICT_CODES = new Set(["SITE_VERSION_CONFLICT", "CONFLICT"]);

/** True when an oRPC error says the object changed since this editor loaded it. */
export function isVersionConflict(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && CONFLICT_CODES.has(code);
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Autosave waits for quiet, never retries a payload that just failed, and never fights a conflict. */
export function shouldAutosave(input: {
  enabled: boolean;
  dirty: boolean;
  phase: SavePhase;
  nameValid: boolean;
  failedSnapshot: boolean;
}): boolean {
  return (
    input.enabled &&
    input.dirty &&
    input.nameValid &&
    !input.failedSnapshot &&
    (input.phase === "idle" || input.phase === "error")
  );
}

export const AUTOSAVE_DELAY_MS = 1500;

export type SnapshotRow = { id: string; version: number; path: string; createdAt: string };

/** Published snapshots grouped by version, newest first. A multi-page site writes one row per page. */
export function groupSnapshots(
  rows: readonly SnapshotRow[],
): Array<{ version: number; createdAt: string; paths: string[] }> {
  const byVersion = new Map<number, { version: number; createdAt: string; paths: string[] }>();
  for (const row of rows) {
    const group = byVersion.get(row.version);
    if (group) {
      group.paths.push(row.path);
      if (row.createdAt > group.createdAt) group.createdAt = row.createdAt;
    } else {
      byVersion.set(row.version, {
        version: row.version,
        createdAt: row.createdAt,
        paths: [row.path],
      });
    }
  }
  return [...byVersion.values()].sort((a, b) => b.version - a.version);
}
