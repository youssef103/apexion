import qrcode from "qrcode-generator";
import {
  QR_DEFAULT_DESIGN,
  QR_DENSE_MODULES,
  qrBackgroundRadius,
  qrLogoHref,
  safeColor,
  type QrDesign,
} from "./qr-preview-logic";

export type EcLevel = "L" | "M" | "Q" | "H";

export type QrMatrix = { matrix: boolean[][]; ec: EcLevel };

/**
 * A logo hides modules, so it gets the strongest correction that still fits
 * the content; a plain code stays small with medium correction.
 */
export function ecCandidates(hasLogo: boolean): EcLevel[] {
  return hasLogo ? ["H", "Q", "M"] : ["M", "L"];
}

const matrixCache = new Map<string, QrMatrix | null>();
const MATRIX_CACHE_SIZE = 32;

/** Memoized: several panels ask for the same matrix on every keystroke. */
export function buildQrMatrix(value: string, hasLogo = false): QrMatrix | null {
  const key = `${hasLogo ? "1" : "0"}:${value}`;
  if (matrixCache.has(key)) return matrixCache.get(key) ?? null;
  const built = computeQrMatrix(value, hasLogo);
  if (matrixCache.size >= MATRIX_CACHE_SIZE) {
    const oldest = matrixCache.keys().next().value;
    if (oldest !== undefined) matrixCache.delete(oldest);
  }
  matrixCache.set(key, built);
  return built;
}

function computeQrMatrix(value: string, hasLogo: boolean): QrMatrix | null {
  if (!value.trim()) return null;
  const bytes = new TextEncoder().encode(value);
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join(
    "",
  );
  for (const ec of ecCandidates(hasLogo)) {
    try {
      const qr = qrcode(0, ec);
      qr.addData(binary);
      qr.make();
      const count = qr.getModuleCount();
      return {
        ec,
        matrix: Array.from({ length: count }, (_, row) =>
          Array.from({ length: count }, (_, column) => qr.isDark(row, column)),
        ),
      };
    } catch {
      // Too much data for this level; try the next smaller one.
    }
  }
  return null;
}

export function qrFits(value: string, hasLogo = false): boolean {
  return buildQrMatrix(value, hasLogo) !== null;
}

function finderCell(
  row: number,
  column: number,
  count: number,
): "outer" | "inner" | "blank" | null {
  const origins = [
    [0, 0],
    [0, count - 7],
    [count - 7, 0],
  ];
  for (const [top, left] of origins) {
    const y = row - top!;
    const x = column - left!;
    if (y < 0 || y > 6 || x < 0 || x > 6) continue;
    if (y === 0 || y === 6 || x === 0 || x === 6) return "outer";
    if (y >= 2 && y <= 4 && x >= 2 && x <= 4) return "inner";
    return "blank";
  }
  return null;
}

export type QrRect = {
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  fill: string;
};

export type QrGeometry = {
  count: number;
  quiet: number;
  extent: number;
  radius: number;
  rounded: boolean;
  background: string;
  rects: QrRect[];
  logo: {
    href: string;
    x: number;
    y: number;
    size: number;
    padX: number;
    padSize: number;
  } | null;
};

/**
 * Everything both the on-screen SVG and the downloaded files draw, so a
 * download always matches the preview. Colors are validated hex only.
 */
export function qrGeometry(
  { matrix, ec }: QrMatrix,
  design: QrDesign,
): QrGeometry {
  const count = matrix.length;
  const quiet = 4;
  const extent = count + quiet * 2;
  const color = safeColor(design.color, QR_DEFAULT_DESIGN.color);
  const background = safeColor(design.background, QR_DEFAULT_DESIGN.background);
  const border = safeColor(design.markerBorder, QR_DEFAULT_DESIGN.markerBorder);
  const center = safeColor(design.markerCenter, QR_DEFAULT_DESIGN.markerCenter);
  const rounded = design.shape === "rounded";
  const rects: QrRect[] = [];

  for (let row = 0; row < count; row += 1) {
    let runStart = -1;
    let runFill = "";
    const flush = (end: number) => {
      if (runStart < 0) return;
      rects.push({
        x: runStart,
        y: row,
        width: end - runStart + 0.02,
        height: 1.02,
        rx: 0,
        fill: runFill,
      });
      runStart = -1;
    };
    for (let column = 0; column < count; column += 1) {
      const finder = finderCell(row, column, count);
      const fill =
        finder === "outer"
          ? border
          : finder === "inner"
            ? center
            : finder === "blank"
              ? null
              : matrix[row]![column]
                ? color
                : null;
      if (!fill) {
        flush(column);
        continue;
      }
      if (rounded) {
        rects.push({
          x: column,
          y: row,
          width: 1.02,
          height: 1.02,
          rx: 0.18,
          fill,
        });
        continue;
      }
      if (runStart >= 0 && fill === runFill) continue;
      flush(column);
      runStart = column;
      runFill = fill;
    }
    flush(count);
  }

  const href = qrLogoHref(design);
  // With only medium correction the logo is kept smaller so it cannot
  // cost the scan.
  const scale = ec === "H" ? 0.24 : ec === "Q" ? 0.21 : 0.17;
  const size = count * scale;
  const logo = href
    ? {
        href,
        x: (count - size) / 2,
        y: (count - size) / 2,
        size,
        padX: (count - size * 1.2) / 2,
        padSize: size * 1.2,
      }
    : null;

  return {
    count,
    quiet,
    extent,
    radius: qrBackgroundRadius(count, quiet, design.shape),
    rounded,
    background,
    rects,
    logo,
  };
}

