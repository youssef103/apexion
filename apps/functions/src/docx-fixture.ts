import { deflateRawSync } from "node:zlib";

/**
 * Test tooling: a minimal dependency-free ZIP writer (stored and deflate
 * entries) used to build real DOCX packages for the parser tests, including
 * adversarial ones that lie to the central directory about sizes.
 */

export type ZipFile = {
  name: string;
  data: Uint8Array;
  /** Stored (0, default) or raw-deflate (8). */
  method?: 0 | 8;
  /**
   * Declares a different uncompressed size in the central directory than the
   * entry actually holds. Only meaningful with method 8, so the declared
   * value can be a lie the preflight must catch before any decompression.
   */
  declaredSize?: number;
};

function crc32(bytes: Uint8Array): number {
  let crc = -1;
  for (const byte of bytes) {
    crc = (crc >>> 8) ^ (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0);
  }
  return (crc ^ -1) >>> 0;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let value = i;
    for (let bit = 0; bit < 8; bit++) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

export function zipStore(files: ZipFile[]): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const u16 = (value: number): Buffer => {
    const buffer = Buffer.alloc(2);
    buffer.writeUInt16LE(value);
    return buffer;
  };
  const u32 = (value: number): Buffer => {
    const buffer = Buffer.alloc(4);
    buffer.writeUInt32LE(value >>> 0);
    return buffer;
  };
  for (const file of files) {
    const method = file.method ?? 0;
    const body =
      method === 8
        ? Buffer.from(deflateRawSync(Buffer.from(file.data)))
        : Buffer.from(file.data);
    const declared = file.declaredSize ?? file.data.length;
    const name = Buffer.from(file.name, "utf8");
    const crc = crc32(file.data);
    local.push(
      Buffer.concat([
        u32(0x04034b50),
        u16(20),
        u16(0),
        u16(method),
        u16(0),
        u16(0),
        u32(crc),
        u32(body.length),
        u32(file.data.length),
        u16(name.length),
        u16(0),
        name,
        body,
      ]),
    );
    central.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0),
        u16(method),
        u16(0),
        u16(0),
        u32(crc),
        u32(body.length),
        u32(declared),
        u16(name.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        name,
      ]),
    );
    offset += 30 + name.length + body.length;
  }
  const centralDirectory = Buffer.concat(central);
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralDirectory.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...local, centralDirectory, end]);
}

const CONTENT_TYPES = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;

const ROOT_RELS = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;

const DOCUMENT_RELS = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`;

/** Builds a real DOCX package around the given `word/document.xml` body. */
export function docxBytes(documentXml: string, extras: ZipFile[] = []): Buffer {
  return zipStore([
    { name: "[Content_Types].xml", data: Buffer.from(CONTENT_TYPES) },
    { name: "_rels/.rels", data: Buffer.from(ROOT_RELS) },
    { name: "word/_rels/document.xml.rels", data: Buffer.from(DOCUMENT_RELS) },
    { name: "word/document.xml", data: Buffer.from(documentXml) },
    ...extras,
  ]);
}

export const HANDBOOK_DOCX = docxBytes(
  `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello handbook</w:t></w:r></w:p><w:p><w:r><w:t>Second paragraph</w:t></w:r></w:p></w:body></w:document>`,
);

export const EMPTY_DOCX = docxBytes(
  `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body></w:body></w:document>`,
);
