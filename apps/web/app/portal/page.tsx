"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Badge, Card, Skeleton } from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";

export default function PortalHomePage() {
  const { data, isPending } = useSuspenseQuery(
    orpc.portal.overview.queryOptions(),
  );
  if (isPending) return <Skeleton className="h-48 w-full" />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl tracking-[-0.04em]">
          Welcome back
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Everything shared with you, in one place.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Shared files</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {data.files.length}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Appointments</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {data.appointments.length}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Portal invite</p>
          <p className="mt-1 text-sm">{data.session.inviteLabel}</p>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-lg font-semibold">Recent files</h2>
          {data.files.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              No files shared yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y">
              {data.files.slice(0, 5).map((file) => (
                <li
                  key={file.id}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <span className="truncate">{file.name}</span>
                  <a
                    className="text-brand hover:underline"
                    href={file.downloadUrl}
                  >
                    Download
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="text-lg font-semibold">Upcoming appointments</h2>
          {data.appointments.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              No appointments yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y">
              {data.appointments.slice(0, 5).map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <span className="truncate">{item.title}</span>
                  <Badge variant="secondary">{item.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
