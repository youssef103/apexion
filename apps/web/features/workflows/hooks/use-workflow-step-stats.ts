"use client";

import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc/client";
import { realtimeEnabled } from "@/lib/realtime/use-realtime-room";

/** Run counts per step for the last week; slow to change, so read lazily. */
export function useWorkflowStepStats(workflowId: string) {
  return useQuery({
    ...orpc.workflows.stepStats.queryOptions({ input: { workflowId } }),
    staleTime: 30_000,
    // Step events invalidate this; the interval only covers a missed one.
    refetchInterval: realtimeEnabled ? 120_000 : 60_000,
  });
}
