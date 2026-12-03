import type { Metadata } from "next";
import Link from "next/link";
import { serverClient } from "@/lib/orpc/server";

export const metadata: Metadata = {
  title: "Shared file · systemcraft",
};

export default async function SharedMediaPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const file = await serverClient.mediaPublic.get({ token }).catch(() => null);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-6 py-12 text-foreground">
      <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-soft">
        <p className="text-sm text-muted-foreground">Shared file</p>
        {file ? (
          <>
            <h1 className="mt-1 text-xl font-semibold break-words">
              {file.name}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {file.mime} · {Math.max(1, Math.round(file.size / 1024))} KB
            </p>
            {file.mime.startsWith("image/") ? (
              // The MIME allowlist excludes HTML and script types; this object is
              // served from the private bucket through a short-lived GET link.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={file.downloadUrl}
                alt={file.name}
                decoding="async"
                className="mt-6 max-h-96 w-full rounded-lg object-contain"
              />
            ) : null}
            <a
              href={file.downloadUrl}
              className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Download
            </a>
          </>
        ) : (
          <>
            <h1 className="mt-1 text-xl font-semibold">
              This link is no longer valid
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              The owner may have revoked it or moved the file to trash.
            </p>
          </>
        )}
        <p className="mt-8 text-xs text-muted-foreground">
          <Link href="/" className="underline underline-offset-4">
            systemcraft
          </Link>
        </p>
      </div>
    </main>
  );
}
