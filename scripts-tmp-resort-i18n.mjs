import fs from "node:fs";

const files = {
  en: "apps/web/i18n/messages/en/crm.json",
  ar: "apps/web/i18n/messages/ar/crm.json",
};

const newKey = "noContactsMatchYourSearch";
const values = {
  en: "No contacts match your search.",
  ar: "لا توجد جهات اتصال تطابق بحثك.",
};

const lineFor = (key, value) =>
  `  ${JSON.stringify(key)}: ${JSON.stringify(value)},`;

for (const [locale, path] of Object.entries(files)) {
  let text = fs.readFileSync(path, "utf8");
  const parsed = JSON.parse(text);
  const root = JSON.parse(text).crm ? "crm" : null;
  const bucket = root ? parsed[root] : parsed;

  if (!(newKey in bucket)) {
    const lines = text.split("\n");
    let insertAt = lines.length;
    for (let i = 0; i < lines.length; i += 1) {
      const match = /^  "([^"]+)":/.exec(lines[i]);
      if (match && match[1] > newKey) {
        insertAt = i;
        break;
      }
    }
    lines.splice(insertAt, 0, lineFor(newKey, values[locale]));
    text = lines.join("\n");
  }

  // Re-place keys that were appended out of order.
  for (const key of ["moreSmartLists", "searchContacts", newKey]) {
    const lines = text.split("\n");
    const index = lines.findIndex((line) =>
      line.startsWith(`  ${JSON.stringify(key)}:`),
    );
    if (index === -1) throw new Error(`${path}: ${key} not found`);
    const [line] = lines.splice(index, 1);
    let insertAt = lines.length;
    for (let i = 0; i < lines.length; i += 1) {
      const match = /^  "([^"]+)":/.exec(lines[i]);
      if (match && match[1] > key) {
        insertAt = i;
        break;
      }
    }
    lines.splice(insertAt, 0, line);
    text = lines.join("\n");
  }

  JSON.parse(text);
  fs.writeFileSync(path, text);
  console.log("updated", path);
}
