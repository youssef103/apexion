/**
 * Arabic shaping and a small bidi reorder for the countdown GIF's bitmap text.
 *
 * Shaping picks each letter's isolated / final / initial / medial
 * presentation form from its neighbours' joining types (Unicode ArabicShaping)
 * and fuses lam + alef into the mandatory ligature. Reordering follows the
 * Unicode Bidirectional Algorithm closely enough for one line of label or
 * expiry text: strong runs, numbers kept left-to-right, separators between
 * numbers, neutrals resolved from their neighbours, rule L2 reversal and
 * bracket mirroring. No explicit embeddings (they never occur in this text).
 */

/** Presentation forms: isolated, final, initial, medial (dual-joining) or isolated, final (right-joining). */
const FORMS: Readonly<Record<number, readonly number[]>> = {
  0x0621: [0xfe80],
  0x0622: [0xfe81, 0xfe82],
  0x0623: [0xfe83, 0xfe84],
  0x0624: [0xfe85, 0xfe86],
  0x0625: [0xfe87, 0xfe88],
  0x0626: [0xfe89, 0xfe8a, 0xfe8b, 0xfe8c],
  0x0627: [0xfe8d, 0xfe8e],
  0x0628: [0xfe8f, 0xfe90, 0xfe91, 0xfe92],
  0x0629: [0xfe93, 0xfe94],
  0x062a: [0xfe95, 0xfe96, 0xfe97, 0xfe98],
  0x062b: [0xfe99, 0xfe9a, 0xfe9b, 0xfe9c],
  0x062c: [0xfe9d, 0xfe9e, 0xfe9f, 0xfea0],
  0x062d: [0xfea1, 0xfea2, 0xfea3, 0xfea4],
  0x062e: [0xfea5, 0xfea6, 0xfea7, 0xfea8],
  0x062f: [0xfea9, 0xfeaa],
  0x0630: [0xfeab, 0xfeac],
  0x0631: [0xfead, 0xfeae],
  0x0632: [0xfeaf, 0xfeb0],
  0x0633: [0xfeb1, 0xfeb2, 0xfeb3, 0xfeb4],
  0x0634: [0xfeb5, 0xfeb6, 0xfeb7, 0xfeb8],
  0x0635: [0xfeb9, 0xfeba, 0xfebb, 0xfebc],
  0x0636: [0xfebd, 0xfebe, 0xfebf, 0xfec0],
  0x0637: [0xfec1, 0xfec2, 0xfec3, 0xfec4],
  0x0638: [0xfec5, 0xfec6, 0xfec7, 0xfec8],
  0x0639: [0xfec9, 0xfeca, 0xfecb, 0xfecc],
  0x063a: [0xfecd, 0xfece, 0xfecf, 0xfed0],
  0x0641: [0xfed1, 0xfed2, 0xfed3, 0xfed4],
  0x0642: [0xfed5, 0xfed6, 0xfed7, 0xfed8],
  0x0643: [0xfed9, 0xfeda, 0xfedb, 0xfedc],
  0x0644: [0xfedd, 0xfede, 0xfedf, 0xfee0],
  0x0645: [0xfee1, 0xfee2, 0xfee3, 0xfee4],
  0x0646: [0xfee5, 0xfee6, 0xfee7, 0xfee8],
  0x0647: [0xfee9, 0xfeea, 0xfeeb, 0xfeec],
  0x0648: [0xfeed, 0xfeee],
  0x0649: [0xfeef, 0xfef0],
  0x064a: [0xfef1, 0xfef2, 0xfef3, 0xfef4],
  0x067e: [0xfb56, 0xfb57, 0xfb58, 0xfb59],
  0x0686: [0xfb7a, 0xfb7b, 0xfb7c, 0xfb7d],
  0x0698: [0xfb8a, 0xfb8b],
  0x06a9: [0xfb8e, 0xfb8f, 0xfb90, 0xfb91],
  0x06af: [0xfb92, 0xfb93, 0xfb94, 0xfb95],
  0x06cc: [0xfbfc, 0xfbfd, 0xfbfe, 0xfbff],
};

/** Lam + alef ligatures: [isolated, final] per alef variant. */
const LAM_ALEF: Readonly<Record<number, readonly [number, number]>> = {
  0x0622: [0xfef5, 0xfef6],
  0x0623: [0xfef7, 0xfef8],
  0x0625: [0xfef9, 0xfefa],
  0x0627: [0xfefb, 0xfefc],
};

const TATWEEL = 0x0640;
const LAM = 0x0644;

/** Harakat and other combining marks: skipped when joining, not drawn. */
export function isArabicMark(code: number): boolean {
  return (
    (code >= 0x064b && code <= 0x065f) ||
    code === 0x0670 ||
    (code >= 0x06d6 && code <= 0x06ed)
  );
}

/** Letters this module can shape (and the glyph table can draw). */
export function isShapeableArabic(code: number): boolean {
  return code in FORMS || code === TATWEEL;
}

export function isArabicCode(code: number): boolean {
  return (
    (code >= 0x0600 && code <= 0x06ff) ||
    (code >= 0xfb50 && code <= 0xfdff) ||
    (code >= 0xfe70 && code <= 0xfeff)
  );
}

export function hasArabic(text: string): boolean {
  for (const ch of text) {
    if (isArabicCode(ch.codePointAt(0) ?? 0)) return true;
  }
  return false;
}

function joinsBothWays(code: number): boolean {
  return code === TATWEEL || (FORMS[code]?.length ?? 0) === 4;
}

function joinsToPrevious(code: number): boolean {
  return code === TATWEEL || (FORMS[code]?.length ?? 0) >= 2;
}

