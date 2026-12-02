type LoadedPdf = {
  bytes: Uint8Array;
  pageCount: number;
};

const documents = new Map<string, Promise<LoadedPdf>>();
const pages = new Map<string, Promise<string>>();
let active = 0;
const waiters: Array<() => void> = [];

function takeSlot(): Promise<void> {
  if (active < 2) {
    active += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waiters.push(() => {
      active += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  active -= 1;
  waiters.shift()?.();
}

async function closePdf(pdf: object): Promise<void> {
  const closable = pdf as { destroy?: () => Promise<void> };
  await closable.destroy?.();
}

/** Bytes are fetched once per file so later pages do not download it again. */
function loadPdf(id: string): Promise<LoadedPdf> {
  const existing = documents.get(id);
  if (existing) return existing;
  const pending = fetchPdf(id).catch((error: unknown) => {
    documents.delete(id);
    throw error;
  });
  documents.set(id, pending);
  return pending;
}

async function fetchPdf(id: string): Promise<LoadedPdf> {
  const response = await fetch(`/api/media/${id}`);
  if (!response.ok) throw new Error("pdf");
  const bytes = new Uint8Array(await response.arrayBuffer());
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  try {
    const pageCount = pdf.numPages;
    if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error("pdf");
    return { bytes, pageCount };
  } finally {
    await closePdf(pdf);
  }
}

export function pdfPageCount(id: string): Promise<number> {
  return loadPdf(id).then((pdf) => pdf.pageCount);
}

/**
 * One page of a stored PDF, as a data URL. pdf.js stays out of the main
 * bundle until a thumbnail or preview actually needs it.
 */
export function pdfPageUrl(
  id: string,
  width: number,
  page = 1,
): Promise<string> {
  const key = `${id}:${page}:${width}`;
  const existing = pages.get(key);
  if (existing) return existing;
  const pending = render(id, page, width).catch((error: unknown) => {
    pages.delete(key);
    throw error;
  });
  pages.set(key, pending);
  return pending;
}

async function render(
  id: string,
  page: number,
  width: number,
): Promise<string> {
  await takeSlot();
  try {
    const loaded = await loadPdf(id);
    const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
    const pdf = await getDocumentProxy(loaded.bytes);
    try {
      return await renderPageAsImage(pdf, page, { width, toDataURL: true });
    } finally {
      await closePdf(pdf);
    }
  } finally {
    releaseSlot();
  }
}
