"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { safe } from "@orpc/client";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Button, Card } from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";

export function PlatformOverview() {
  const router = useRouter();
  const { data: agencies } = useSuspenseQuery(
    orpc.platform.listAgencies.queryOptions(),
  );
  const { data: workspaces } = useSuspenseQuery(
    orpc.platform.listWorkspaces.queryOptions(),
  );
  const [error, setError] = useState<string | null>(null);

  const enterAgency = useMutation({
    mutationFn: async (agencyId: string) => {
      const [failure] = await safe(
        client.tenant.enterAgency({ agencyId, reason: "Platform support" }),
      );
      if (failure) throw failure;
    },
    onSuccess: () => router.push("/agency"),
    onError: () => setError("Couldn't open that agency. Try again."),
  });

  const enterWorkspace = useMutation({
    mutationFn: async (workspaceId: string) => {
      const [failure] = await safe(
        client.tenant.enterWorkspace({
          workspaceId,
          reason: "Platform support",
        }),
      );
      if (failure) throw failure;
    },
    onSuccess: () => router.push("/dashboard"),
    onError: () => setError("Couldn't open that location. Try again."),
  });

  return (
    <div className="flex flex-col gap-5">
      <p
        className="text-sm text-muted-foreground"
        role="alert"
        aria-live="polite"
      >
        {error}
      </p>

      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-lg font-semibold">Agencies</h2>
        {agencies.length === 0 ? (
          <p className="text-sm text-muted-foreground">No agencies yet.</p>
        ) : (
          <ul className="divide-y">
            {agencies.map((agency) => (
              <li
                key={agency.id}
                className="flex items-center justify-between gap-4 py-2"
              >
                <span className="text-sm font-medium">{agency.name}</span>
                <Button
                  size="sm"
                  disabled={enterAgency.isPending}
                  aria-label={`Open agency ${agency.name}`}
                  onClick={() => enterAgency.mutate(agency.id)}
                >
                  Open agency
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-lg font-semibold">Locations</h2>
        {workspaces.length === 0 ? (
          <p className="text-sm text-muted-foreground">No locations yet.</p>
        ) : (
          <ul className="divide-y">
            {workspaces.map((workspace) => (
              <li
                key={workspace.id}
                className="flex items-center justify-between gap-4 py-2"
              >
                <span className="text-sm font-medium">{workspace.name}</span>
                <Button
                  size="sm"
                  disabled={enterWorkspace.isPending}
                  aria-label={`Open location ${workspace.name}`}
                  onClick={() => enterWorkspace.mutate(workspace.id)}
                >
                  Open location
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
