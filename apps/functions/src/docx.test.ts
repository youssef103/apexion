import assert from "node:assert/strict";
import test from "node:test";
import {
  DOCX_MAX_ENTRIES,
  DOCX_MAX_TEXT_CHARS,
  DOCX_REASONS,
  parseDocx,
} from "./docx.ts";
import {
  docxBytes,
  HANDBOOK_DOCX,
  zipStore,
  type ZipFile,
} from "./docx-fixture.ts";

test("extracts raw text from a healthy DOCX", async () => {
  const result = await parseDocx(new Uint8Array(HANDBOOK_DOCX));
  assert.deepEqual(result, {
    kind: "ok",
    text: "Hello handbook\n\nSecond paragraph\n\n",
  });
});

test("fails readably on damaged DOCX bytes", async () => {
  const result = await parseDocx(new Uint8Array(Buffer.from("not a zip file")));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.damaged });
});

test("accepts an empty document so the caller decides it has no text", async () => {
  const bytes = docxBytes(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body></w:body></w:document>`,
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.equal(result.kind, "ok");
});

test("rejects more than the entry cap", async () => {
  const extras: ZipFile[] = Array.from(
    { length: DOCX_MAX_ENTRIES },
    (_, i) => ({
      name: `word/parts/part-${i}.xml`,
      data: Buffer.from("<x/>"),
    }),
  );
  const bytes = docxBytes(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>text</w:t></w:r></w:p></w:body></w:document>`,
    extras,
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, {
    kind: "error",
    reason: DOCX_REASONS.tooManyEntries,
  });
});

test("rejects a single entry declared over the cap before decompressing", async () => {
  const bytes = docxBytes(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>tiny</w:t></w:r></w:p></w:body></w:document>`,
    [
      {
        name: "word/bomb.xml",
        data: Buffer.from("<x/>"),
        method: 8,
        declaredSize: 20 * 1024 * 1024 + 1,
      },
    ],
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.tooLarge });
});

test("rejects when the declared entries add up over the cap", async () => {
  const bytes = docxBytes(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>tiny</w:t></w:r></w:p></w:body></w:document>`,
    [
      {
        name: "word/a.xml",
        data: Buffer.from("<x/>"),
        method: 8,
        declaredSize: 12 * 1024 * 1024,
      },
      {
        name: "word/b.xml",
        data: Buffer.from("<x/>"),
        method: 8,
        declaredSize: 12 * 1024 * 1024,
      },
    ],
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.tooLarge });
});

test("rejects an entry whose real content exceeds its declared size", async () => {
  const bytes = docxBytes(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>tiny</w:t></w:r></w:p></w:body></w:document>`,
    [
      {
        name: "word/liar.xml",
        data: Buffer.from("x".repeat(64)),
        method: 8,
        declaredSize: 10,
      },
    ],
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.tooLarge });
});

test("rejects unsafe entry paths", async () => {
  const bytes = docxBytes(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>tiny</w:t></w:r></w:p></w:body></w:document>`,
    [{ name: "../evil.xml", data: Buffer.from("<x/>") }],
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.unsafePath });
});

test("rejects XML parts with DOCTYPE declarations", async () => {
  const bytes = docxBytes(
    `<!DOCTYPE w:document PUBLIC "-//x//y" "z"><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>text</w:t></w:r></w:p></w:body></w:document>`,
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.markup });
});

test("rejects XML parts with ENTITY declarations", async () => {
  const bytes = docxBytes(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>text</w:t></w:r></w:p></w:body></w:document>`,
    [
      {
        name: "word/entities.xml",
        data: Buffer.from(`<!ENTITY foo "bar"><x>&foo;</x>`),
      },
    ],
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.markup });
});

const UTF16_HEADER = `<?xml version="1.0" encoding="UTF-16" standalone="yes"?>`;

test("rejects a UTF-16LE DOCTYPE declaration before Mammoth runs", async () => {
  const xml = `${UTF16_HEADER}<!DOCTYPE w:document PUBLIC "-//x//y" "z"><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>text</w:t></w:r></w:p></w:body></w:document>`;
  const bytes = docxBytes("placeholder", [
    {
      name: "word/document.xml",
      data: Buffer.concat([
        Buffer.from([0xff, 0xfe]),
        Buffer.from(xml, "utf16le"),
      ]),
    },
  ]);
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.markup });
});

test("rejects a UTF-16BE ENTITY declaration before Mammoth runs", async () => {
  const le = Buffer.from(`<!ENTITY foo "bar"><x>&foo;</x>`, "utf16le");
  const be = Buffer.from(le);
  be.swap16();
  const bytes = docxBytes(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>text</w:t></w:r></w:p></w:body></w:document>`,
    [
      {
        name: "word/entities.xml",
        data: Buffer.concat([Buffer.from([0xfe, 0xff]), be]),
      },
    ],
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.markup });
});

test("rejects a declaration split across stream chunks", async () => {
  // jszip's stored-entry stream emits 16 KiB blocks, so padding the document
  // to put `<!DOCTYPE` across the first boundary forces a split.
  const padding = "x".repeat(16 * 1024 - 4);
  const bytes = docxBytes(
    `${padding}<!DOCTYPE w:document><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body></w:body></w:document>`,
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.markup });
});

test("rejects extracted text over the character cap", async () => {
  const bytes = docxBytes(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${"a".repeat(
      DOCX_MAX_TEXT_CHARS + 1,
    )}</w:t></w:r></w:p></w:body></w:document>`,
  );
  const result = await parseDocx(new Uint8Array(bytes));
  assert.deepEqual(result, { kind: "error", reason: DOCX_REASONS.tooMuchText });
});

test("still parses a plain deflated DOCX under all caps", async () => {
  const bytes = zipStore([
    {
      name: "[Content_Types].xml",
      data: Buffer.from(
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
      ),
      method: 8,
    },
    {
      name: "_rels/.rels",
      data: Buffer.from(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
      ),
      method: 8,
    },
    {
      name: "word/_rels/document.xml.rels",
      data: Buffer.from(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`,
      ),
      method: 8,
    },
    {
      name: "word/document.xml",
      data: Buffer.from(
        `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Deflated handbook</w:t></w:r></w:p></w:body></w:document>`,
      ),
      method: 8,
    },
  ]);
  const result = await parseDocx(new Uint8Array(bytes));
  assert.equal(result.kind, "ok");
  if (result.kind === "ok") {
    assert.match(result.text, /Deflated handbook/);
  }
});
