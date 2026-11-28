// Dev-only server for the widget test page (apps/web/embed/test-page.html).
// It stands in for a customer's site on a different origin, so the embed
// script, the visitor token and the frame-ancestors policy are exercised the
// way they are in production. Never deployed: `next build` doesn't touch it.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const port = Number(process.env.WIDGET_TEST_PORT) || 4000;
const pagePath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "embed",
  "test-page.html",
);

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  if (url.pathname !== "/") {
    res.writeHead(404).end();
    return;
  }
  try {
    const html = await readFile(pagePath);
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      // Always fresh: the page is being iterated on.
      "cache-control": "no-store",
    });
    res.end(html);
  } catch {
    res.writeHead(500).end("test-page.html is missing");
  }
}).listen(port, "0.0.0.0", () => {
  console.log(`Widget test page:     http://localhost:${port}`);
  console.log(`Blocked-domain check: http://127.0.0.1:${port}`);
});
