import { getDb } from "./client";

export type DemoEventRecord = {
  id: string;
  workspaceId: string;
  label: string;
  createdAt: string;
};

export async function createDemoEvent(input: {
  workspaceId: string;
  label: string;
}): Promise<DemoEventRecord> {
  const row = await getDb()
    .orm.public.DemoEvent.select("id", "workspaceId", "label", "createdAt")
    .create({
      workspaceId: input.workspaceId,
      label: input.label,
    });
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    label: row.label,
    createdAt: row.createdAt.toString(),
  };
}
