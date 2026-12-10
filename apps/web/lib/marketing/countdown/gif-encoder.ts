/**
 * Minimal GIF89a encoder (indexed colour, LZW) for server-rendered countdown
 * frames. No dependencies; frames share one global palette of up to 256
 * colours. Without a NETSCAPE loop extension the animation plays once and
 * stays on its last frame, which is what a countdown needs.
 */

export type GifFrame = {
  /**
   * One palette index per pixel, row-major. Covers the whole image, or only
   * `rect` when given (the rest of the previous frame stays on screen).
   */
  pixels: Uint8Array;
  rect?: { x: number; y: number; width: number; height: number };
  /** Delay before the next frame, in hundredths of a second. */
  delayCs: number;
};

export type GifInput = {
  width: number;
  height: number;
  /** RGB triples; padded to a power of two (min 2, max 256 colours). */
  palette: readonly (readonly [number, number, number])[];
  frames: readonly GifFrame[];
  /** Palette index treated as transparent, if any. */
  transparentIndex?: number;
  /** 0 = loop forever; undefined = play once. */
  loop?: number;
};

class ByteWriter {
  private chunks: Uint8Array[] = [];
  private current = new Uint8Array(4096);
  private length = 0;

  byte(value: number) {
    if (this.length === this.current.length) {
      this.chunks.push(this.current);
      this.current = new Uint8Array(this.current.length * 2);
      this.length = 0;
    }
    this.current[this.length++] = value & 0xff;
  }
  u16(value: number) {
    this.byte(value & 0xff);
    this.byte((value >> 8) & 0xff);
  }
  bytes(values: ArrayLike<number>) {
    for (let i = 0; i < values.length; i++) this.byte(values[i] ?? 0);
  }
  ascii(text: string) {
    for (let i = 0; i < text.length; i++) this.byte(text.charCodeAt(i));
  }
  toUint8Array(): Uint8Array {
    const total =
      this.chunks.reduce((sum, chunk) => sum + chunk.length, 0) + this.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    out.set(this.current.subarray(0, this.length), offset);
    return out;
  }
}

function paletteBits(colours: number): number {
  let bits = 1;
  while (1 << bits < colours) bits++;
  return Math.min(8, bits);
}

/** GIF LZW: variable code size, clear code reset at 4096 entries. */
export function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const out = new ByteWriter();
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  let codeSize = minCodeSize + 1;
  let next = end + 1;
  let dict = new Map<number, number>();
  let bitBuffer = 0;
  let bitCount = 0;

  const emit = (code: number) => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.byte(bitBuffer & 0xff);
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };

  emit(clear);
  if (indices.length === 0) {
    emit(end);
    if (bitCount > 0) out.byte(bitBuffer & 0xff);
    return out.toUint8Array();
  }
  let prefix = indices[0] ?? 0;
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i] ?? 0;
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    emit(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > 1 << codeSize && codeSize < 12) codeSize++;
    } else {
      emit(clear);
      dict = new Map();
      codeSize = minCodeSize + 1;
      next = end + 1;
    }
    prefix = k;
  }
  emit(prefix);
  emit(end);
  if (bitCount > 0) out.byte(bitBuffer & 0xff);
  return out.toUint8Array();
}

