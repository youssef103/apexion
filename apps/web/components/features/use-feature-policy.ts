"use client";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  applyLocationFeatureChanges,
  LocationFeaturePolicyConflictError,
  type LocationFeatureChange,
} from "@systemcraft/shared";
import { useEffect, useRef, useState } from "react";
import { client, orpc } from "@/lib/orpc/client";

export type SaveProblem =
  | { kind: "conflict" }
  | { kind: "failed"; changes: readonly LocationFeatureChange[] };

/**
 * The location's feature policy and one save path for it. Saves run one at a
 * time, each against the revision the previous save returned, so quick
 * toggles never race each other or overwrite someone else's change.
 */
export function useFeaturePolicy() {
  const queryClient = useQueryClient();
  const policyQuery = orpc.features.getPolicy.queryOptions();
  const { data: policy } = useSuspenseQuery(policyQuery);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // The newest revision the server has confirmed. A queued save starts the
  // moment the previous one returns, before the cache is updated, so it reads
  // the revision from here rather than from the cache.
  const revision = useRef(policy.revision);
  const inFlight = useRef(0);
  useEffect(() => {
    revision.current = policy.revision;
  }, [policy.revision]);

  const save = useMutation({
    mutationFn: async (changes: readonly LocationFeatureChange[]) => {
      inFlight.current += 1;
      const run = queue.current
        .catch(() => undefined)
        .then(async () => {
          const current =
            queryClient.getQueryData(policyQuery.queryKey) ?? policy;
          const [error, saved] = await safe(
            client.features.updatePolicyBatch({
              workspaceId: current.workspaceId,
              revision: revision.current,
              changes: [...changes],
            }),
          );
          if (error) throw error;
          revision.current = saved.revision;
          return saved;
        });
      queue.current = run;
      try {
        return await run;
      } finally {
        inFlight.current -= 1;
      }
    },
    onMutate: async (changes) => {
      setProblem(null);
      await queryClient.cancelQueries({ queryKey: policyQuery.queryKey });
      queryClient.setQueryData(policyQuery.queryKey, (current) =>
        current
          ? {
              ...current,
              features: applyLocationFeatureChanges(current.features, changes),
            }
          : current,
      );
    },
    onSuccess: async (saved) => {
      // A later save is still queued: its own result lands next, and writing
      // this one now would flip that save's optimistic switch back for a moment.
      if (inFlight.current === 0)
        queryClient.setQueryData(policyQuery.queryKey, saved);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.features.get.key() }),
        queryClient.invalidateQueries({
          queryKey: orpc.marketing.socialPlanner.key(),
        }),
      ]);
    },
    onError: async (error, changes) => {
      const conflict =
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === LocationFeaturePolicyConflictError.code;
      setProblem(conflict ? { kind: "conflict" } : { kind: "failed", changes });
      await queryClient.invalidateQueries({ queryKey: policyQuery.queryKey });
    },
  });

  return {
    policy,
    saving: save.isPending,
    problem,
    save: (changes: readonly LocationFeatureChange[]) => save.mutate(changes),
    dismissProblem: () => setProblem(null),
  };
}
