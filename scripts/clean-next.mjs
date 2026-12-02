#!/usr/bin/env node
/**
 * Removes the Next dev build output. The server writes into `.next` while it
 * runs, so a plain `rm -rf` races with it and leaves directories behind; this
 * retries and reports the file that is still held instead of failing halfway.
 *
 * Stop `pnpm dev` first, or the cache comes straight back.
 */
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const targets = ["apps/web/.next", "apps/functions/.next"].map((dir) =>
  path.join(root, dir),
);

for (const target of targets) {
  try {
    rmSync(target, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
    console.log(`removed ${path.relative(root, target)}`);
  } catch (error) {
    console.error(
      `couldn't remove ${path.relative(root, target)}: ${error instanceof Error ? error.message : String(error)}`,
    );
    console.error("stop the dev server and run this again.");
    process.exitCode = 1;
  }
}
