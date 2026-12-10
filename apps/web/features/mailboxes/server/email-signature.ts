import type { OutgoingEmail } from "./mime";

export function withEmailSignature(
  email: Omit<OutgoingEmail, "from">,
  signature: string | null,
): Omit<OutgoingEmail, "from"> {
  if (!signature) return email;

  const text = `${email.text.trimEnd()}\n\n-- \n${signature}`;
  if (email.html === undefined) return { ...email, text };

  const escaped = signature
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/\r?\n/g, "<br>");
  const footer = `<p>-- <br>${escaped}</p>`;
  // Insert before the LAST </body>, so a "</body>" earlier in the markup
  // (a comment, a quoted string) can't pull the signature into the middle.
  const closes = [...email.html.matchAll(/<\/body\s*>/gi)];
  const close = closes[closes.length - 1];
  const html =
    close?.index !== undefined
      ? email.html.slice(0, close.index) +
        footer +
        email.html.slice(close.index)
      : email.html + footer;
  return { ...email, text, html };
}
