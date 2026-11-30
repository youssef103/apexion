"use client";

import {
  LoadingRegion,
  SkeletonTable,
} from "@/components/loading/loading-layouts";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  createRealtimeClient,
  type SealedLiveQuery,
} from "@neon/realtime/client";
import { RealtimeProvider, useLiveQuery } from "@neon/realtime-react";
import type { DemoEventRow } from "@systemcraft/shared";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@systemcraft/design-system/components";

import { client as orpcClient } from "@/lib/orpc/client";

// One client per app: subscriptions share its WebSocket connection. Created in
// a state initializer so the server render never opens one.
function RealtimeRoot({ children }: { children: ReactNode }) {
  const [realtimeClient] = useState(() =>
    createRealtimeClient({
      url: process.env["NEXT_PUBLIC_NEON_REALTIME_URL"] ?? "",
    }),
  );

  return (
    <RealtimeProvider client={realtimeClient}>{children}</RealtimeProvider>
  );
}

function fetchSealedEvents(): Promise<SealedLiveQuery<DemoEventRow>> {
  return orpcClient.demo.sealEvents() as Promise<SealedLiveQuery<DemoEventRow>>;
}

function EventsList() {
  const [sealedQuery, setSealedQuery] =
    useState<SealedLiveQuery<DemoEventRow>>();
  const [sealError, setSealError] = useState<string>();
  const [label, setLabel] = useState("");
  const [adding, setAdding] = useState(false);

  // Renewals must be for the same query, and the query has no parameters, so
  // one callback covers the first fetch and every renewal.
  const refreshQuery = useCallback(() => fetchSealedEvents(), []);

  useEffect(() => {
    let cancelled = false;

    refreshQuery().then(
      (query) => {
        if (!cancelled) setSealedQuery(query);
      },
      (error: unknown) => {
        if (!cancelled) {
          setSealError(
            error instanceof Error ? error.message : "Couldn't load the query.",
          );
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [refreshQuery]);

  async function addEvent(formEvent: React.FormEvent) {
    formEvent.preventDefault();
    const trimmed = label.trim();
    if (!trimmed) return;

    setAdding(true);
    try {
      // The write returns once saved; the live query picks the row up itself.
      await orpcClient.demo.create({ label: trimmed });
      setLabel("");
    } finally {
      setAdding(false);
    }
  }

  if (sealError) {
    return <p role="alert">Live query failed to load: {sealError}</p>;
  }
  if (!sealedQuery) {
    return (
      <LoadingRegion label="Loading demo events">
        <SkeletonTable rows={4} columns={3} />
      </LoadingRegion>
    );
  }

  return (
    <EventsTable sealedQuery={sealedQuery} refreshQuery={refreshQuery}>
      <form onSubmit={addEvent} className="flex gap-2">
        <Input
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="Label for a new demo event"
          maxLength={80}
          required
        />
        <Button type="submit" disabled={adding}>
          Add
        </Button>
      </form>
    </EventsTable>
  );
}

function EventsTable({
  sealedQuery,
  refreshQuery,
  children,
}: {
  sealedQuery: SealedLiveQuery<DemoEventRow>;
  refreshQuery: () => Promise<SealedLiveQuery<DemoEventRow>>;
  children: ReactNode;
}) {
  const { data, status, error } = useLiveQuery(sealedQuery, { refreshQuery });

  if (status === "error") {
    return <p role="alert">Live updates stopped: {error?.message}</p>;
  }
  if (data === undefined) {
    return (
      <LoadingRegion label="Loading demo events">
        <SkeletonTable rows={4} columns={3} />
      </LoadingRegion>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {status === "stale" && <p role="status">Updating…</p>}
      {children}
      {data.length === 0 ? (
        <p className="text-muted-foreground">No demo events yet.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {data.map((row) => (
            <li
              key={row.id}
              className="flex items-baseline justify-between gap-4"
            >
              <span>{row.label}</span>
              <time
                dateTime={row.createdAt.toISOString()}
                className="text-sm text-muted-foreground"
              >
                {row.createdAt.toLocaleTimeString()}
              </time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LiveDemoEvents() {
  return (
    <RealtimeRoot>
      <Card>
        <CardHeader>
          <CardTitle>Live query demo</CardTitle>
          <CardDescription>
            The server seals a SQL query over the demo events of this workspace
            and the dashboard subscribes to it, so new rows appear here without
            a refresh.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <EventsList />
        </CardContent>
      </Card>
    </RealtimeRoot>
  );
}
