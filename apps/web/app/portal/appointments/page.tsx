"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Badge, Card } from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";

export default function PortalAppointmentsPage() {
  const { data } = useSuspenseQuery(
    orpc.portal.clientAppointments.queryOptions(),
  );
  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-3xl tracking-[-0.04em]">Appointments</h1>
      <Card className="py-0">
        {data.length === 0 ? (
          <p className="px-5 py-16 text-center text-sm text-muted-foreground">
            You have no appointments yet.
          </p>
        ) : (
          <ul className="divide-y px-5">
            {data.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <p className="font-medium">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(item.startAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant="secondary">{item.status}</Badge>
                  {item.meetLink ? (
                    <a
                      className="text-brand hover:underline"
                      href={item.meetLink}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Join
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