export function encodeGif(input: GifInput): Uint8Array {
  const { width, height } = input;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error("GIF dimensions must be positive integers.");
  }
  if (width > 2000 || height > 2000) throw new Error("GIF is too large.");
  if (input.palette.length < 1 || input.palette.length > 256) {
    throw new Error("A GIF palette holds 1 to 256 colours.");
  }
  if (input.frames.length < 1) throw new Error("A GIF needs at least one frame.");
  const bits = Math.max(1, paletteBits(input.palette.length));
  const tableSize = 1 << bits;
  const out = new ByteWriter();

  out.ascii("GIF89a");
  out.u16(width);
  out.u16(height);
  out.byte(0x80 | ((bits - 1) << 4) | (bits - 1)); // global table, colour res, size
  out.byte(0); // background index
  out.byte(0); // aspect
  for (let i = 0; i < tableSize; i++) {
    const [r, g, b] = input.palette[i] ?? [0, 0, 0];
    out.byte(r);
    out.byte(g);
    out.byte(b);
  }
  if (input.loop !== undefined) {
    out.bytes([0x21, 0xff, 0x0b]);
    out.ascii("NETSCAPE2.0");
    out.bytes([0x03, 0x01]);
    out.u16(input.loop);
    out.byte(0);
  }
  const minCodeSize = Math.max(2, bits);
  for (const frame of input.frames) {
    const rect = frame.rect ?? { x: 0, y: 0, width, height };
    if (
      rect.width < 1 ||
      rect.height < 1 ||
      rect.x < 0 ||
      rect.y < 0 ||
      rect.x + rect.width > width ||
      rect.y + rect.height > height ||
      frame.pixels.length !== rect.width * rect.height
    ) {
      throw new Error("A frame's pixels must match its rectangle inside the image.");
    }
    const transparent = input.transparentIndex !== undefined;
    out.bytes([0x21, 0xf9, 0x04, (1 << 2) | (transparent ? 1 : 0)]);
    out.u16(Math.max(0, Math.min(65535, Math.round(frame.delayCs))));
    out.byte(transparent ? (input.transparentIndex ?? 0) : 0);
    out.byte(0);
    out.byte(0x2c);
    out.u16(rect.x);
    out.u16(rect.y);
    out.u16(rect.width);
    out.u16(rect.height);
    out.byte(0); // no local table, not interlaced
    out.byte(minCodeSize);
    const data = lzwEncode(frame.pixels, minCodeSize);
    for (let offset = 0; offset < data.length; offset += 255) {
      const block = data.subarray(offset, offset + 255);
      out.byte(block.length);
      out.bytes(block);
    }
    out.byte(0);
  }
  out.byte(0x3b);
  return out.toUint8Array();
}

/** A 1×1 fully transparent GIF ("hide" once a timer has ended). */
export function transparentPixelGif(): Uint8Array {
  return encodeGif({
    width: 1,
    height: 1,
    palette: [
      [255, 255, 255],
      [0, 0, 0],
    ],
    transparentIndex: 0,
    frames: [{ pixels: new Uint8Array([0]), delayCs: 0 }],
  });
}

/** Decoder for tests: returns the index stream of an LZW block. */
export function lzwDecode(data: Uint8Array, minCodeSize: number, pixelCount: number): Uint8Array {
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  const out = new Uint8Array(pixelCount);
  let written = 0;
  let codeSize = minCodeSize + 1;
  let table: number[][] = [];
  const reset = () => {
    table = [];
    for (let i = 0; i < clear; i++) table[i] = [i];
    table[clear] = [];
    table[end] = [];
    codeSize = minCodeSize + 1;
  };
  reset();
  let bitPos = 0;
  const read = () => {
    let code = 0;
    for (let i = 0; i < codeSize; i++) {
      const byte = data[(bitPos + i) >> 3] ?? 0;
      code |= ((byte >> ((bitPos + i) & 7)) & 1) << i;
    }
    bitPos += codeSize;
    return code;
  };
  let previous: number[] | null = null;
  while (bitPos < data.length * 8) {
    const code = read();
    if (code === clear) {
      reset();
      previous = null;
      continue;
    }
    if (code === end) break;
    let entry: number[];
    const known = table[code];
    if (known) entry = known;
    else if (previous) entry = [...previous, previous[0] ?? 0];
    else throw new Error("Bad LZW stream.");
    for (const value of entry) if (written < pixelCount) out[written++] = value;
    if (previous) {
      table.push([...previous, entry[0] ?? 0]);
      if (table.length === 1 << codeSize && codeSize < 12) codeSize++;
    }
    previous = entry;
  }
  return out;
}

/**
 * The smallest rectangle where `next` differs from `previous` (same size), with
 * its pixels, or null when the frames are identical.
 */
export function changedRegion(
  previous: Uint8Array,
  next: Uint8Array,
  width: number,
  height: number,
): { rect: { x: number; y: number; width: number; height: number }; pixels: Uint8Array } | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (previous[row + x] !== next[row + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const pixels = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    pixels.set(next.subarray((minY + y) * width + minX, (minY + y) * width + minX + w), y * w);
  }
  return { rect: { x: minX, y: minY, width: w, height: h }, pixels };
}