/**
 * Replaces Arabic letters with their contextual presentation forms (logical
 * order is kept) and drops combining marks the bitmap font cannot place.
 */
export function shapeArabic(text: string): string {
  const codes = [...text]
    .map((ch) => ch.codePointAt(0) ?? 0)
    .filter((code) => !isArabicMark(code));
  const out: number[] = [];
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i]!;
    const forms = FORMS[code];
    if (!forms && code !== TATWEEL) {
      out.push(code);
      continue;
    }
    const previous = i > 0 ? codes[i - 1]! : null;
    const joinsPrevious =
      previous !== null && joinsBothWays(previous) && joinsToPrevious(code);
    const next = i + 1 < codes.length ? codes[i + 1]! : null;
    if (code === LAM && next !== null && LAM_ALEF[next]) {
      out.push(LAM_ALEF[next][joinsPrevious ? 1 : 0]);
      i++;
      continue;
    }
    if (code === TATWEEL || !forms) {
      out.push(code);
      continue;
    }
    const joinsNext =
      next !== null && joinsBothWays(code) && joinsToPrevious(next);
    let form = 0;
    if (joinsPrevious && joinsNext) form = 3;
    else if (joinsNext) form = 2;
    else if (joinsPrevious) form = 1;
    out.push(forms[form] ?? forms[0]!);
  }
  return String.fromCodePoint(...out);
}

type BidiClass = "L" | "R" | "N" | "CS" | "ET" | "WS";

function bidiClass(code: number): BidiClass {
  if ((code >= 0x30 && code <= 0x39) || (code >= 0x0660 && code <= 0x0669) || (code >= 0x06f0 && code <= 0x06f9)) {
    return "N";
  }
  if (code === 0x20) return "WS";
  if (code === 0x25 || code === 0x23 || code === 0x24 || code === 0x2b || code === 0x066a) return "ET";
  if (code === 0x3a || code === 0x2c || code === 0x2e || code === 0x2f || code === 0x060c) return "CS";
  if (isArabicCode(code)) return "R";
  if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a) || code >= 0xc0) return "L";
  return "WS";
}

const MIRROR: Readonly<Record<string, string>> = {
  "(": ")",
  ")": "(",
  "[": "]",
  "]": "[",
  "{": "}",
  "}": "{",
  "<": ">",
  ">": "<",
  "«": "»",
  "»": "«",
};

/**
 * Visual (left-to-right drawing) order of one line. The paragraph is
 * right-to-left when `rtl` is given as true, or when it is omitted and the
 * first strong character is Arabic.
 */
export function visualOrder(text: string, rtl?: boolean): string {
  const chars = [...text];
  const classes = chars.map((ch) => bidiClass(ch.codePointAt(0) ?? 0));
  const firstStrong = classes.find((c) => c === "L" || c === "R");
  const paragraphRtl = rtl ?? firstStrong === "R";
  const base: "L" | "R" = paragraphRtl ? "R" : "L";

  // W4: one separator between two numbers joins the number.
  for (let i = 1; i < classes.length - 1; i++) {
    if (classes[i] === "CS" && classes[i - 1] === "N" && classes[i + 1] === "N") classes[i] = "N";
  }
  // W5: terminators (% # $ +) next to a number belong to it.
  for (let i = 0; i < classes.length; i++) {
    if (classes[i] !== "ET") continue;
    let end = i;
    while (end < classes.length && classes[end] === "ET") end++;
    const touchesNumber = classes[i - 1] === "N" || classes[end] === "N";
    for (let j = i; j < end; j++) classes[j] = touchesNumber ? "N" : "WS";
    i = end - 1;
  }
  // W7: numbers after a strong L (or at the start of an LTR paragraph) are L.
  let lastStrong: "L" | "R" = base;
  const resolved: ("L" | "R" | "N" | "X")[] = classes.map((c) => {
    if (c === "L" || c === "R") {
      lastStrong = c;
      return c;
    }
    if (c === "N") return lastStrong === "L" ? "L" : "N";
    return "X";
  });
  // N1/N2: neutrals between equal directions take it (numbers count as R).
  const dirOf = (c: "L" | "R" | "N" | "X") => (c === "N" ? "R" : c);
  for (let i = 0; i < resolved.length; ) {
    if (resolved[i] !== "X") {
      i++;
      continue;
    }
    let end = i;
    while (end < resolved.length && resolved[end] === "X") end++;
    const before = i > 0 ? dirOf(resolved[i - 1]!) : base;
    const after = end < resolved.length ? dirOf(resolved[end]!) : base;
    const fill = before === after ? before : base;
    for (let j = i; j < end; j++) resolved[j] = fill;
    i = end;
  }
  // I1/I2: embedding levels.
  const levels = resolved.map((c) => {
    if (!paragraphRtl) return c === "L" ? 0 : c === "R" ? 1 : 2;
    return c === "R" ? 1 : 2;
  });
  // L2: reverse every run at or above each level, highest first.
  const order = chars.map((_, index) => index);
  const max = Math.max(0, ...levels);
  for (let level = max; level >= 1; level--) {
    for (let i = 0; i < order.length; ) {
      if (levels[order[i]!]! < level) {
        i++;
        continue;
      }
      let end = i;
      while (end < order.length && levels[order[end]!]! >= level) end++;
      const run = order.slice(i, end).reverse();
      order.splice(i, run.length, ...run);
      i = end;
    }
  }
  return order
    .map((index) => {
      const ch = chars[index]!;
      return levels[index]! % 2 === 1 ? (MIRROR[ch] ?? ch) : ch;
    })
    .join("");
}
