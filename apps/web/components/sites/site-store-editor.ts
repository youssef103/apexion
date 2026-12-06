import type { SiteDocument } from "@systemcraft/shared";

export type StoreDocument = Extract<SiteDocument, { kind: "stores" }>;

export function addStoreProduct(
  document: StoreDocument,
  name: string,
  price: number,
): StoreDocument {
  const trimmed = name.trim();
  if (!trimmed || !Number.isFinite(price) || price < 0) return document;
  return {
    ...document,
    products: [...document.products, { id: crypto.randomUUID(), name: trimmed, price }],
  };
}

export function updateStoreProduct(
  document: StoreDocument,
  id: string,
  patch: { name?: string; price?: number },
): StoreDocument {
  return {
    ...document,
    products: document.products.map((product) =>
      product.id === id
        ? {
            ...product,
            ...(patch.name !== undefined && patch.name.trim()
              ? { name: patch.name.trim() }
              : {}),
            ...(patch.price !== undefined &&
            Number.isFinite(patch.price) &&
            patch.price >= 0
              ? { price: patch.price }
              : {}),
          }
        : product,
    ),
  };
}

export function removeStoreProduct(
  document: StoreDocument,
  id: string,
): StoreDocument {
  return {
    ...document,
    products: document.products.filter((product) => product.id !== id),
  };
}

export function setStoreSetup(
  document: StoreDocument,
  key: string,
  enabled: boolean,
): StoreDocument {
  return { ...document, setup: { ...document.setup, [key]: enabled } };
}

export const STORE_SETUP_KEYS = ["catalog", "payments", "shipping"] as const;
export type StoreSetupKey = (typeof STORE_SETUP_KEYS)[number];

/** Parses a typed price. Accepts "19.99", "19,99" and Arabic-Indic digits; null when invalid. */
export function parsePrice(text: string): number | null {
  const normalized = text
    .trim()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, ".");
  if (!/^\d+(?:\.\d{1,2})?$|^\.\d{1,2}$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export function moveStoreProduct(
  document: StoreDocument,
  id: string,
  direction: -1 | 1,
): StoreDocument {
  const index = document.products.findIndex((product) => product.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= document.products.length) {
    return document;
  }
  const products = [...document.products];
  const [moved] = products.splice(index, 1);
  products.splice(target, 0, moved!);
  return { ...document, products };
}

export function duplicateStoreProduct(
  document: StoreDocument,
  id: string,
  copyLabel: string,
): StoreDocument {
  const index = document.products.findIndex((product) => product.id === id);
  const source = document.products[index];
  if (!source) return document;
  const products = [...document.products];
  products.splice(index + 1, 0, {
    ...source,
    id: crypto.randomUUID(),
    name: `${source.name} ${copyLabel}`.slice(0, 120),
  });
  return { ...document, products };
}

export type StoreReadinessCode =
  | "noProducts"
  | "freeProducts"
  | "duplicateNames"
  | "setupIncomplete";

export function storeReadiness(document: StoreDocument): {
  setupDone: number;
  setupTotal: number;
  issues: StoreReadinessCode[];
} {
  const setupDone = STORE_SETUP_KEYS.filter((key) => document.setup[key]).length;
  const issues: StoreReadinessCode[] = [];
  if (document.products.length === 0) issues.push("noProducts");
  if (document.products.some((product) => product.price === 0)) {
    issues.push("freeProducts");
  }
  const names = document.products.map((product) => product.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) issues.push("duplicateNames");
  if (setupDone < STORE_SETUP_KEYS.length) issues.push("setupIncomplete");
  return { setupDone, setupTotal: STORE_SETUP_KEYS.length, issues };
}
