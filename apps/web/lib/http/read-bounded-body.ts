export const WEBHOOK_BODY_MAX_BYTES = 256 * 1024;

export type BoundedBody =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: "too_large" };

/**
 * Reads a request body up to `maxBytes`, then cancels the stream. Declared
 * Content-Length is checked first so an oversized body is refused before it
 * is buffered.
 */
export async function readBoundedBody(
  request: Request,
  maxBytes: number,
): Promise<BoundedBody> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, reason: "too_large" };
  }
  if (!request.body) return { ok: true, bytes: new Uint8Array() };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return { ok: false, reason: "too_large" };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}
