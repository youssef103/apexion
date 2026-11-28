import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const messagesDir = join(here, "..", "i18n", "messages");
const locales = ["en", "ar"];

function flatten(value, prefix = "", out = new Map(), errors = []) {
  for (const [key, child] of Object.entries(value)) {
    if (key.includes(".")) {
      errors.push(
        `literal dot in key "${prefix ? `${prefix}.` : ""}${key}" — nest it instead`,
      );
    }
    const path = prefix ? `${prefix}.${key}` : key;
    if (child !== null && typeof child === "object" && !Array.isArray(child)) {
      flatten(child, path, out, errors);
    } else {
      out.set(path, child);
    }
  }
  return out;
}

const namespaces = readdirSync(join(messagesDir, "en")).filter((file) =>
  file.endsWith(".json"),
);
const errors = [];
let totalKeys = 0;

for (const file of namespaces) {
  const catalogs = Object.fromEntries(
    locales.map((locale) => {
      const path = join(messagesDir, locale, file);
      try {
        return [
          locale,
          flatten(
            JSON.parse(readFileSync(path, "utf8")),
            "",
            new Map(),
            errors,
          ),
        ];
      } catch {
        errors.push(`missing or invalid catalog ${locale}/${file}`);
        return [locale, new Map()];
      }
    }),
  );

  const reference = catalogs.en;
  totalKeys += reference.size;
  for (const locale of locales.slice(1)) {
    const catalog = catalogs[locale];
    for (const [key, value] of reference) {
      if (!catalog.has(key))
        errors.push(`${locale}/${file}: missing key "${key}"`);
      else if (typeof catalog.get(key) !== typeof value)
        errors.push(
          `${locale}/${file}: key "${key}" has a different value type`,
        );
      else if (typeof value === "string" && catalog.get(key).trim() === "")
        errors.push(`${locale}/${file}: key "${key}" is empty`);
      if (typeof value === "string" && !value.includes(", plural,")) {
        const placeholders = (text) =>
          [...text.matchAll(/\{\s*([a-zA-Z_]\w*)\s*\}/g)]
            .map((match) => match[1])
            .sort();
        const expected = placeholders(value).join(",");
        const actual = placeholders(String(catalog.get(key) ?? "")).join(",");
        if (expected !== actual)
          errors.push(
            `${locale}/${file}: key "${key}" placeholders differ (en: ${expected || "none"}, ${locale}: ${actual || "none"})`,
          );
      }
    }
    for (const key of catalog.keys()) {
      if (!reference.has(key))
        errors.push(`${locale}/${file}: unexpected key "${key}"`);
    }
  }
}

for (const locale of locales) {
  const extra = readdirSync(join(messagesDir, locale)).filter(
    (file) => file.endsWith(".json") && !namespaces.includes(file),
  );
  for (const file of extra)
    errors.push(`${locale}/${file}: no matching en namespace`);
}

if (errors.length > 0) {
  console.error(`i18n key parity failed (${errors.length} problem(s)):`);
  for (const error of errors.slice(0, 100)) console.error(`  - ${error}`);
  if (errors.length > 100)
    console.error(`  ... and ${errors.length - 100} more`);
  process.exit(1);
}

console.log(
  `i18n key parity OK: ${locales.join(", ")} (${namespaces.length} namespaces, ${totalKeys} keys)`,
);
