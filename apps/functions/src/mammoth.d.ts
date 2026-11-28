/**
 * Minimal types for the subset of mammoth the ingest worker uses. Mammoth
 * ships no type declarations; raw-text extraction is the only entry point,
 * and the converted HTML it can also produce is never used.
 */
declare module "mammoth" {
  type Message = { type: string; message: string };

  type RawTextResult = { value: string; messages: Message[] };

  export function extractRawText(input: {
    buffer: Buffer;
  }): Promise<RawTextResult>;
}
