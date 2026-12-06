/**
 * Inserts `text` into `value` over the selection `start..end` (a caret when
 * they are equal). A missing selection appends. Returns the new value and the
 * caret position after the insert, or `null` when the result would exceed
 * `maxLength` (a token must never be cut in half).
 */
export function insertAtRange(
  value: string,
  selection: { start: number | null; end: number | null },
  text: string,
  maxLength?: number,
): { value: string; caret: number } | null {
  const length = value.length;
  const start = clamp(selection.start ?? length, length);
  const end = Math.max(start, clamp(selection.end ?? start, length));
  const next = value.slice(0, start) + text + value.slice(end);
  if (maxLength !== undefined && next.length > maxLength) return null;
  return { value: next, caret: start + text.length };
}

function clamp(position: number, length: number): number {
  return Math.min(Math.max(position, 0), length);
}
