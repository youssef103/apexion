import { getDb } from "./client";

// ---------------------------------------------------------------------------
// Platform superadmins

export type PlatformAdminRecord = {
  userId: string;
  createdAt: string;
};

type Timestamp = { toString(): string };

type AdminRow = { userId: string; createdAt: Timestamp };

export async function isPlatformAdmin(userId: string): Promise<boolean> {
  const row = await getDb()
    .orm.public.PlatformAdmin.select("userId")
    .where({ userId })
    .first();
  return row !== null;
}

export async function listPlatformAdmins(): Promise<PlatformAdminRecord[]> {
  const rows = await getDb()
    .orm.public.PlatformAdmin.select("userId", "createdAt")
    .orderBy((admin) => admin.createdAt.asc())
    .all();
  return (rows as AdminRow[]).map((row) => ({
    userId: row.userId,
    createdAt: row.createdAt.toString(),
  }));
}

/** Enabling an existing admin is a no-op; disabling a non-admin is too. */
export async function setPlatformAdmin(
  userId: string,
  enabled: boolean,
): Promise<void> {
  if (enabled) {
    const existing = await getDb()
      .orm.public.PlatformAdmin.select("userId")
      .where({ userId })
      .first();
    if (!existing) {
      await getDb()
        .orm.public.PlatformAdmin.select("userId")
        .create({ userId });
    }
    return;
  }
  await getDb()
    .orm.public.PlatformAdmin.select("userId")
    .where({ userId })
    .delete();
}