function xml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** A tiny SVG element tree: the single description of what a code looks like. */
export type QrSvgNode = {
  tag: "svg" | "defs" | "clipPath" | "g" | "rect" | "image";
  attrs: Record<string, string | number>;
  children?: QrSvgNode[];
};

export type QrSvgOptions = {
  size?: number;
  /** Overrides the logo source; without it the logo is left out. */
  logoHref?: string | null;
  /** Unique per rendered code so several can share one page. */
  clipId?: string;
};

/**
 * The element tree both the on-screen preview (rendered with React) and the
 * downloaded SVG/PNG (serialized by `qrSvgMarkup`) are built from, so the
 * download is the preview.
 */
export function qrSvgTree(
  geometry: QrGeometry,
  options: QrSvgOptions = {},
): QrSvgNode {
  const { extent, quiet, radius, rounded, background, rects, logo } = geometry;
  const size = options.size ?? 512;
  const clipId = options.clipId ?? "qr-clip";
  const logoHref = logo ? (options.logoHref ?? null) : null;
  const full = { x: -quiet, y: -quiet, width: extent, height: extent };
  const body = rects.map<QrSvgNode>((rect) => ({
    tag: "rect",
    attrs: {
      x: rect.x,
      y: rect.y,
      width: Number(rect.width.toFixed(2)),
      height: rect.height,
      ...(rect.rx ? { rx: rect.rx } : {}),
      fill: rect.fill,
    },
  }));
  const logoNodes: QrSvgNode[] =
    logo && logoHref
      ? [
          {
            tag: "rect",
            attrs: {
              x: logo.padX,
              y: logo.padX,
              width: logo.padSize,
              height: logo.padSize,
              rx: Number((logo.padSize * 0.18).toFixed(2)),
              fill: background,
            },
          },
          {
            tag: "image",
            attrs: {
              href: logoHref,
              x: logo.x,
              y: logo.y,
              width: logo.size,
              height: logo.size,
              preserveAspectRatio: "xMidYMid meet",
            },
          },
        ]
      : [];
  return {
    tag: "svg",
    attrs: {
      viewBox: `${-quiet} ${-quiet} ${extent} ${extent}`,
      width: size,
      height: size,
      "shape-rendering": rounded ? "geometricPrecision" : "crispEdges",
    },
    children: [
      {
        tag: "defs",
        children: [
          {
            tag: "clipPath",
            attrs: { id: clipId },
            children: [{ tag: "rect", attrs: { ...full, rx: radius } }],
          },
        ],
        attrs: {},
      },
      {
        tag: "g",
        attrs: { "clip-path": `url(#${clipId})` },
        children: [
          { tag: "rect", attrs: { ...full, fill: background } },
          ...body,
          ...logoNodes,
        ],
      },
    ],
  };
}

function serialize(node: QrSvgNode, root = false): string {
  const attrs = Object.entries(node.attrs)
    .map(([key, value]) => ` ${key}="${xml(String(value))}"`)
    .join("");
  const open = `<${node.tag}${root ? ' xmlns="http://www.w3.org/2000/svg"' : ""}${attrs}`;
  if (!node.children?.length) return `${open}/>`;
  return `${open}>${node.children.map((child) => serialize(child)).join("")}</${node.tag}>`;
}

/**
 * A standalone SVG. `logoHref` overrides the logo source so the exporter can
 * pass an embedded data URL; without it the logo is left out of the file.
 */
export function qrSvgMarkup(
  geometry: QrGeometry,
  options: QrSvgOptions = {},
): string {
  return serialize(qrSvgTree(geometry, options), true);
}

/** Light-on-dark/density facts the wizard shows next to the preview. */
export function qrDensity(count: number): "ok" | "dense" {
  return count >= QR_DENSE_MODULES ? "dense" : "ok";
}
