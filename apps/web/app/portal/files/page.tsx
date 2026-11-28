"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Card } from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";

export default function PortalFilesPage() {
  const { data } = useSuspenseQuery(orpc.portal.clientFiles.queryOptions());
  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-3xl tracking-[-0.04em]">Files</h1>
      <Card className="py-0">
        {data.length === 0 ? (
          <p className="px-5 py-16 text-center text-sm text-muted-foreground">
            No files have been shared with you yet.
          </p>
        ) : (
          <ul className="divide-y px-5">
            {data.map((file) => (
              <li
                key={file.id}
                className="flex items-center justify-between gap-4 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {Math.ceil(file.size / 1024)} KB ·{" "}
                    {new Date(file.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <a
                  className="shrink-0 text-brand hover:underline"
                  href={file.downloadUrl}
                >
                  Download
                </a>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
